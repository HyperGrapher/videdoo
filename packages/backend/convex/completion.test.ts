/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUR_MS, MINUTE_MS, accountKeys } from '@videdoo/shared';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { checkLedgerIntegrity } from './lib/ledger';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

const NOW = Date.parse('2026-06-01T08:00:00Z');
const START = NOW + 50 * HOUR_MS;
const END = START + 50 * MINUTE_MS;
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

export async function setup() {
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
  await as.student.mutation(api.wallet.topUp, {
    credits: 100,
    idempotencyKey: 'key-student-100-0001',
  });

  const bookLesson = async (startsAt = START, durationMin = 50) =>
    (
      await as.student.mutation(api.lessons.book, {
        teacherId: ids.teacher,
        language: 'tr',
        kind: 'single',
        durationMin,
        startsAt,
      } as never)
    ).lessonId as Id<'lessons'>;
  const lesson = async (lessonId: Id<'lessons'>) =>
    await t.run(async (ctx) => (await ctx.db.get(lessonId))!);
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

  /**
   * A booked lesson that was held: who joined, whether they were together long enough to count,
   * and the room closed at the end plus the grace.
   */
  const heldLesson = async (
    options: { teacher?: boolean; student?: boolean; verified?: boolean } = {},
  ) => {
    const lessonId = await bookLesson();
    vi.setSystemTime(START - 5 * MINUTE_MS);
    if (options.teacher !== false) await as.teacher.mutation(api.lessons.joinRoom, { lessonId });
    if (options.student !== false) await as.student.mutation(api.lessons.joinRoom, { lessonId });
    if (options.verified) {
      await t.run(async (ctx) => {
        const row = await ctx.db
          .query('lessonAttendance')
          .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
          .unique();
        await ctx.db.patch(row!._id, { state: { ...row!.state, bothConnectedMs: 45 * MINUTE_MS } });
      });
    }
    vi.setSystemTime(END + 6 * MINUTE_MS);
    await t.mutation(internal.lessons.closeDueRooms, {});
    return lessonId;
  };
  return { t, as, ids, bookLesson, lesson, balanceOf, books, notices, heldLesson };
}

export async function code(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
  return 'no error';
}

describe('closing a lesson', () => {
  it('moves it to awaiting_confirmation, tells the student, and times auto-confirm by attendance', async () => {
    const s = await setup();
    const verified = await s.heldLesson({ verified: true });
    expect(await s.lesson(verified)).toMatchObject({
      status: 'awaiting_confirmation',
      verified: true,
      autoConfirmAt: END + 24 * HOUR_MS,
    });
    expect(await s.notices('student')).toContain('lesson_ended');
  });

  it('waits 72 hours when the two were not together long enough', async () => {
    const s = await setup();
    const lessonId = await s.heldLesson();
    expect(await s.lesson(lessonId)).toMatchObject({
      verified: false,
      autoConfirmAt: END + 72 * HOUR_MS,
    });
  });
});

describe('confirming a lesson', () => {
  it('pays the teacher, the platform and the holdback account, and keeps the books balanced', async () => {
    const s = await setup();
    const lessonId = await s.heldLesson({ verified: true });
    await s.as.student.mutation(api.lessons.confirm, { lessonId, stars: 5 });

    expect(await s.lesson(lessonId)).toMatchObject({ status: 'completed', completedBy: 'student' });
    // 20 credits: 21% commission, 5% holdback, the rest to the teacher.
    expect(await s.balanceOf(accountKeys.escrow(lessonId))).toBe(0);
    expect(await s.balanceOf(accountKeys.teacherWallet(s.ids.teacher))).toBe(1480);
    expect(await s.balanceOf(accountKeys.platformRevenue)).toBe(420);
    expect(await s.balanceOf(accountKeys.holdback(lessonId))).toBe(100);
    expect(await s.balanceOf(accountKeys.studentWallet(s.ids.student))).toBe(8000);
    expect(await s.notices('teacher')).toContain('lesson_completed');
    await s.books();

    // The private rating was saved with it.
    const ratings = await s.t.run(async (ctx) => await ctx.db.query('lessonRatings').collect());
    expect(ratings).toHaveLength(1);
    expect(ratings[0]).toMatchObject({ stars: 5, teacherId: s.ids.teacher });
  });

  it('pays the holdback out at once when the recording was already uploaded on time', async () => {
    const s = await setup();
    const lessonId = await s.heldLesson({ verified: true });
    await s.t.run(async (ctx) => {
      await ctx.db.insert('recordings', {
        lessonId,
        teacherId: s.ids.teacher,
        studentId: s.ids.student,
        status: 'ready',
        dueAt: END + 24 * HOUR_MS,
        late: false,
        uploadedAt: Date.now(),
      });
    });
    await s.as.student.mutation(api.lessons.confirm, { lessonId });
    expect(await s.balanceOf(accountKeys.holdback(lessonId))).toBe(0);
    expect(await s.balanceOf(accountKeys.teacherWallet(s.ids.teacher))).toBe(1580);
    await s.books();
  });

  it('lets the first paid lesson unlock contact details for the pair', async () => {
    const s = await setup();
    const conversation = await s.as.student.mutation(api.messages.start, {
      otherUserId: s.ids.teacher,
    });
    const lessonId = await s.heldLesson({ verified: true });
    await s.as.student.mutation(api.lessons.confirm, { lessonId });
    const row = await s.t.run(async (ctx) => await ctx.db.get(conversation));
    expect(row?.firstPaidLessonAt).toBeDefined();
  });

  it('is for the student, once, and only while it awaits confirmation', async () => {
    const s = await setup();
    const lessonId = await s.heldLesson({ verified: true });
    expect(await code(s.as.teacher.mutation(api.lessons.confirm, { lessonId }))).not.toBe(
      'no error',
    );
    expect(await code(s.as.student.mutation(api.lessons.confirm, { lessonId, stars: 6 }))).toBe(
      'INVALID_RATING',
    );
    expect((await s.lesson(lessonId)).status).toBe('awaiting_confirmation');
    await s.as.student.mutation(api.lessons.confirm, { lessonId });
    expect(await code(s.as.student.mutation(api.lessons.confirm, { lessonId }))).toBe(
      'WRONG_STATUS',
    );
    expect(await s.balanceOf(accountKeys.teacherWallet(s.ids.teacher))).toBe(1480);
    await s.books();
  });
});

describe('auto-confirm', () => {
  it('confirms a verified lesson 24 hours after it ended, and not before', async () => {
    const s = await setup();
    const lessonId = await s.heldLesson({ verified: true });
    vi.setSystemTime(END + 24 * HOUR_MS - MINUTE_MS);
    expect(await s.t.mutation(internal.lessons.autoConfirmDue, {})).toBe(0);
    vi.setSystemTime(END + 24 * HOUR_MS + MINUTE_MS);
    expect(await s.t.mutation(internal.lessons.autoConfirmDue, {})).toBe(1);
    expect(await s.lesson(lessonId)).toMatchObject({ status: 'completed', completedBy: 'auto' });
    expect(await s.balanceOf(accountKeys.teacherWallet(s.ids.teacher))).toBe(1480);
    // Running it again changes nothing.
    expect(await s.t.mutation(internal.lessons.autoConfirmDue, {})).toBe(0);
    await s.books();
  });

  it('waits 72 hours for a lesson that was not verified', async () => {
    const s = await setup();
    const lessonId = await s.heldLesson({});
    vi.setSystemTime(END + 30 * HOUR_MS);
    expect(await s.t.mutation(internal.lessons.autoConfirmDue, {})).toBe(0);
    vi.setSystemTime(END + 73 * HOUR_MS);
    expect(await s.t.mutation(internal.lessons.autoConfirmDue, {})).toBe(1);
    expect((await s.lesson(lessonId)).status).toBe('completed');
  });

  it('refunds a lesson the teacher never joined instead of paying it', async () => {
    const s = await setup();
    const lessonId = await s.heldLesson({ teacher: false });
    expect((await s.lesson(lessonId)).verified).toBe(false);
    vi.setSystemTime(END + 73 * HOUR_MS);
    await s.t.mutation(internal.lessons.autoConfirmDue, {});
    expect(await s.lesson(lessonId)).toMatchObject({
      status: 'no_show_teacher',
      teacherAbsent: true,
    });
    expect(await s.balanceOf(accountKeys.studentWallet(s.ids.student))).toBe(10_000);
    expect(await s.balanceOf(accountKeys.teacherWallet(s.ids.teacher))).toBe(0);
    expect(await s.notices('student')).toContain('lesson_no_show');
    await s.books();
  });

  it('leaves a lesson with an open issue alone', async () => {
    const s = await setup();
    const lessonId = await s.heldLesson({ verified: true });
    await s.t.run(async (ctx) => await ctx.db.patch(lessonId, { status: 'in_issue' }));
    vi.setSystemTime(END + 30 * HOUR_MS);
    expect(await s.t.mutation(internal.lessons.autoConfirmDue, {})).toBe(0);
    expect((await s.lesson(lessonId)).status).toBe('in_issue');
  });
});

describe('absence reports', () => {
  it('lets the teacher mark a student who never came absent after 15 minutes, and pays the teacher', async () => {
    const s = await setup();
    const lessonId = await s.bookLesson();
    vi.setSystemTime(START - 5 * MINUTE_MS);
    await s.as.teacher.mutation(api.lessons.joinRoom, { lessonId });
    vi.setSystemTime(START + 14 * MINUTE_MS);
    expect(await code(s.as.teacher.mutation(api.lessons.reportAbsence, { lessonId }))).toBe(
      'TOO_EARLY',
    );
    vi.setSystemTime(START + 15 * MINUTE_MS);
    await s.as.teacher.mutation(api.lessons.reportAbsence, { lessonId });
    expect(await s.lesson(lessonId)).toMatchObject({
      status: 'no_show_student',
      completedBy: 'no_show',
    });
    expect(await s.balanceOf(accountKeys.teacherWallet(s.ids.teacher))).toBe(1480);
    expect(await s.notices('student')).toContain('lesson_no_show');
    await s.books();
    // Done once.
    expect(await code(s.as.teacher.mutation(api.lessons.reportAbsence, { lessonId }))).toBe(
      'WRONG_STATUS',
    );
  });

  it('refuses it when the student did join', async () => {
    const s = await setup();
    const lessonId = await s.bookLesson();
    vi.setSystemTime(START - 5 * MINUTE_MS);
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId });
    vi.setSystemTime(START + 20 * MINUTE_MS);
    expect(await code(s.as.teacher.mutation(api.lessons.reportAbsence, { lessonId }))).toBe(
      'JOINED',
    );
  });

  it('lets the student report a teacher who never came, refunds everything and marks the teacher absent', async () => {
    const s = await setup();
    const lessonId = await s.bookLesson();
    vi.setSystemTime(START + 16 * MINUTE_MS);
    await s.as.student.mutation(api.lessons.reportAbsence, { lessonId });
    expect(await s.lesson(lessonId)).toMatchObject({
      status: 'no_show_teacher',
      teacherAbsent: true,
    });
    expect(await s.balanceOf(accountKeys.studentWallet(s.ids.student))).toBe(10_000);
    expect(await s.balanceOf(accountKeys.escrow(lessonId))).toBe(0);
    expect(await s.notices('teacher')).toContain('lesson_no_show');
    await s.books();
  });

  it('refuses a stranger and a teacher who did join', async () => {
    const s = await setup();
    const lessonId = await s.bookLesson();
    vi.setSystemTime(START - 5 * MINUTE_MS);
    await s.as.teacher.mutation(api.lessons.joinRoom, { lessonId });
    vi.setSystemTime(START + 20 * MINUTE_MS);
    expect(await code(s.as.student.mutation(api.lessons.reportAbsence, { lessonId }))).toBe(
      'JOINED',
    );
    expect(await code(s.as.admin.mutation(api.lessons.reportAbsence, { lessonId }))).not.toBe(
      'no error',
    );
  });
});
