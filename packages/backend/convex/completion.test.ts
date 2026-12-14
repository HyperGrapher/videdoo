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

describe('ratings', () => {
  it('rating a lesson that awaits confirmation confirms it', async () => {
    const s = await setup();
    const lessonId = await s.heldLesson({ verified: true });
    await s.as.student.mutation(api.reviews.rateLesson, { lessonId, stars: 4 });
    expect((await s.lesson(lessonId)).status).toBe('completed');
    expect(await s.as.student.query(api.reviews.myRating, { lessonId })).toBe(4);
    expect(await s.balanceOf(accountKeys.teacherWallet(s.ids.teacher))).toBe(1480);
    await s.books();
  });

  it('can be changed afterwards, but only by the lesson’s student and only for a finished lesson', async () => {
    const s = await setup();
    const lessonId = await s.heldLesson({ verified: true });
    await s.as.student.mutation(api.lessons.confirm, { lessonId, stars: 3 });
    await s.as.student.mutation(api.reviews.rateLesson, { lessonId, stars: 5 });
    expect(await s.as.student.query(api.reviews.myRating, { lessonId })).toBe(5);
    const ratings = await s.t.run(async (ctx) => await ctx.db.query('lessonRatings').collect());
    expect(ratings).toHaveLength(1);
    expect(await code(s.as.student.mutation(api.reviews.rateLesson, { lessonId, stars: 0 }))).toBe(
      'INVALID_RATING',
    );
    expect(
      await code(s.as.teacher.mutation(api.reviews.rateLesson, { lessonId, stars: 5 })),
    ).not.toBe('no error');

    const upcoming = await s.bookLesson(START + 24 * HOUR_MS);
    expect(
      await code(s.as.student.mutation(api.reviews.rateLesson, { lessonId: upcoming, stars: 5 })),
    ).toBe('WRONG_STATUS');
  });
});

describe('public reviews', () => {
  /** Three completed lessons with the teacher (the status is set directly: these tests are not about money). */
  async function threeLessons(s: Awaited<ReturnType<typeof setup>>) {
    for (let i = 0; i < 3; i += 1) {
      const lessonId = await s.bookLesson(START + (i + 1) * 24 * HOUR_MS);
      await s.t.run(async (ctx) => await ctx.db.patch(lessonId, { status: 'completed' }));
    }
  }

  it('needs three completed lessons with the teacher', async () => {
    const s = await setup();
    expect(
      await s.as.student.query(api.reviews.myReview, { teacherId: s.ids.teacher }),
    ).toMatchObject({
      completed: 0,
      needed: 3,
      canWrite: false,
      review: null,
    });
    expect(
      await code(
        s.as.student.mutation(api.reviews.writeReview, {
          teacherId: s.ids.teacher,
          stars: 5,
          body: 'Great!',
        }),
      ),
    ).toBe('REVIEW_NOT_YET');
    await threeLessons(s);
    expect(
      (await s.as.student.query(api.reviews.myReview, { teacherId: s.ids.teacher })).canWrite,
    ).toBe(true);
  });

  it('is public, one per student per teacher, editable, and has contact details removed', async () => {
    const s = await setup();
    await threeLessons(s);
    const result = await s.as.student.mutation(api.reviews.writeReview, {
      teacherId: s.ids.teacher,
      stars: 5,
      body: 'Wonderful teacher, write me at ela@example.com or visit https://spam.example/x',
    });
    expect(result.blocked).toBe(true);
    // Anyone can read it, signed in or not.
    const listed = await s.t.query(api.reviews.listForTeacher, { teacherId: s.ids.teacher });
    expect(listed).toHaveLength(1);
    expect(listed[0]!.body).toContain('Wonderful teacher');
    expect(listed[0]!.body).not.toContain('ela@example.com');
    expect(listed[0]!.body).not.toContain('spam.example');
    expect(listed[0]).toMatchObject({ stars: 5, studentName: 'Ela Student' });

    await s.as.student.mutation(api.reviews.writeReview, {
      teacherId: s.ids.teacher,
      stars: 4,
      body: 'Edited: very good',
    });
    const after = await s.t.query(api.reviews.listForTeacher, { teacherId: s.ids.teacher });
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ stars: 4, body: 'Edited: very good' });
    expect(
      await code(
        s.as.student.mutation(api.reviews.writeReview, {
          teacherId: s.ids.teacher,
          stars: 4,
          body: 'a@b.co',
        }),
      ),
    ).toBe('REVIEW_EMPTY');
  });

  it('can be hidden by an admin, stays hidden when edited, and only an admin can do that', async () => {
    const s = await setup();
    await threeLessons(s);
    const { id } = await s.as.student.mutation(api.reviews.writeReview, {
      teacherId: s.ids.teacher,
      stars: 1,
      body: 'Not for me',
    });
    expect(
      await code(s.as.teacher.mutation(api.reviews.setHidden, { reviewId: id, hidden: true })),
    ).not.toBe('no error');
    await s.as.admin.mutation(api.reviews.setHidden, { reviewId: id, hidden: true });
    expect(await s.t.query(api.reviews.listForTeacher, { teacherId: s.ids.teacher })).toEqual([]);
    expect((await s.as.admin.query(api.reviews.adminList, {}))[0]).toMatchObject({
      status: 'hidden',
      teacherName: 'Tara Teacher',
    });
    await s.as.student.mutation(api.reviews.writeReview, {
      teacherId: s.ids.teacher,
      stars: 2,
      body: 'Still not for me',
    });
    expect(await s.t.query(api.reviews.listForTeacher, { teacherId: s.ids.teacher })).toEqual([]);
    await s.as.admin.mutation(api.reviews.setHidden, { reviewId: id, hidden: false });
    expect(await s.t.query(api.reviews.listForTeacher, { teacherId: s.ids.teacher })).toHaveLength(
      1,
    );
  });

  it('gives the teacher a summary of private ratings and the public reviews', async () => {
    const s = await setup();
    await threeLessons(s);
    const lessons = await s.t.run(async (ctx) => await ctx.db.query('lessons').collect());
    for (const [index, lesson] of lessons.entries()) {
      await s.t.run(async (ctx) => {
        await ctx.db.insert('lessonRatings', {
          lessonId: lesson._id,
          studentId: s.ids.student,
          teacherId: s.ids.teacher,
          stars: index === 0 ? 5 : 4,
          createdAt: Date.now(),
        });
      });
    }
    await s.as.student.mutation(api.reviews.writeReview, {
      teacherId: s.ids.teacher,
      stars: 5,
      body: 'Lovely lessons',
    });
    const summary = await s.as.teacher.query(api.reviews.teacherSummary, {});
    expect(summary.ratingCount).toBe(3);
    expect(summary.ratingAvg).toBeCloseTo(13 / 3, 6);
    expect(summary.distribution).toEqual([0, 0, 0, 2, 1]);
    expect(summary.reviews).toHaveLength(1);
    // Anyone can see the counts, with no sign-in.
    const counts = await s.t.query(api.reviews.distribution, { teacherId: s.ids.teacher });
    expect(counts).toEqual({ counts: [0, 0, 0, 2, 1], total: 3 });
  });
});

describe('issues', () => {
  async function inIssue(
    s: Awaited<ReturnType<typeof setup>>,
    opener: 'student' | 'teacher' = 'student',
    over: Record<string, unknown> = {},
  ) {
    const lessonId = await s.heldLesson({ verified: true });
    const issueId = await s.as[opener].mutation(api.issues.open, {
      lessonId,
      reason: 'technical',
      proposal: 'partial_refund',
      partialPct: 50,
      note: 'The sound kept breaking up',
      ...over,
    } as never);
    return { lessonId, issueId };
  }

  it('moves the lesson to in_issue, stops auto-confirm and asks the other side', async () => {
    const s = await setup();
    const { lessonId } = await inIssue(s);
    expect((await s.lesson(lessonId)).status).toBe('in_issue');
    expect(await s.notices('teacher')).toContain('issue_opened');
    const view = await s.as.teacher.query(api.issues.forLesson, { lessonId });
    expect(view).toMatchObject({
      status: 'open',
      proposal: 'partial_refund',
      partialPct: 50,
      canRespond: true,
      canEscalate: false,
    });
    expect(await s.as.student.query(api.issues.forLesson, { lessonId })).toMatchObject({
      canRespond: false,
    });
    vi.setSystemTime(END + 80 * HOUR_MS);
    expect(await s.t.mutation(internal.lessons.autoConfirmDue, {})).toBe(0);
    expect(await s.balanceOf(accountKeys.escrow(lessonId))).toBe(2000);
  });

  it('checks who can open one, when, and what it proposes', async () => {
    const s = await setup();
    const lessonId = await s.heldLesson({ verified: true });
    const open = (args: Record<string, unknown>, who: Who = 'student') =>
      code(
        s.as[who].mutation(api.issues.open, {
          lessonId,
          reason: 'other',
          proposal: 'full_refund',
          ...args,
        } as never),
      );
    expect(await open({}, 'admin')).not.toBe('no error');
    expect(await open({ proposal: 'partial_refund' })).toBe('INVALID_ISSUE');
    expect(await open({ proposal: 'partial_refund', partialPct: 100 })).toBe('INVALID_ISSUE');
    expect(await open({ proposal: 'reschedule', rescheduleStartsAt: NOW })).toBe('INVALID_ISSUE');
    expect(await open({ note: 'call me on +90 555 123 45 67' })).toBe('no error');
    const view = await s.as.student.query(api.issues.forLesson, { lessonId });
    expect(view?.note).not.toContain('555');
    // One at a time: the lesson is in_issue now.
    expect(await open({})).toBe('WRONG_STATUS');
    const upcoming = await s.bookLesson(START + 24 * HOUR_MS);
    expect(
      await code(
        s.as.student.mutation(api.issues.open, {
          lessonId: upcoming,
          reason: 'other',
          proposal: 'full_refund',
        }),
      ),
    ).toBe('WRONG_STATUS');
  });

  it('applies a partial refund when the other side accepts: the student gets half, the teacher is paid for the rest', async () => {
    const s = await setup();
    const { lessonId, issueId } = await inIssue(s);
    await s.as.teacher.mutation(api.issues.respond, { issueId, action: 'accept' });
    expect(await s.lesson(lessonId)).toMatchObject({ status: 'resolved', completedBy: 'issue' });
    expect(await s.balanceOf(accountKeys.studentWallet(s.ids.student))).toBe(9000);
    // The other 1000: 21% commission, 5% holdback, the rest to the teacher.
    expect(await s.balanceOf(accountKeys.platformRevenue)).toBe(210);
    expect(await s.balanceOf(accountKeys.holdback(lessonId))).toBe(50);
    expect(await s.balanceOf(accountKeys.teacherWallet(s.ids.teacher))).toBe(740);
    expect(await s.balanceOf(accountKeys.escrow(lessonId))).toBe(0);
    expect(await s.notices('student')).toContain('issue_resolved');
    expect(await s.as.student.query(api.issues.forLesson, { lessonId })).toMatchObject({
      status: 'resolved',
      resolution: { proposal: 'partial_refund', partialPct: 50, by: 'agreement' },
    });
    await s.books();
  });

  it('pays the teacher in full when the proposal is pay_teacher, and refunds in full on full_refund', async () => {
    const s = await setup();
    const paid = await inIssue(s, 'teacher', { reason: 'student_absent', proposal: 'pay_teacher' });
    await s.as.student.mutation(api.issues.respond, { issueId: paid.issueId, action: 'accept' });
    expect(await s.balanceOf(accountKeys.teacherWallet(s.ids.teacher))).toBe(1480);
    expect((await s.lesson(paid.lessonId)).status).toBe('resolved');

    const refunded = await s.bookLesson(START + 24 * HOUR_MS);
    await s.t.run(async (ctx) =>
      ctx.db.patch(refunded, { status: 'awaiting_confirmation', endedAt: END, verified: true }),
    );
    const issueId = await s.as.student.mutation(api.issues.open, {
      lessonId: refunded,
      reason: 'teacher_absent',
      proposal: 'full_refund',
    });
    await s.as.teacher.mutation(api.issues.respond, { issueId, action: 'accept' });
    expect(await s.lesson(refunded)).toMatchObject({ status: 'resolved', teacherAbsent: true });
    expect(await s.balanceOf(accountKeys.escrow(refunded))).toBe(0);
    expect(await s.balanceOf(accountKeys.teacherWallet(s.ids.teacher))).toBe(1480);
    await s.books();
  });

  it('lets the other side counter, then the first side accept, and keeps the history', async () => {
    const s = await setup();
    const { lessonId, issueId } = await inIssue(s);
    expect(
      await code(s.as.student.mutation(api.issues.respond, { issueId, action: 'accept' })),
    ).toBe('FORBIDDEN');
    expect(
      await code(s.as.teacher.mutation(api.issues.respond, { issueId, action: 'counter' })),
    ).toBe('INVALID_ISSUE');
    await s.as.teacher.mutation(api.issues.respond, {
      issueId,
      action: 'counter',
      proposal: 'partial_refund',
      partialPct: 20,
      note: 'It was only the first five minutes',
    });
    expect(await s.notices('student')).toContain('issue_updated');
    const view = await s.as.student.query(api.issues.forLesson, { lessonId });
    expect(view).toMatchObject({
      status: 'countered',
      proposedBy: 'teacher',
      partialPct: 20,
      canRespond: true,
      canEscalate: true,
    });
    expect(view?.history).toHaveLength(1);
    expect(view?.history[0]).toMatchObject({ by: 'student', partialPct: 50 });

    await s.as.student.mutation(api.issues.respond, { issueId, action: 'accept' });
    expect(await s.balanceOf(accountKeys.studentWallet(s.ids.student))).toBe(8000 + 400);
    await s.books();
  });

  it('goes to an admin after three days, or when someone asks after a counter, and the decision is final', async () => {
    const s = await setup();
    const { lessonId, issueId } = await inIssue(s);
    expect(
      await code(s.as.admin.mutation(api.issues.decide, { issueId, proposal: 'pay_teacher' })),
    ).toBe('WRONG_STATUS');
    vi.setSystemTime(END + 6 * MINUTE_MS + 3 * 24 * HOUR_MS - MINUTE_MS);
    expect(await s.t.mutation(internal.issues.escalateDue, {})).toBe(0);
    vi.setSystemTime(END + 6 * MINUTE_MS + 3 * 24 * HOUR_MS + MINUTE_MS);
    expect(await s.t.mutation(internal.issues.escalateDue, {})).toBe(1);
    expect(await s.as.admin.query(api.issues.adminList, {})).toHaveLength(1);
    const [row] = await s.as.admin.query(api.issues.adminList, {});
    expect(row).toMatchObject({
      teacherName: 'Tara Teacher',
      studentName: 'Ela Student',
      openedBy: 'student',
      lesson: { priceCents: 2000 },
    });

    expect(
      await code(s.as.student.mutation(api.issues.decide, { issueId, proposal: 'full_refund' })),
    ).not.toBe('no error');
    await s.as.admin.mutation(api.issues.decide, {
      issueId,
      proposal: 'full_refund',
      note: 'Attendance shows the teacher left early',
    });
    expect(await s.lesson(lessonId)).toMatchObject({ status: 'resolved' });
    expect(await s.balanceOf(accountKeys.studentWallet(s.ids.student))).toBe(10_000);
    expect(await s.notices('student')).toContain('issue_resolved');
    expect(await s.notices('teacher')).toContain('issue_resolved');
    expect(await s.as.student.query(api.issues.forLesson, { lessonId })).toMatchObject({
      status: 'resolved',
      resolution: { by: 'admin', note: 'Attendance shows the teacher left early' },
    });
    expect(
      await code(s.as.admin.mutation(api.issues.decide, { issueId, proposal: 'pay_teacher' })),
    ).toBe('WRONG_STATUS');
    await s.books();
  });

  it('can ask an admin after a counter-proposal without waiting', async () => {
    const s = await setup();
    const { issueId } = await inIssue(s);
    expect(await code(s.as.student.mutation(api.issues.escalate, { issueId }))).toBe(
      'WRONG_STATUS',
    );
    await s.as.teacher.mutation(api.issues.respond, {
      issueId,
      action: 'counter',
      proposal: 'pay_teacher',
    });
    await s.as.student.mutation(api.issues.escalate, { issueId });
    expect((await s.as.admin.query(api.issues.adminList, {})).map((row) => row.id)).toEqual([
      issueId,
    ]);
  });

  it('puts the lesson back at a new time on a reschedule, keeping the escrow', async () => {
    const s = await setup();
    const newStart = START + 3 * 24 * HOUR_MS;
    const { lessonId, issueId } = await inIssue(s, 'student', {
      proposal: 'reschedule',
      partialPct: undefined,
      rescheduleStartsAt: newStart,
    });
    await s.as.teacher.mutation(api.issues.respond, { issueId, action: 'accept' });
    expect(await s.lesson(lessonId)).toMatchObject({
      status: 'confirmed',
      startsAt: newStart,
      endsAt: newStart + 50 * MINUTE_MS,
    });
    expect((await s.lesson(lessonId)).endedAt).toBeUndefined();
    expect(await s.balanceOf(accountKeys.escrow(lessonId))).toBe(2000);
    const rows = await s.t.run(async (ctx) => ({
      attendance: await ctx.db.query('lessonAttendance').collect(),
      recordings: await ctx.db.query('recordings').collect(),
    }));
    expect(rows.attendance).toHaveLength(0);
    expect(rows.recordings).toHaveLength(0);
    await s.books();
  });

  it('refuses a reschedule to a taken slot or when a recording was already uploaded', async () => {
    const s = await setup();
    const taken = START + 3 * 24 * HOUR_MS;
    await s.bookLesson(taken);
    const first = await inIssue(s, 'student', {
      proposal: 'reschedule',
      partialPct: undefined,
      rescheduleStartsAt: taken,
    });
    expect(
      await code(
        s.as.teacher.mutation(api.issues.respond, { issueId: first.issueId, action: 'accept' }),
      ),
    ).toBe('SLOT_TAKEN');
    expect((await s.lesson(first.lessonId)).status).toBe('in_issue');

    const second = await s.bookLesson(START + 5 * 24 * HOUR_MS);
    await s.t.run(async (ctx) => {
      await ctx.db.patch(second, { status: 'awaiting_confirmation', endedAt: END, verified: true });
      await ctx.db.insert('recordings', {
        lessonId: second,
        teacherId: s.ids.teacher,
        studentId: s.ids.student,
        status: 'ready',
        dueAt: END,
        late: false,
      });
    });
    const issueId = await s.as.student.mutation(api.issues.open, {
      lessonId: second,
      reason: 'other',
      proposal: 'reschedule',
      rescheduleStartsAt: START + 8 * 24 * HOUR_MS,
    });
    expect(
      await code(s.as.teacher.mutation(api.issues.respond, { issueId, action: 'accept' })),
    ).toBe('RECORDING_EXISTS');
  });
});

describe('teacher stats, reliability and ranking', () => {
  async function bookMany(s: Awaited<ReturnType<typeof setup>>, count: number) {
    const ids: Id<'lessons'>[] = [];
    for (let i = 0; i < count; i += 1) {
      ids.push(await s.bookLesson(START + i * 2 * HOUR_MS, 25));
    }
    return ids;
  }
  const profileOf = async (s: Awaited<ReturnType<typeof setup>>) =>
    await s.t.run(
      async (ctx) =>
        (await ctx.db
          .query('teacherProfiles')
          .withIndex('by_user', (q) => q.eq('userId', s.ids.teacher))
          .unique())!,
    );
  const inSearch = async (s: Awaited<ReturnType<typeof setup>>) =>
    (await s.t.query(api.teachers.search, {})).items.map((item) => item.userId);

  it('hides a teacher with five absences in 90 days, keeps existing students booking, and lists them again when the numbers recover', async () => {
    const s = await setup();
    const lessons = await bookMany(s, 5);
    expect(await inSearch(s)).toEqual([s.ids.teacher]);
    await s.t.run(async (ctx) => {
      for (const id of lessons) {
        await ctx.db.patch(id, { status: 'no_show_teacher', teacherAbsent: true });
      }
    });
    expect(await s.t.mutation(internal.teacherStats.refreshAll, {})).toBe(1);
    const hidden = await profileOf(s);
    expect(hidden).toMatchObject({
      hiddenByReliability: true,
      listed: false,
      reliability: { bookings: 5, absences: 5, failing: ['absences'] },
    });
    expect(await inSearch(s)).toEqual([]);
    // Not hidden from the people who already know the teacher.
    await expect(s.bookLesson(START + 20 * HOUR_MS, 25)).resolves.toBeTruthy();

    // One absence falls out of the 90 days: back in search at the next daily run.
    await s.t.run(async (ctx) =>
      ctx.db.patch(lessons[0]!, {
        startsAt: NOW - 100 * 24 * HOUR_MS,
        endsAt: NOW - 100 * 24 * HOUR_MS + 25 * MINUTE_MS,
      }),
    );
    await s.t.mutation(internal.teacherStats.refreshAll, {});
    expect(await profileOf(s)).toMatchObject({ hiddenByReliability: false, listed: true });
    expect(await inSearch(s)).toEqual([s.ids.teacher]);
  });

  it('hides at a 20% cancellation rate but does not judge a teacher with fewer than 5 bookings', async () => {
    const s = await setup();
    const lessons = await bookMany(s, 4);
    await s.t.run(async (ctx) => ctx.db.patch(lessons[0]!, { status: 'cancelled_by_teacher' }));
    await s.t.mutation(internal.teacherStats.refreshAll, {});
    expect(await profileOf(s)).toMatchObject({ hiddenByReliability: false, listed: true });

    await s.bookLesson(START + 30 * HOUR_MS, 25);
    await s.t.mutation(internal.teacherStats.refreshAll, {});
    expect(await profileOf(s)).toMatchObject({
      hiddenByReliability: true,
      reliability: { bookings: 5, cancellations: 1, failing: ['cancellations'] },
    });
  });

  it('hides a teacher who moves confirmed lessons at short notice too often', async () => {
    const s = await setup();
    const lessons = await bookMany(s, 5);
    await s.t.run(async (ctx) => {
      await ctx.db.patch(lessons[0]!, { teacherShortReschedules: 1 });
      await ctx.db.patch(lessons[1]!, { teacherShortReschedules: 1 });
    });
    await s.t.mutation(internal.teacherStats.refreshAll, {});
    expect(await profileOf(s)).toMatchObject({
      hiddenByReliability: true,
      reliability: { shortReschedules: 2, failing: ['reschedules'] },
    });
  });

  it('keeps the public numbers: lessons taught, students, rating, attendance and uploads', async () => {
    const s = await setup();
    const lessonId = await s.heldLesson({ verified: true });
    await s.as.student.mutation(api.lessons.confirm, { lessonId, stars: 5 });
    await s.t.mutation(internal.teacherStats.refreshAll, {});
    expect((await profileOf(s)).stats).toMatchObject({
      lessonsTaught: 1,
      students: 1,
      ratingAvg: 5,
      ratingCount: 1,
      attendanceRate: 1,
      cancellationRate: 0,
    });
  });

  it('orders "recommended" by the ranking score, and keeps text match order for a search text', async () => {
    const s = await setup();
    const olga = { subject: 'user_olga', email: 'olga@example.com', name: 'Olga Teacher' };
    await s.t.withIdentity(olga).mutation(api.users.syncMe, syncArgs);
    await s.t.mutation(internal.devTools.makeTeacher, {
      clerkId: olga.subject,
      headline: 'Experienced Turkish teacher for adults',
      lesson25Cents: 1000,
      lesson50Cents: 2000,
      alwaysAvailable: true,
      instantBooking: true,
    });
    const olgaId = await s.t.run(
      async (ctx) =>
        (await ctx.db
          .query('users')
          .filter((q) => q.eq(q.field('clerkId'), olga.subject))
          .unique())!._id,
    );
    const stats = async (userId: Id<'users'>, patch: Record<string, number>) =>
      await s.t.run(async (ctx) => {
        const row = await ctx.db
          .query('teacherProfiles')
          .withIndex('by_user', (q) => q.eq('userId', userId))
          .unique();
        await ctx.db.patch(row!._id, {
          registeredAt: NOW - 200 * 24 * HOUR_MS,
          stats: { ...row!.stats, ...patch },
        });
      });
    await stats(olgaId, {
      ratingAvg: 4.9,
      ratingCount: 40,
      lessonsTaught: 40,
      onTimeUploadRate: 1,
    });
    await stats(s.ids.teacher, {
      ratingAvg: 5,
      ratingCount: 1,
      lessonsTaught: 1,
      onTimeUploadRate: 0.5,
    });
    expect(await inSearch(s)).toEqual([olgaId, s.ids.teacher]);
    await stats(olgaId, { ratingAvg: 3, ratingCount: 40 });
    expect(await inSearch(s)).toEqual([s.ids.teacher, olgaId]);
  });
});
