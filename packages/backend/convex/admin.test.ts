/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accountKeys, creditsToCents } from '@videdoo/shared';
import { api, internal } from './_generated/api';
import { checkLedgerIntegrity } from './lib/ledger';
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

async function setup() {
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
  const id = async (who: Who) =>
    await t.run(async (ctx) => {
      const user = await ctx.db
        .query('users')
        .filter((q) => q.eq(q.field('clerkId'), people[who].subject))
        .unique();
      return user!._id;
    });
  const ids = {
    student: await id('student'),
    teacher: await id('teacher'),
    admin: await id('admin'),
  };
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
  return { t, as, ids, balanceOf, books };
}

async function code(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
  return 'no error';
}

describe('admin ledger', () => {
  it('adds and takes credits on a wallet against the goodwill account, with a reason and an audit row', async () => {
    const s = await setup();
    const wallet = accountKeys.studentWallet(s.ids.student);
    await s.as.admin.mutation(api.adminLedger.adjust, {
      accountKey: wallet,
      amountCents: creditsToCents(5),
      reason: 'Goodwill after a failed lesson',
      requestKey: 'adjust-key-0001',
    });
    expect(await s.balanceOf(wallet)).toBe(creditsToCents(5));
    expect(await s.balanceOf(accountKeys.platformPromo)).toBe(-creditsToCents(5));
    await s.as.admin.mutation(api.adminLedger.adjust, {
      accountKey: wallet,
      amountCents: -creditsToCents(2),
      reason: 'Taken back, paid twice',
      requestKey: 'adjust-key-0002',
    });
    expect(await s.balanceOf(wallet)).toBe(creditsToCents(3));
    const view = await s.as.admin.query(api.adminLedger.account, { key: wallet });
    expect(view?.movements.map((m) => [m.type, m.amountCents, m.reason, m.actorName])).toEqual([
      ['admin_adjust', -creditsToCents(2), 'Taken back, paid twice', 'Ada Admin'],
      ['admin_adjust', creditsToCents(5), 'Goodwill after a failed lesson', 'Ada Admin'],
    ]);
    const audit = await s.as.admin.query(api.admin.audit, { action: 'ledger.' });
    expect(audit.map((row) => row.action)).toEqual(['ledger.adjust', 'ledger.adjust']);
    await s.books();
    expect(await s.as.admin.query(api.adminLedger.verify, {})).toMatchObject({ ok: true });
  });

  it('checks the reason, the account, the amount and the balance, and replays a repeated request', async () => {
    const s = await setup();
    const wallet = accountKeys.studentWallet(s.ids.student);
    const adjust = (args: Partial<{ accountKey: string; amountCents: number; reason: string }>) =>
      code(
        s.as.admin.mutation(api.adminLedger.adjust, {
          accountKey: wallet,
          amountCents: 500,
          reason: 'A good enough reason',
          requestKey: 'adjust-key-0003',
          ...args,
        }),
      );
    expect(await adjust({ reason: 'no' })).toBe('REASON_REQUIRED');
    expect(await adjust({ amountCents: 0 })).toBe('INVALID_AMOUNT');
    expect(await adjust({ amountCents: 1.5 })).toBe('INVALID_AMOUNT');
    expect(await adjust({ accountKey: accountKeys.platformRevenue })).toBe('INVALID_ACCOUNT');
    expect(await adjust({ accountKey: 'student:nobody:wallet' })).toBe('INVALID_ACCOUNT');
    expect(await adjust({ amountCents: -500 })).toBe('INSUFFICIENT_FUNDS');
    expect(await adjust({})).toBe('no error');
    // The same request key again changes nothing.
    expect(await adjust({})).toBe('no error');
    expect(await s.balanceOf(wallet)).toBe(500);
    expect(
      await code(
        s.as.student.mutation(api.adminLedger.adjust, {
          accountKey: wallet,
          amountCents: 500,
          reason: 'I would like more credits',
          requestKey: 'adjust-key-0004',
        }),
      ),
    ).not.toBe('no error');
    await s.books();
  });

  it('finds accounts by e-mail, name, key and lesson id', async () => {
    const s = await setup();
    const lessonId = await s.t.mutation(internal.devTools.seedPaidLesson, {
      teacherClerkId: people.teacher.subject,
      studentClerkId: people.student.subject,
    });
    const keys = async (text: string) =>
      (await s.as.admin.query(api.adminLedger.lookup, { text })).map((a) => a.key).sort();
    expect(await keys('ela@')).toContain(accountKeys.studentWallet(s.ids.student));
    expect(await keys('Tara')).toContain(accountKeys.teacherWallet(s.ids.teacher));
    expect(await keys(accountKeys.platformPromo)).toEqual([accountKeys.platformPromo]);
    expect(await keys(String(lessonId))).toEqual([accountKeys.escrow(String(lessonId))]);
    expect(await keys('')).toEqual([]);
    expect(await keys('nobody-by-this-name')).toEqual([]);
    expect(await code(s.as.student.query(api.adminLedger.lookup, { text: 'ela' }))).not.toBe(
      'no error',
    );
  });
});

describe('admin lessons', () => {
  it('searches lessons by status and person and shows one in detail with its money', async () => {
    const s = await setup();
    const lessonId = (await s.t.mutation(internal.devTools.seedPaidLesson, {
      teacherClerkId: people.teacher.subject,
      studentClerkId: people.student.subject,
    }))!;
    expect(await s.as.admin.query(api.adminLessons.search, {})).toHaveLength(1);
    expect(
      await s.as.admin.query(api.adminLessons.search, {
        status: 'awaiting_confirmation',
        text: 'tara',
      }),
    ).toHaveLength(1);
    expect(await s.as.admin.query(api.adminLessons.search, { status: 'completed' })).toHaveLength(
      0,
    );
    expect(await s.as.admin.query(api.adminLessons.search, { text: 'someone else' })).toHaveLength(
      0,
    );
    const detail = await s.as.admin.query(api.adminLessons.detail, { lessonId });
    expect(detail).toMatchObject({
      status: 'awaiting_confirmation',
      teacherName: 'Tara Teacher',
      studentName: 'Ela Student',
      escrowCents: 2000,
      verified: true,
    });
    expect(detail?.money.map((m) => m.type)).toEqual(['escrow_hold']);
    expect(await s.as.admin.query(api.adminLessons.detail, { lessonId: 'nonsense' })).toBeNull();
    expect(await code(s.as.teacher.query(api.adminLessons.detail, { lessonId }))).not.toBe(
      'no error',
    );
  });
});

describe('admin users and reports', () => {
  it('suspends a person, who then cannot use the app, and lets them back in', async () => {
    const s = await setup();
    const found = await s.as.admin.query(api.adminUsers.search, { text: 'ela', role: 'student' });
    expect(found.map((u) => u.displayName)).toEqual(['Ela Student']);
    expect(
      await code(
        s.as.admin.mutation(api.adminUsers.setSuspended, {
          userId: s.ids.student,
          suspended: true,
          reason: '',
        }),
      ),
    ).toBe('REASON_REQUIRED');
    await s.as.admin.mutation(api.adminUsers.setSuspended, {
      userId: s.ids.student,
      suspended: true,
      reason: 'Abusive messages',
    });
    expect(await code(s.as.student.query(api.wallet.summary, {}))).toBe('SUSPENDED');
    await s.as.admin.mutation(api.adminUsers.setSuspended, {
      userId: s.ids.student,
      suspended: false,
      reason: 'Appeal accepted',
    });
    expect(await code(s.as.student.query(api.wallet.summary, {}))).toBe('no error');
    // An admin cannot be suspended here.
    expect(
      await code(
        s.as.admin.mutation(api.adminUsers.setSuspended, {
          userId: s.ids.admin,
          suspended: true,
          reason: 'Not allowed',
        }),
      ),
    ).toBe('FORBIDDEN');
    const audit = await s.as.admin.query(api.admin.audit, { action: 'user.' });
    expect(audit.map((row) => row.action)).toEqual(['user.unsuspend', 'user.suspend']);
  });

  it('hides a teacher from search by hand and shows them again', async () => {
    const s = await setup();
    const inSearch = async () => (await s.t.query(api.teachers.search, {})).items.length;
    expect(await inSearch()).toBe(1);
    await s.as.admin.mutation(api.adminUsers.setTeacherVisible, {
      userId: s.ids.teacher,
      visible: false,
      reason: 'Complaint under review',
    });
    expect(await inSearch()).toBe(0);
    const [row] = await s.as.admin.query(api.adminUsers.search, { role: 'teacher' });
    expect(row?.teacher).toMatchObject({ visible: false, listed: false });
    // The daily reliability job does not undo a hide by hand.
    await s.t.mutation(internal.teacherStats.refreshAll, {});
    expect(await inSearch()).toBe(0);
    await s.as.admin.mutation(api.adminUsers.setTeacherVisible, {
      userId: s.ids.teacher,
      visible: true,
      reason: 'Cleared',
    });
    expect(await inSearch()).toBe(1);
  });

  it('lists reports with the reported message and closes them', async () => {
    const s = await setup();
    const conversationId = await s.as.student.mutation(api.messages.start, {
      otherUserId: s.ids.teacher,
    });
    await s.as.teacher.mutation(api.messages.send, {
      conversationId: conversationId as never,
      body: 'Hello, rude words here',
    } as never);
    const messageId = await s.t.run(async (ctx) => (await ctx.db.query('messages').first())!._id);
    await s.as.student.mutation(api.messages.reportMessage, { messageId, note: 'Rude' });
    const [report] = await s.as.admin.query(api.adminUsers.reports, {});
    expect(report).toMatchObject({
      context: 'message',
      note: 'Rude',
      reporterName: 'Ela Student',
      targetName: 'Tara Teacher',
      text: 'Hello, rude words here',
    });
    await s.as.admin.mutation(api.adminUsers.resolveReport, {
      reportId: report!.id,
      status: 'actioned',
    });
    expect(await s.as.admin.query(api.adminUsers.reports, {})).toHaveLength(0);
    expect(await s.as.admin.query(api.adminUsers.reports, { status: 'actioned' })).toHaveLength(1);
    expect(
      await code(
        s.as.admin.mutation(api.adminUsers.resolveReport, {
          reportId: report!.id,
          status: 'dismissed',
        }),
      ),
    ).toBe('WRONG_STATUS');
  });
});

describe('admin settings', () => {
  it('saves overrides that take effect, shows what is in force, and refuses values that make no sense', async () => {
    const s = await setup();
    const before = await s.as.admin.query(api.settings.adminView, {});
    expect(before.overriddenGroups).toEqual([]);
    expect(before.policy.payoutMinCents).toBe(creditsToCents(30));

    await s.as.admin.mutation(api.settings.save, {
      values: { payoutMinCents: creditsToCents(40) },
    });
    const after = await s.as.admin.query(api.settings.adminView, {});
    expect(after.overriddenGroups).toEqual(['payoutMinCents']);
    expect(after.policy.payoutMinCents).toBe(creditsToCents(40));
    expect((await s.as.teacher.query(api.settings.get, {})).payoutMinCents).toBe(
      creditsToCents(40),
    );

    const bad = await s.as.admin
      .mutation(api.settings.save, { values: { holdbackBp: 20_000 } })
      .catch((error: { data?: { code?: string; problems?: { path: string }[] } }) => error.data);
    expect(bad).toMatchObject({
      code: 'INVALID_SETTINGS',
      problems: [{ path: 'holdbackBp', reason: 'too_large' }],
    });
    // The refused save changed nothing.
    expect((await s.as.admin.query(api.settings.adminView, {})).overriddenGroups).toEqual([
      'payoutMinCents',
    ]);
    // Saving with no overrides goes back to the defaults.
    await s.as.admin.mutation(api.settings.save, { values: {} });
    expect((await s.as.admin.query(api.settings.adminView, {})).policy.payoutMinCents).toBe(
      creditsToCents(30),
    );
    expect(await code(s.as.teacher.mutation(api.settings.save, { values: {} }))).not.toBe(
      'no error',
    );
    const audit = await s.as.admin.query(api.admin.audit, { action: 'settings.' });
    expect(audit).toHaveLength(2);
  });
});

describe('admin overview', () => {
  it('counts what waits for an admin, and only an admin can read it', async () => {
    const { t, as, ids } = await setup();
    expect(await as.admin.query(api.admin.overview, {})).toEqual({
      applications: 0,
      payouts: 0,
      issues: 0,
      reports: 0,
      capped: { applications: false, payouts: false, issues: false, reports: false },
    });
    await t.run(async (ctx) => {
      await ctx.db.insert('payouts', {
        teacherId: ids.teacher,
        amountCents: 1000,
        method: 'simulated',
        status: 'requested',
        requestKey: 'a',
        requestedAt: NOW,
      });
      await ctx.db.insert('payouts', {
        teacherId: ids.teacher,
        amountCents: 500,
        method: 'simulated',
        status: 'paid',
        requestKey: 'b',
        requestedAt: NOW,
        paidAt: NOW,
      });
    });
    expect((await as.admin.query(api.admin.overview, {})).payouts).toBe(1);
    await expect(as.student.query(api.admin.overview, {})).rejects.toThrow();
  });
});
