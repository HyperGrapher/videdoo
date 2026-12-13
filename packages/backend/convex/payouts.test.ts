/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accountKeys, creditsToCents } from '@videdoo/shared';
import { api, internal } from './_generated/api';
import { checkLedgerIntegrity, postTransaction } from './lib/ledger';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);
const NOW = Date.parse('2026-06-01T08:00:00Z');
const syncArgs = { uiLanguage: 'en', timeZone: 'Europe/Istanbul', confirmed18: true } as const;
const people = {
  student: { subject: 'user_ela', email: 'ela@example.com', name: 'Ela Student' },
  teacher: { subject: 'user_tara', email: 'tara@example.com', name: 'Tara Teacher' },
  admin: { subject: 'user_ada', email: 'ada@example.com', name: 'Ada Admin' },
};
type Who = keyof typeof people;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

async function setup(earnedCredits = 100) {
  const t = convexTest(schema, modules);
  const as = {} as Record<Who, ReturnType<typeof t.withIdentity>>;
  for (const [key, identity] of Object.entries(people)) {
    as[key as Who] = t.withIdentity(identity);
    await as[key as Who].mutation(api.users.syncMe, syncArgs);
  }
  await t.mutation(internal.devTools.setRoles, {
    clerkId: people.admin.subject,
    roles: ['student', 'admin'],
  });
  await t.mutation(internal.devTools.makeTeacher, {
    clerkId: people.teacher.subject,
    headline: 'Friendly Turkish teacher for you',
    lesson25Cents: 1000,
    lesson50Cents: 2000,
    alwaysAvailable: true,
    instantBooking: true,
  });
  const teacherId = await t.run(async (ctx) => {
    const user = await ctx.db
      .query('users')
      .filter((q) => q.eq(q.field('clerkId'), people.teacher.subject))
      .unique();
    return user!._id;
  });
  // The teacher has earned something, as if lessons had been released.
  await t.run(async (ctx) => {
    await postTransaction(ctx, {
      type: 'admin_adjust',
      idempotencyKey: 'seed-earnings',
      reason: 'test',
      entries: [
        { accountKey: accountKeys.clearingSimulated, amountCents: -creditsToCents(earnedCredits) },
        {
          accountKey: accountKeys.teacherWallet(teacherId),
          amountCents: creditsToCents(earnedCredits),
        },
      ],
    });
  });
  const balanceOf = async (key: string) =>
    await t.run(
      async (ctx) =>
        (
          await ctx.db
            .query('ledgerAccounts')
            .withIndex('by_key', (q) => q.eq('key', key))
            .unique()
        )?.balanceCents ?? 0,
    );
  const books = async () => {
    const report = await t.run(async (ctx) => await checkLedgerIntegrity(ctx));
    expect(report.unbalancedTransactions).toEqual([]);
    expect(report.wrongBalances).toEqual([]);
    expect(report.illegalNegatives).toEqual([]);
  };
  const notices = async (who: Who) =>
    (await as[who].query(api.notifications.list, {})).map((n) => n.kind).sort();
  return { t, as, teacherId, balanceOf, books, notices };
}

async function code(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
  return 'no error';
}

const request = (
  s: Awaited<ReturnType<typeof setup>>,
  credits: number,
  requestKey = 'request-key-0001',
) =>
  s.as.teacher.mutation(api.payouts.request, { amountCents: creditsToCents(credits), requestKey });

describe('payout requests', () => {
  it('moves the credits out of the wallet at once and shows them as requested', async () => {
    const s = await setup();
    const payoutId = await request(s, 40);
    expect(await s.balanceOf(accountKeys.teacherWallet(s.teacherId))).toBe(creditsToCents(60));
    expect(await s.balanceOf(accountKeys.payout(payoutId))).toBe(creditsToCents(40));
    const view = await s.as.teacher.query(api.payouts.mine, {});
    expect(view).toMatchObject({
      balanceCents: creditsToCents(60),
      requestedCents: creditsToCents(40),
      paidCents: 0,
      minCents: creditsToCents(30),
    });
    expect(view.payouts).toHaveLength(1);
    expect(view.payouts[0]).toMatchObject({ status: 'requested', amountCents: creditsToCents(40) });
    expect(view.movements[0]).toMatchObject({
      type: 'payout_request',
      amountCents: -creditsToCents(40),
    });
    await s.books();
  });

  it('refuses less than 30 credits, more than the balance, odd amounts and people who are not teachers', async () => {
    const s = await setup();
    expect(await code(request(s, 29))).toBe('BELOW_MINIMUM');
    expect(await code(request(s, 101))).toBe('INSUFFICIENT_FUNDS');
    expect(
      await code(
        s.as.teacher.mutation(api.payouts.request, {
          amountCents: 3050,
          requestKey: 'request-key-0002',
        }),
      ),
    ).toBe('INVALID_AMOUNT');
    expect(
      await code(
        s.as.teacher.mutation(api.payouts.request, {
          amountCents: 3000.5,
          requestKey: 'request-key-0003',
        }),
      ),
    ).toBe('INVALID_AMOUNT');
    expect(
      await code(
        s.as.teacher.mutation(api.payouts.request, { amountCents: 3000, requestKey: 'x' }),
      ),
    ).toBe('INVALID_AMOUNT');
    expect(
      await code(
        s.as.student.mutation(api.payouts.request, {
          amountCents: 3000,
          requestKey: 'request-key-0004',
        }),
      ),
    ).not.toBe('no error');
    expect(await s.balanceOf(accountKeys.teacherWallet(s.teacherId))).toBe(creditsToCents(100));
    await s.books();
  });

  it('takes the minimum from the settings', async () => {
    const s = await setup();
    await s.t.mutation(internal.settings.setOverrides, {
      values: { payoutMinCents: creditsToCents(50) },
    });
    expect(await code(request(s, 40))).toBe('BELOW_MINIMUM');
    await expect(request(s, 50)).resolves.toBeTruthy();
  });

  it('makes one payout when the same request arrives twice', async () => {
    const s = await setup();
    const first = await request(s, 40);
    const second = await request(s, 40);
    expect(second).toBe(first);
    expect(await s.balanceOf(accountKeys.teacherWallet(s.teacherId))).toBe(creditsToCents(60));
    // A new request key is a new payout.
    await request(s, 40, 'request-key-0099');
    expect(await s.balanceOf(accountKeys.teacherWallet(s.teacherId))).toBe(creditsToCents(20));
    await s.books();
  });
});

describe('admin: paid and rejected', () => {
  it('marks a payout paid: the credits leave the platform, the teacher is told, an audit row is written', async () => {
    const s = await setup();
    const payoutId = await request(s, 40);
    const list = await s.as.admin.query(api.payouts.adminList, {});
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ teacherName: 'Tara Teacher', status: 'requested' });
    await s.as.admin.mutation(api.payouts.markPaid, { payoutId, externalRef: 'bank-ref-1' });
    expect(await s.balanceOf(accountKeys.payout(payoutId))).toBe(0);
    // The simulated outside world was paid 40 credits for the payout and gave the 100 earned.
    expect(await s.balanceOf(accountKeys.clearingSimulated)).toBe(-creditsToCents(60));
    expect(await s.as.admin.query(api.payouts.adminList, {})).toHaveLength(0);
    expect(await s.as.admin.query(api.payouts.adminList, { status: 'paid' })).toMatchObject([
      { status: 'paid', externalRef: 'bank-ref-1' },
    ]);
    expect(await s.notices('teacher')).toContain('payout_paid');
    expect(await s.as.teacher.query(api.payouts.mine, {})).toMatchObject({
      paidCents: creditsToCents(40),
      requestedCents: 0,
    });
    const audit = await s.t.run(async (ctx) => await ctx.db.query('auditLog').collect());
    expect(audit.map((row) => row.action)).toContain('payout.paid');
    await s.books();
  });

  it('rejects a payout with a reason and gives the credits back', async () => {
    const s = await setup();
    const payoutId = await request(s, 40);
    expect(await code(s.as.admin.mutation(api.payouts.reject, { payoutId, reason: '  ' }))).toBe(
      'REASON_REQUIRED',
    );
    await s.as.admin.mutation(api.payouts.reject, { payoutId, reason: 'Wrong account details' });
    expect(await s.balanceOf(accountKeys.teacherWallet(s.teacherId))).toBe(creditsToCents(100));
    expect(await s.balanceOf(accountKeys.payout(payoutId))).toBe(0);
    const view = await s.as.teacher.query(api.payouts.mine, {});
    expect(view.payouts[0]).toMatchObject({
      status: 'rejected',
      rejectReason: 'Wrong account details',
    });
    expect(await s.notices('teacher')).toContain('payout_rejected');
    await s.books();
  });

  it('settles each payout once and only for an admin', async () => {
    const s = await setup();
    const payoutId = await request(s, 40);
    expect(await code(s.as.teacher.mutation(api.payouts.markPaid, { payoutId }))).not.toBe(
      'no error',
    );
    expect(
      await code(s.as.student.mutation(api.payouts.reject, { payoutId, reason: 'no' })),
    ).not.toBe('no error');
    await s.as.admin.mutation(api.payouts.markPaid, { payoutId });
    expect(await code(s.as.admin.mutation(api.payouts.markPaid, { payoutId }))).toBe(
      'WRONG_STATUS',
    );
    expect(await code(s.as.admin.mutation(api.payouts.reject, { payoutId, reason: 'late' }))).toBe(
      'WRONG_STATUS',
    );
    expect(await s.balanceOf(accountKeys.teacherWallet(s.teacherId))).toBe(creditsToCents(60));
    await s.books();
  });
});
