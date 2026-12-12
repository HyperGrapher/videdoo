/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { accountKeys, DEFAULT_POLICY } from '@videdoo/shared';
import { api, internal } from './_generated/api';
import { checkLedgerIntegrity } from './lib/ledger';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

const alice = { subject: 'user_alice', email: 'alice@example.com', name: 'Alice Kaya' };
const bob = { subject: 'user_bob', email: 'bob@example.com', name: 'Bob' };
const syncArgs = { uiLanguage: 'en', timeZone: 'Europe/Istanbul', confirmed18: true } as const;

async function signedUp(identity = alice) {
  const t = convexTest(schema, modules);
  const as = t.withIdentity(identity);
  await as.mutation(api.users.syncMe, syncArgs);
  return { t, as };
}

async function code(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
  return 'no error';
}

describe('wallet.summary', () => {
  it('starts at zero', async () => {
    const { as } = await signedUp();
    expect(await as.query(api.wallet.summary, {})).toEqual({ balanceCents: 0 });
  });

  it('needs a signed-in student', async () => {
    const t = convexTest(schema, modules);
    expect(await code(t.query(api.wallet.summary, {}))).toBe('UNAUTHENTICATED');
    expect(await code(t.withIdentity(alice).query(api.wallet.summary, {}))).toBe('NO_ACCOUNT');
  });

  it('is refused for an account without the student role', async () => {
    const { t, as } = await signedUp();
    await t.run(async (ctx) => {
      const user = await ctx.db.query('users').unique();
      await ctx.db.patch(user!._id, { roles: ['teacher'] });
    });
    expect(await code(as.query(api.wallet.summary, {}))).toBe('FORBIDDEN');
  });
});

describe('wallet.topUp', () => {
  it('adds the pack to the wallet through a zero-sum ledger transaction', async () => {
    const { t, as } = await signedUp();
    const result = await as.mutation(api.wallet.topUp, {
      credits: 25,
      idempotencyKey: 'attempt-0001',
    });
    expect(result).toEqual({ balanceCents: 2500, replayed: false });
    expect(await as.query(api.wallet.summary, {})).toEqual({ balanceCents: 2500 });

    const report = await t.run((ctx) => checkLedgerIntegrity(ctx));
    expect(report).toMatchObject({
      transactions: 1,
      wrongBalances: [],
      unbalancedTransactions: [],
      totalCents: 0,
    });
    const clearing = await t.run((ctx) =>
      ctx.db
        .query('ledgerAccounts')
        .withIndex('by_key', (q) => q.eq('key', accountKeys.clearingSimulated))
        .unique(),
    );
    expect(clearing?.balanceCents).toBe(-2500);
  });

  it('adds the credits once when the same attempt is sent twice (double click, lost response)', async () => {
    const { as } = await signedUp();
    const first = await as.mutation(api.wallet.topUp, {
      credits: 10,
      idempotencyKey: 'attempt-0001',
    });
    const second = await as.mutation(api.wallet.topUp, {
      credits: 10,
      idempotencyKey: 'attempt-0001',
    });
    expect(first.replayed).toBe(false);
    expect(second).toEqual({ balanceCents: 1000, replayed: true });
    expect((await as.query(api.wallet.summary, {})).balanceCents).toBe(1000);
  });

  it('refuses reusing an attempt key for a different pack', async () => {
    const { as } = await signedUp();
    await as.mutation(api.wallet.topUp, { credits: 10, idempotencyKey: 'attempt-0001' });
    expect(
      await code(as.mutation(api.wallet.topUp, { credits: 50, idempotencyKey: 'attempt-0001' })),
    ).toBe('IDEMPOTENCY_CONFLICT');
    expect((await as.query(api.wallet.summary, {})).balanceCents).toBe(1000);
  });

  it('keeps one user from replaying another user’s key', async () => {
    const t = convexTest(schema, modules);
    const a = t.withIdentity(alice);
    const b = t.withIdentity(bob);
    await a.mutation(api.users.syncMe, syncArgs);
    await b.mutation(api.users.syncMe, syncArgs);
    await a.mutation(api.wallet.topUp, { credits: 10, idempotencyKey: 'attempt-0001' });
    await b.mutation(api.wallet.topUp, { credits: 10, idempotencyKey: 'attempt-0001' });
    expect((await a.query(api.wallet.summary, {})).balanceCents).toBe(1000);
    expect((await b.query(api.wallet.summary, {})).balanceCents).toBe(1000);
  });

  it('only sells the configured packs', async () => {
    const { as } = await signedUp();
    for (const credits of [0, -10, 7, 10.5, 1000, Number.NaN]) {
      expect(
        await code(as.mutation(api.wallet.topUp, { credits, idempotencyKey: 'attempt-0001' })),
      ).toBe('INVALID_PACK');
    }
    for (const credits of DEFAULT_POLICY.topUpPacksCredits) {
      await as.mutation(api.wallet.topUp, { credits, idempotencyKey: `attempt-${credits}-xx` });
    }
    expect((await as.query(api.wallet.summary, {})).balanceCents).toBe(18_500);
  });

  it('uses the packs from the settings document when the admin changed them', async () => {
    const { t, as } = await signedUp();
    await t.mutation(internal.settings.setOverrides, { values: { topUpPacksCredits: [5, 20] } });
    expect(
      await code(as.mutation(api.wallet.topUp, { credits: 10, idempotencyKey: 'attempt-0001' })),
    ).toBe('INVALID_PACK');
    await as.mutation(api.wallet.topUp, { credits: 5, idempotencyKey: 'attempt-0002' });
    expect((await as.query(api.wallet.summary, {})).balanceCents).toBe(500);
  });

  it('rejects a missing or silly attempt key', async () => {
    const { as } = await signedUp();
    expect(await code(as.mutation(api.wallet.topUp, { credits: 10, idempotencyKey: '' }))).toBe(
      'INVALID_KEY',
    );
    expect(
      await code(as.mutation(api.wallet.topUp, { credits: 10, idempotencyKey: 'short' })),
    ).toBe('INVALID_KEY');
    expect(
      await code(as.mutation(api.wallet.topUp, { credits: 10, idempotencyKey: 'x'.repeat(101) })),
    ).toBe('INVALID_KEY');
  });

  it('simulated failure writes nothing', async () => {
    const { t, as } = await signedUp();
    expect(
      await code(
        as.mutation(api.wallet.topUp, {
          credits: 10,
          idempotencyKey: 'attempt-0001',
          simulateFailure: true,
        }),
      ),
    ).toBe('PAYMENT_FAILED');
    expect((await as.query(api.wallet.summary, {})).balanceCents).toBe(0);
    expect((await t.run((ctx) => checkLedgerIntegrity(ctx))).transactions).toBe(0);

    // The same attempt can still succeed afterwards.
    await as.mutation(api.wallet.topUp, { credits: 10, idempotencyKey: 'attempt-0001' });
    expect((await as.query(api.wallet.summary, {})).balanceCents).toBe(1000);
  });

  it('needs a signed-in student', async () => {
    const t = convexTest(schema, modules);
    expect(
      await code(t.mutation(api.wallet.topUp, { credits: 10, idempotencyKey: 'attempt-0001' })),
    ).toBe('UNAUTHENTICATED');
  });
});

describe('wallet.history', () => {
  it('lists the wallet movements newest first and only the caller’s own', async () => {
    const t = convexTest(schema, modules);
    const a = t.withIdentity(alice);
    const b = t.withIdentity(bob);
    await a.mutation(api.users.syncMe, syncArgs);
    await b.mutation(api.users.syncMe, syncArgs);

    await a.mutation(api.wallet.topUp, { credits: 10, idempotencyKey: 'attempt-0001' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await a.mutation(api.wallet.topUp, { credits: 25, idempotencyKey: 'attempt-0002' });
    await b.mutation(api.wallet.topUp, { credits: 100, idempotencyKey: 'attempt-0003' });

    const page = await a.query(api.wallet.history, {
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(page.page.map((item) => [item.type, item.amountCents])).toEqual([
      ['topup', 2500],
      ['topup', 1000],
    ]);
    expect(page.isDone).toBe(true);
  });

  it('pages through long histories', async () => {
    const { as } = await signedUp();
    for (let i = 0; i < 5; i += 1) {
      await as.mutation(api.wallet.topUp, { credits: 10, idempotencyKey: `attempt-000${i}` });
    }
    const first = await as.query(api.wallet.history, {
      paginationOpts: { numItems: 3, cursor: null },
    });
    expect(first.page).toHaveLength(3);
    expect(first.isDone).toBe(false);
    const second = await as.query(api.wallet.history, {
      paginationOpts: { numItems: 3, cursor: first.continueCursor },
    });
    expect(second.page).toHaveLength(2);
    expect(second.isDone).toBe(true);
  });

  it('needs a signed-in student', async () => {
    const t = convexTest(schema, modules);
    expect(
      await code(t.query(api.wallet.history, { paginationOpts: { numItems: 10, cursor: null } })),
    ).toBe('UNAUTHENTICATED');
  });
});

describe('wallet.history on a broken ledger', () => {
  it('throws instead of showing an entry without a transaction as an admin change', async () => {
    const { t, as } = await signedUp();
    await as.mutation(api.wallet.topUp, { credits: 10, idempotencyKey: 'attempt-0001' });
    await t.run(async (ctx) => {
      const entry = await ctx.db.query('ledgerEntries').first();
      await ctx.db.delete(entry!.transactionId);
    });
    expect(
      await code(as.query(api.wallet.history, { paginationOpts: { numItems: 10, cursor: null } })),
    ).toBe('LEDGER_BROKEN');
  });
});

describe('settings', () => {
  it('returns the defaults until the admin overrides a group', async () => {
    const { t, as } = await signedUp();
    expect(await as.query(api.settings.get, {})).toEqual(DEFAULT_POLICY);

    await t.mutation(internal.settings.setOverrides, { values: { payoutMinCents: 5000 } });
    const policy = await as.query(api.settings.get, {});
    expect(policy.payoutMinCents).toBe(5000);
    expect(policy.commissionBp).toEqual(DEFAULT_POLICY.commissionBp);

    // A second write replaces the document; there is still only one.
    await t.mutation(internal.settings.setOverrides, { values: { holdbackBp: 300 } });
    expect((await as.query(api.settings.get, {})).payoutMinCents).toBe(
      DEFAULT_POLICY.payoutMinCents,
    );
    expect((await as.query(api.settings.get, {})).holdbackBp).toBe(300);
    expect(await t.run((ctx) => ctx.db.query('settings').collect())).toHaveLength(1);
  });

  it('needs a signed-in account', async () => {
    const t = convexTest(schema, modules);
    expect(await code(t.query(api.settings.get, {}))).toBe('UNAUTHENTICATED');
  });
});

describe('devTools.deleteUser', () => {
  it('removes the wallet transactions and keeps the books balanced', async () => {
    const t = convexTest(schema, modules);
    const a = t.withIdentity(alice);
    const b = t.withIdentity(bob);
    await a.mutation(api.users.syncMe, syncArgs);
    await b.mutation(api.users.syncMe, syncArgs);
    await a.mutation(api.wallet.topUp, { credits: 25, idempotencyKey: 'attempt-0001' });
    await b.mutation(api.wallet.topUp, { credits: 10, idempotencyKey: 'attempt-0002' });

    await t.mutation(internal.devTools.deleteUser, { clerkId: alice.subject });

    expect((await b.query(api.wallet.summary, {})).balanceCents).toBe(1000);
    const report = await t.run((ctx) => checkLedgerIntegrity(ctx));
    expect(report).toMatchObject({
      transactions: 1,
      accounts: 2, // bob's wallet and the clearing account
      wrongBalances: [],
      totalCents: 0,
    });
  });
});
