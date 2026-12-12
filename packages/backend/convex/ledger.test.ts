/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { accountKeys } from '@videdoo/shared';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { checkLedgerIntegrity, postTransaction, type PostTransactionInput } from './lib/ledger';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

function setup() {
  return convexTest(schema, modules);
}

async function code(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
  return 'no error';
}

async function makeUser(t: ReturnType<typeof setup>, name: string): Promise<Id<'users'>> {
  return await t.run((ctx) =>
    ctx.db.insert('users', {
      clerkId: `user_${name}`,
      email: `${name}@example.com`,
      displayName: name,
      roles: ['student'],
      uiLanguage: 'en',
      timeZone: 'UTC',
      displayCurrency: 'EUR',
      birthDateConfirmed18: true,
      learning: [],
      calendarFeedToken: 'x'.repeat(64),
      status: 'active',
      createdAt: Date.now(),
    }),
  );
}

const post = (t: ReturnType<typeof setup>, input: PostTransactionInput) =>
  t.run((ctx: MutationCtx) => postTransaction(ctx, input));

const balance = (t: ReturnType<typeof setup>, key: string) =>
  t.run(async (ctx) => {
    const account = await ctx.db
      .query('ledgerAccounts')
      .withIndex('by_key', (q) => q.eq('key', key))
      .unique();
    return account?.balanceCents ?? null;
  });

const integrity = (t: ReturnType<typeof setup>) => t.run((ctx) => checkLedgerIntegrity(ctx));

describe('postTransaction', () => {
  it('posts a balanced transaction and creates the accounts', async () => {
    const t = setup();
    const userId = await makeUser(t, 'ann');
    const wallet = accountKeys.studentWallet(userId);

    const result = await post(t, {
      type: 'topup',
      idempotencyKey: 'k1',
      entries: [
        { accountKey: accountKeys.clearingSimulated, amountCents: -2500 },
        { accountKey: wallet, amountCents: 2500 },
      ],
    });
    expect(result.replayed).toBe(false);
    expect(await balance(t, wallet)).toBe(2500);
    expect(await balance(t, accountKeys.clearingSimulated)).toBe(-2500);

    const accounts = await t.run((ctx) => ctx.db.query('ledgerAccounts').collect());
    expect(accounts.find((a) => a.key === wallet)).toMatchObject({
      kind: 'student_wallet',
      ownerId: userId,
    });
    expect(accounts.find((a) => a.key === accountKeys.clearingSimulated)?.kind).toBe('clearing');

    const report = await integrity(t);
    expect(report).toMatchObject({
      transactions: 1,
      unbalancedTransactions: [],
      wrongBalances: [],
      illegalNegatives: [],
      totalCents: 0,
    });
  });

  it('rejects entries that do not sum to zero and writes nothing', async () => {
    const t = setup();
    const userId = await makeUser(t, 'ann');
    const wallet = accountKeys.studentWallet(userId);
    expect(
      await code(
        post(t, {
          type: 'topup',
          idempotencyKey: 'k1',
          entries: [
            { accountKey: accountKeys.clearingSimulated, amountCents: -2500 },
            { accountKey: wallet, amountCents: 2501 },
          ],
        }),
      ),
    ).toBe('NOT_ZERO_SUM');
    expect((await integrity(t)).transactions).toBe(0);
    expect(await balance(t, wallet)).toBeNull();
  });

  it('rejects malformed transactions', async () => {
    const t = setup();
    const userId = await makeUser(t, 'ann');
    const wallet = accountKeys.studentWallet(userId);
    const clearing = accountKeys.clearingSimulated;
    const base = { type: 'topup', idempotencyKey: 'k1' } as const;

    const bad: PostTransactionInput['entries'][] = [
      [], // none
      [{ accountKey: wallet, amountCents: 0 }], // one entry
      [
        { accountKey: clearing, amountCents: -10.5 },
        { accountKey: wallet, amountCents: 10.5 },
      ], // fractional
      [
        { accountKey: clearing, amountCents: 0 },
        { accountKey: wallet, amountCents: 0 },
      ], // zero amounts
      [
        { accountKey: clearing, amountCents: -Number.NaN },
        { accountKey: wallet, amountCents: Number.NaN },
      ],
      [
        { accountKey: 'nonsense', amountCents: -100 },
        { accountKey: wallet, amountCents: 100 },
      ], // unknown account
      [
        { accountKey: clearing, amountCents: -100 },
        { accountKey: clearing, amountCents: 100 },
      ], // same account twice
    ];
    for (const entries of bad) {
      expect(await code(post(t, { ...base, entries }))).toBe('INVALID_TRANSACTION');
    }
    expect(
      await code(
        post(t, {
          ...base,
          idempotencyKey: '  ',
          entries: [
            { accountKey: clearing, amountCents: -100 },
            { accountKey: wallet, amountCents: 100 },
          ],
        }),
      ),
    ).toBe('INVALID_TRANSACTION');
    expect((await integrity(t)).transactions).toBe(0);
  });

  it('is idempotent: the same key and content posts once', async () => {
    const t = setup();
    const userId = await makeUser(t, 'ann');
    const wallet = accountKeys.studentWallet(userId);
    const input: PostTransactionInput = {
      type: 'topup',
      idempotencyKey: 'same-key',
      entries: [
        { accountKey: accountKeys.clearingSimulated, amountCents: -1000 },
        { accountKey: wallet, amountCents: 1000 },
      ],
    };
    const first = await post(t, input);
    const second = await post(t, input);
    const third = await post(t, { ...input, entries: [...input.entries].reverse() });

    expect(first.replayed).toBe(false);
    expect(second).toEqual({ transactionId: first.transactionId, replayed: true });
    expect(third).toEqual({ transactionId: first.transactionId, replayed: true });
    expect(await balance(t, wallet)).toBe(1000);
    const report = await integrity(t);
    expect(report.transactions).toBe(1);
    expect(report.wrongBalances).toEqual([]);
  });

  it('refuses the same key with different content', async () => {
    const t = setup();
    const userId = await makeUser(t, 'ann');
    const wallet = accountKeys.studentWallet(userId);
    const entries = (amount: number) => [
      { accountKey: accountKeys.clearingSimulated, amountCents: -amount },
      { accountKey: wallet, amountCents: amount },
    ];
    await post(t, { type: 'topup', idempotencyKey: 'k', entries: entries(1000) });

    expect(
      await code(post(t, { type: 'topup', idempotencyKey: 'k', entries: entries(2000) })),
    ).toBe('IDEMPOTENCY_CONFLICT');
    expect(
      await code(post(t, { type: 'admin_adjust', idempotencyKey: 'k', entries: entries(1000) })),
    ).toBe('IDEMPOTENCY_CONFLICT');
    expect(await balance(t, wallet)).toBe(1000);
  });

  it('never lets a wallet go below zero and leaves everything untouched when it refuses', async () => {
    const t = setup();
    const userId = await makeUser(t, 'ann');
    const wallet = accountKeys.studentWallet(userId);
    const escrow = accountKeys.escrow('lesson1');
    await post(t, {
      type: 'topup',
      idempotencyKey: 'top',
      entries: [
        { accountKey: accountKeys.clearingSimulated, amountCents: -2000 },
        { accountKey: wallet, amountCents: 2000 },
      ],
    });

    const overspend = post(t, {
      type: 'escrow_hold',
      idempotencyKey: 'hold-1',
      entries: [
        { accountKey: wallet, amountCents: -2001 },
        { accountKey: escrow, amountCents: 2001 },
      ],
    });
    expect(await code(overspend)).toBe('INSUFFICIENT_FUNDS');
    expect(await balance(t, wallet)).toBe(2000);
    expect(await balance(t, escrow)).toBeNull();
    expect((await integrity(t)).transactions).toBe(1);

    // Exactly the balance is fine and leaves the wallet at zero.
    await post(t, {
      type: 'escrow_hold',
      idempotencyKey: 'hold-2',
      entries: [
        { accountKey: wallet, amountCents: -2000 },
        { accountKey: escrow, amountCents: 2000 },
      ],
    });
    expect(await balance(t, wallet)).toBe(0);
    expect(await balance(t, escrow)).toBe(2000);
  });

  it('keeps non-wallet accounts at zero or more too, except clearing and the promo pool', async () => {
    const t = setup();
    const userId = await makeUser(t, 'ann');
    const wallet = accountKeys.studentWallet(userId);

    // escrow cannot go negative
    expect(
      await code(
        post(t, {
          type: 'escrow_refund',
          idempotencyKey: 'a',
          entries: [
            { accountKey: accountKeys.escrow('lesson1'), amountCents: -100 },
            { accountKey: wallet, amountCents: 100 },
          ],
        }),
      ),
    ).toBe('NEGATIVE_BALANCE');

    // platform:revenue cannot go negative
    expect(
      await code(
        post(t, {
          type: 'admin_adjust',
          idempotencyKey: 'b',
          entries: [
            { accountKey: accountKeys.platformRevenue, amountCents: -100 },
            { accountKey: accountKeys.clearingSimulated, amountCents: 100 },
          ],
        }),
      ),
    ).toBe('NEGATIVE_BALANCE');

    // the promo pool may mint goodwill credits
    await post(t, {
      type: 'admin_adjust',
      idempotencyKey: 'c',
      reason: 'goodwill',
      entries: [
        { accountKey: accountKeys.platformPromo, amountCents: -500 },
        { accountKey: wallet, amountCents: 500 },
      ],
    });
    expect(await balance(t, accountKeys.platformPromo)).toBe(-500);
    expect(await balance(t, wallet)).toBe(500);
    const report = await integrity(t);
    expect(report.illegalNegatives).toEqual([]);
    expect(report.totalCents).toBe(0);
  });

  it('supports a multi-entry transaction like the escrow release in plan/04', async () => {
    const t = setup();
    const teacher = await makeUser(t, 'teacher');
    const escrow = accountKeys.escrow('lesson1');
    await post(t, {
      type: 'topup',
      idempotencyKey: 'seed',
      entries: [
        { accountKey: accountKeys.clearingSimulated, amountCents: -2000 },
        { accountKey: escrow, amountCents: 2000 },
      ],
    });
    await post(t, {
      type: 'escrow_release',
      idempotencyKey: 'release',
      entries: [
        { accountKey: escrow, amountCents: -2000 },
        { accountKey: accountKeys.teacherWallet(teacher), amountCents: 1480 },
        { accountKey: accountKeys.holdback('lesson1'), amountCents: 100 },
        { accountKey: accountKeys.platformRevenue, amountCents: 420 },
      ],
    });
    expect(await balance(t, accountKeys.teacherWallet(teacher))).toBe(1480);
    expect(await balance(t, accountKeys.holdback('lesson1'))).toBe(100);
    expect(await balance(t, accountKeys.platformRevenue)).toBe(420);
    expect(await balance(t, escrow)).toBe(0);
    expect(await integrity(t)).toMatchObject({ wrongBalances: [], totalCents: 0 });
  });

  it('keeps the books balanced after many random valid and invalid postings', async () => {
    const t = setup();
    const ids = [await makeUser(t, 'a'), await makeUser(t, 'b'), await makeUser(t, 'c')];
    const wallets = ids.map((id) => accountKeys.studentWallet(id));
    let seed = 12345;
    const random = (max: number) => {
      seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff;
      return seed % max;
    };

    for (let i = 0; i < 150; i += 1) {
      const from = random(4) === 0 ? accountKeys.clearingSimulated : wallets[random(3)]!;
      const to = wallets[random(3)]!;
      if (from === to) continue;
      const amount = 1 + random(5000);
      await code(
        post(t, {
          type: 'admin_adjust',
          idempotencyKey: `fuzz-${i % 100}`, // some repeats on purpose
          entries: [
            { accountKey: from, amountCents: -amount },
            { accountKey: to, amountCents: amount },
          ],
        }),
      );
    }
    const report = await integrity(t);
    expect(report.unbalancedTransactions).toEqual([]);
    expect(report.wrongBalances).toEqual([]);
    expect(report.illegalNegatives).toEqual([]);
    expect(report.totalCents).toBe(0);
  });
});

describe('ledger:verify', () => {
  it('reports a cached balance that differs from its entries', async () => {
    const t = setup();
    const userId = await makeUser(t, 'ann');
    const wallet = accountKeys.studentWallet(userId);
    await post(t, {
      type: 'topup',
      idempotencyKey: 'k',
      entries: [
        { accountKey: accountKeys.clearingSimulated, amountCents: -1000 },
        { accountKey: wallet, amountCents: 1000 },
      ],
    });
    await t.run(async (ctx) => {
      const account = await ctx.db
        .query('ledgerAccounts')
        .withIndex('by_key', (q) => q.eq('key', wallet))
        .unique();
      await ctx.db.patch(account!._id, { balanceCents: 999 });
    });
    const report = await t.query(internal.ledger.verify, {});
    expect(report.wrongBalances).toEqual([{ key: wallet, cached: 999, actual: 1000 }]);
  });
});
