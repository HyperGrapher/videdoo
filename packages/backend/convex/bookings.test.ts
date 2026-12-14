/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUR_MS, MINUTE_MS, accountKeys } from '@videdoo/shared';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { checkLedgerIntegrity, postTransaction } from './lib/ledger';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

const NOW = Date.parse('2026-06-01T08:00:00Z');
const START = NOW + 50 * HOUR_MS; // 2026-06-03 10:00 UTC
const syncArgs = { uiLanguage: 'en', timeZone: 'Europe/Istanbul', confirmed18: true } as const;
const people = {
  student: { subject: 'user_ela', email: 'ela@example.com', name: 'Ela Student' },
  other: { subject: 'user_omar', email: 'omar@example.com', name: 'Omar Student' },
  teacher: { subject: 'user_tara', email: 'tara@example.com', name: 'Tara Teacher' },
  teacher2: { subject: 'user_theo', email: 'theo@example.com', name: 'Theo Teacher' },
  admin: { subject: 'user_ada', email: 'ada@example.com', name: 'Ada Admin' },
};
type Who = keyof typeof people;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

async function setup(options: { instant?: boolean; trial?: boolean; extraTeacher?: boolean } = {}) {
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
  const makeTeacher = async (who: 'teacher' | 'teacher2') =>
    await t.mutation(internal.devTools.makeTeacher, {
      clerkId: people[who].subject,
      headline: 'Friendly Turkish teacher for you',
      lesson25Cents: 1000,
      lesson50Cents: 2000,
      alwaysAvailable: true,
      instantBooking: options.instant ?? false,
      trial25Cents: options.trial ? 500 : undefined,
    });
  await makeTeacher('teacher');
  if (options.extraTeacher) await makeTeacher('teacher2');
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
    other: await id('other'),
    teacher: await id('teacher'),
    teacher2: await id('teacher2'),
    admin: await id('admin'),
  };
  const topUp = async (who: Who, credits: 10 | 25 | 50 | 100, key = `key-${who}-${credits}-0001`) =>
    await as[who].mutation(api.wallet.topUp, { credits, idempotencyKey: key });
  await topUp('student', 100);
  await topUp('other', 25);
  const balance = async (who: Who) => (await as[who].query(api.wallet.summary, {})).balanceCents;
  const book = (
    over: Record<string, unknown> = {},
    who: Who = 'student',
    teacher: 'teacher' | 'teacher2' = 'teacher',
  ) =>
    as[who].mutation(api.lessons.book, {
      teacherId: ids[teacher],
      language: 'tr',
      kind: 'single',
      durationMin: 50,
      startsAt: START,
      ...over,
    } as never);
  const lesson = async (lessonId: Id<'lessons'>) =>
    await t.run(async (ctx) => (await ctx.db.get(lessonId))!);
  const integrity = async () => await t.run(async (ctx) => await checkLedgerIntegrity(ctx));
  const escrow = async (lessonId: Id<'lessons'>) =>
    await t.run(async (ctx) => {
      const account = await ctx.db
        .query('ledgerAccounts')
        .withIndex('by_key', (q) => q.eq('key', `escrow:${lessonId}`))
        .unique();
      return account?.balanceCents ?? 0;
    });
  const notices = async (who: Who) =>
    (await as[who].query(api.notifications.list, {})).map((n) => n.kind).sort();
  return { t, as, ids, book, balance, lesson, integrity, escrow, notices, topUp };
}

async function code(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
  return 'no error';
}

describe('lessons.book', () => {
  it('holds the price in escrow and asks the teacher', async () => {
    const s = await setup();
    const result = await s.book({ note: 'I want to talk about travel' });
    expect(result.status).toBe('requested');
    const lesson = await s.lesson(result.lessonId);
    expect(lesson.priceCents).toBe(2000);
    expect(lesson.commissionRateBp).toBe(2100);
    expect(lesson.requestExpiresAt).toBeCloseTo(NOW + 48 * HOUR_MS, -3);
    expect(lesson.endsAt).toBe(START + 50 * MINUTE_MS);
    expect(lesson.requestNote).toBe('I want to talk about travel');
    expect(await s.balance('student')).toBe(10_000 - 2000);
    expect(await s.escrow(result.lessonId)).toBe(2000);
    expect(await s.notices('teacher')).toEqual(['lesson_requested']);
    expect((await s.integrity()).unbalancedTransactions).toEqual([]);
  });

  it('shortens the request deadline to the lesson start', async () => {
    const s = await setup();
    const soon = NOW + 5 * HOUR_MS;
    const { lessonId } = await s.book({ startsAt: soon });
    expect((await s.lesson(lessonId)).requestExpiresAt).toBe(soon);
  });

  it('confirms at once for a teacher with instant booking', async () => {
    const s = await setup({ instant: true });
    const { lessonId, status } = await s.book();
    expect(status).toBe('confirmed');
    const lesson = await s.lesson(lessonId);
    expect(lesson.requestExpiresAt).toBeUndefined();
    expect(lesson.acceptedAt).toBeCloseTo(NOW, -3);
    expect(await s.notices('teacher')).toEqual(['lesson_booked']);
  });

  it('removes contact details from the note and snapshots the learning profile', async () => {
    const s = await setup();
    await s.as.student.mutation(api.users.setLearningProfile, {
      learning: [{ language: 'tr', level: 'B1', goals: 'Speak with family' }],
    });
    const result = await s.book({ note: 'mail me ela@example.com about grammar' });
    expect(result.noteFiltered).toBe(true);
    const lesson = await s.lesson(result.lessonId);
    expect(lesson.requestNote).not.toContain('@');
    expect(lesson.requestNote).toContain('grammar');
    expect(lesson.learningSnapshot).toEqual({
      language: 'tr',
      level: 'B1',
      goals: 'Speak with family',
    });
  });

  it('refuses a slot the teacher already gave away, and writes nothing', async () => {
    const s = await setup();
    await s.book();
    expect(await code(s.book({}, 'other'))).toBe('SLOT_TAKEN');
    // The buffer after the lesson (10 min) also blocks until 11:00.
    expect(await code(s.book({ startsAt: START + 30 * MINUTE_MS }, 'other'))).toBe('SLOT_TAKEN');
    // The 25-minute lesson right after the buffer is fine.
    expect(await code(s.book({ startsAt: START + 90 * MINUTE_MS, durationMin: 25 }, 'other'))).toBe(
      'no error',
    );
    expect(await s.balance('other')).toBe(2500 - 1000);
  });

  it('refuses two lessons at the same time for one student', async () => {
    const s = await setup({ extraTeacher: true });
    await s.book();
    expect(await code(s.book({}, 'student', 'teacher2'))).toBe('STUDENT_BUSY');
  });

  it('keeps the minimum notice, the booking horizon and the opening hours', async () => {
    const s = await setup();
    expect(await code(s.book({ startsAt: NOW + 60 * MINUTE_MS }))).toBe('SLOT_TAKEN');
    expect(await code(s.book({ startsAt: NOW + 70 * 24 * HOUR_MS }))).toBe('TOO_FAR_AHEAD');
    expect(await code(s.book({ startsAt: START + 15 * MINUTE_MS }))).toBe('SLOT_TAKEN');
    expect(await code(s.book({ startsAt: NOW - HOUR_MS }))).toBe('SLOT_TAKEN');
    await s.as.teacher.mutation(api.availability.save, {
      timeZone: 'UTC',
      minNoticeMinutes: 120,
      bufferMinutes: 10,
      instantBooking: false,
      rules: [{ weekday: 1, startMinute: 9 * 60, endMinute: 12 * 60 }], // Mondays only
    });
    expect(await code(s.book())).toBe('SLOT_TAKEN'); // START is a Wednesday
    expect(await code(s.book({ startsAt: Date.parse('2026-06-08T09:00:00Z') }))).toBe('no error');
  });

  it('checks language, duration and who is booking', async () => {
    const s = await setup();
    expect(await code(s.book({ language: 'de' }))).toBe('LANGUAGE_NOT_TAUGHT');
    expect(await code(s.book({ durationMin: 40 }))).toBe('INVALID_DURATION');
    expect(await code(s.book({}, 'teacher'))).toBe('OWN_LESSON');
    expect(await code(s.book({ kind: 'package' }))).toBe('PACKAGE_REQUIRED');
    const signedOut = convexTest(schema, modules);
    expect(
      await code(
        signedOut.mutation(api.lessons.book, {
          teacherId: s.ids.teacher,
          language: 'tr',
          kind: 'single',
          durationMin: 50,
          startsAt: START,
        }),
      ),
    ).toBe('UNAUTHENTICATED');
  });

  it('refuses when the wallet is too small and leaves nothing behind', async () => {
    const s = await setup();
    await s.t.run(async (ctx) => {
      const teacher = await ctx.db.query('teacherProfiles').first();
      await ctx.db.patch(teacher!._id, { prices: { lesson25: 20_000, lesson50: 20_000 } });
    });
    expect(await code(s.book())).toBe('INSUFFICIENT_FUNDS');
    expect(await s.t.run(async (ctx) => (await ctx.db.query('lessons').collect()).length)).toBe(0);
    expect(await s.balance('student')).toBe(10_000);
  });

  it('only books teachers who are not hidden', async () => {
    const s = await setup();
    await s.t.run(async (ctx) => {
      const profile = await ctx.db.query('teacherProfiles').first();
      await ctx.db.patch(profile!._id, { visible: false });
    });
    expect(await code(s.book())).toBe('TEACHER_UNAVAILABLE');
  });
});

describe('the wallet page', () => {
  it('shows held credits, waiting requests and history by tab', async () => {
    const s = await setup();
    expect(await s.as.student.query(api.wallet.overview, {})).toEqual({
      heldCents: 0,
      heldLessons: 0,
      requestsWaiting: 0,
      packagesCents: 0,
      activePackages: 0,
    });
    const { lessonId } = await s.book();
    expect(await s.as.student.query(api.wallet.overview, {})).toMatchObject({
      heldCents: 2000,
      heldLessons: 1,
      requestsWaiting: 1,
    });
    await s.as.teacher.mutation(api.lessons.decline, { lessonId });
    expect(await s.as.student.query(api.wallet.overview, {})).toMatchObject({
      heldCents: 0,
      requestsWaiting: 0,
    });

    const tab = async (filter?: 'lessons' | 'topups' | 'refunds') =>
      (
        await s.as.student.query(api.wallet.history, {
          paginationOpts: { numItems: 10, cursor: null },
          filter,
        })
      ).page.map((item) => [item.type, item.teacherName]);
    expect(await tab()).toEqual([
      ['escrow_refund', 'Tara Teacher'],
      ['escrow_hold', 'Tara Teacher'],
      ['topup', null],
    ]);
    expect(await tab('lessons')).toEqual([['escrow_hold', 'Tara Teacher']]);
    expect(await tab('topups')).toEqual([['topup', null]]);
    expect(await tab('refunds')).toEqual([['escrow_refund', 'Tara Teacher']]);
  });
});

describe('a person who both teaches and learns', () => {
  it('cannot be booked to teach during a lesson they take as a student', async () => {
    const s = await setup({ extraTeacher: true });
    await s.topUp('teacher2', 25);
    // Theo takes a lesson with the teacher at START ...
    await s.book({}, 'teacher2', 'teacher');
    // ... so a student cannot book Theo at the same time.
    expect(await code(s.book({}, 'student', 'teacher2'))).toBe('SLOT_TAKEN');
    // The next free time is fine.
    await s.book({ startsAt: START + 2 * HOUR_MS }, 'student', 'teacher2');
  });

  it('cannot take a lesson as a student while teaching one', async () => {
    const s = await setup({ extraTeacher: true });
    await s.topUp('teacher2', 25);
    await s.book({}, 'student', 'teacher2'); // Theo teaches at START
    expect(await code(s.book({}, 'teacher2', 'teacher'))).toBe('STUDENT_BUSY');
  });
});

describe('trial lessons', () => {
  it('needs a teacher who offers one', async () => {
    const s = await setup();
    expect(await code(s.book({ kind: 'trial', durationMin: 25 }))).toBe('NOT_OFFERED');
  });

  it('is cheap, free of commission, and once per teacher', async () => {
    const s = await setup({ trial: true });
    const { lessonId } = await s.book({ kind: 'trial', durationMin: 25 });
    const lesson = await s.lesson(lessonId);
    expect(lesson.priceCents).toBe(500);
    expect(lesson.commissionRateBp).toBe(0);
    expect(
      await code(s.book({ kind: 'trial', durationMin: 25, startsAt: START + 4 * HOUR_MS })),
    ).toBe('TRIAL_USED_WITH_TEACHER');
    // 50-minute trials are not offered by this teacher.
    expect(
      await code(s.book({ kind: 'trial', durationMin: 50, startsAt: START + 4 * HOUR_MS })),
    ).toBe('NOT_OFFERED');
  });

  it('lists the teachers whose trial is used, and gives it back when it is cancelled', async () => {
    const s = await setup({ trial: true });
    expect(await s.as.student.query(api.lessons.myTrialTeachers, {})).toEqual([]);
    const { lessonId } = await s.book({ kind: 'trial', durationMin: 25 });
    expect(await s.as.student.query(api.lessons.myTrialTeachers, {})).toEqual([s.ids.teacher]);
    await s.as.student.mutation(api.lessons.cancel, { lessonId });
    expect(await s.as.student.query(api.lessons.myTrialTeachers, {})).toEqual([]);
    expect(
      await code(s.book({ kind: 'trial', durationMin: 25, startsAt: START + 4 * HOUR_MS })),
    ).toBe('no error');
  });

  it('stops at three trials with different teachers', async () => {
    const s = await setup({ trial: true, extraTeacher: true });
    await s.book({ kind: 'trial', durationMin: 25 });
    await s.book(
      { kind: 'trial', durationMin: 25, startsAt: START + 3 * HOUR_MS },
      'student',
      'teacher2',
    );
    // Two more teachers to take the student past the limit.
    await s.t.run(async (ctx) => {
      const profile = await ctx.db.query('teacherProfiles').first();
      const base = { ...profile! } as Record<string, unknown>;
      delete base._id;
      delete base._creationTime;
      for (const n of [1, 2]) {
        const userId = await ctx.db.insert('users', {
          clerkId: `extra_${n}`,
          email: `x${n}@example.com`,
          displayName: `Extra ${n}`,
          roles: ['student', 'teacher'],
          uiLanguage: 'en',
          timeZone: 'UTC',
          displayCurrency: 'EUR',
          birthDateConfirmed18: true,
          learning: [],
          calendarFeedToken: `token${n}`.repeat(8),
          status: 'active',
          createdAt: NOW,
        });
        await ctx.db.insert('teacherProfiles', { ...base, userId } as never);
        for (let weekday = 0; weekday < 7; weekday++) {
          await ctx.db.insert('availabilityRules', {
            teacherId: userId,
            weekday,
            startMinute: 0,
            endMinute: 1440,
          });
        }
      }
    });
    const extra = await s.t.run(
      async (ctx) =>
        (await ctx.db
          .query('users')
          .filter((q) => q.eq(q.field('clerkId'), 'extra_1'))
          .unique())!._id,
    );
    const extra2 = await s.t.run(
      async (ctx) =>
        (await ctx.db
          .query('users')
          .filter((q) => q.eq(q.field('clerkId'), 'extra_2'))
          .unique())!._id,
    );
    const attempt = (teacherId: Id<'users'>, hours: number) =>
      s.as.student.mutation(api.lessons.book, {
        teacherId,
        language: 'tr',
        kind: 'trial',
        durationMin: 25,
        startsAt: START + hours * HOUR_MS,
      });
    expect(await code(attempt(extra, 6))).toBe('no error');
    expect(await code(attempt(extra2, 9))).toBe('TRIAL_LIMIT_REACHED');
  });
});

describe('answering a request', () => {
  it('lets the teacher accept, and tells the student', async () => {
    const s = await setup();
    const { lessonId } = await s.book();
    expect(await code(s.as.other.mutation(api.lessons.accept, { lessonId }))).toBe('FORBIDDEN');
    expect(await code(s.as.student.mutation(api.lessons.accept, { lessonId }))).toBe('FORBIDDEN');
    await s.as.teacher.mutation(api.lessons.accept, { lessonId });
    const lesson = await s.lesson(lessonId);
    expect(lesson.status).toBe('confirmed');
    expect(lesson.acceptedAt).toBeCloseTo(NOW, -3);
    expect(lesson.requestExpiresAt).toBeUndefined();
    expect(await s.notices('student')).toEqual(['lesson_accepted']);
    expect(await code(s.as.teacher.mutation(api.lessons.accept, { lessonId }))).toBe(
      'WRONG_STATUS',
    );
    expect(await s.escrow(lessonId)).toBe(2000);
  });

  it('does not let the teacher accept after the deadline', async () => {
    const s = await setup();
    const { lessonId } = await s.book();
    vi.setSystemTime(NOW + 49 * HOUR_MS);
    expect(await code(s.as.teacher.mutation(api.lessons.accept, { lessonId }))).toBe(
      'REQUEST_EXPIRED',
    );
  });

  it('refunds the student when the teacher declines', async () => {
    const s = await setup();
    const { lessonId } = await s.book();
    await s.as.teacher.mutation(api.lessons.decline, { lessonId, reason: '  Fully booked  ' });
    expect((await s.lesson(lessonId)).status).toBe('declined');
    expect((await s.lesson(lessonId)).cancelReason).toBe('Fully booked');
    expect(await s.balance('student')).toBe(10_000);
    expect(await s.escrow(lessonId)).toBe(0);
    expect(await s.notices('student')).toEqual(['lesson_declined']);
    expect((await s.integrity()).unbalancedTransactions).toEqual([]);
    // The slot is free again.
    expect(await code(s.book({}, 'other'))).toBe('no error');
  });

  it('expires an unanswered request and refunds it, once', async () => {
    const s = await setup();
    const { lessonId } = await s.book();
    expect(await s.t.mutation(internal.lessons.expireDueRequests, {})).toBe(0);
    vi.setSystemTime(NOW + 48 * HOUR_MS + 1);
    expect(await s.t.mutation(internal.lessons.expireDueRequests, {})).toBe(1);
    expect(await s.t.mutation(internal.lessons.expireDueRequests, {})).toBe(0);
    await s.t.mutation(internal.lessons.expireRequest, { lessonId });
    expect((await s.lesson(lessonId)).status).toBe('expired');
    expect(await s.balance('student')).toBe(10_000);
    expect(await s.notices('student')).toEqual(['lesson_expired']);
    expect(await s.notices('teacher')).toEqual(['lesson_expired', 'lesson_requested']);
    expect((await s.integrity()).unbalancedTransactions).toEqual([]);
  });

  it('ignores the expiry job for a request that was accepted', async () => {
    const s = await setup();
    const { lessonId } = await s.book();
    await s.as.teacher.mutation(api.lessons.accept, { lessonId });
    vi.setSystemTime(NOW + 49 * HOUR_MS);
    await s.t.mutation(internal.lessons.expireRequest, { lessonId });
    expect((await s.lesson(lessonId)).status).toBe('confirmed');
  });
});

describe('cancelling', () => {
  it('lets the student cancel a confirmed lesson more than 24 hours ahead', async () => {
    const s = await setup({ instant: true });
    const { lessonId } = await s.book();
    await s.as.student.mutation(api.lessons.cancel, { lessonId, reason: 'Sick' });
    const lesson = await s.lesson(lessonId);
    expect(lesson.status).toBe('cancelled_by_student');
    expect(lesson.cancelledBy).toBe('student');
    expect(lesson.cancelReason).toBe('Sick');
    expect(await s.balance('student')).toBe(10_000);
    expect(await s.notices('teacher')).toEqual(['lesson_booked', 'lesson_cancelled']);
    expect((await s.integrity()).unbalancedTransactions).toEqual([]);
  });

  it('refuses a student cancel within 24 hours but lets them withdraw a request', async () => {
    const s = await setup({ instant: true });
    const near = await s.book({ startsAt: NOW + 20 * HOUR_MS });
    expect(await code(s.as.student.mutation(api.lessons.cancel, { lessonId: near.lessonId }))).toBe(
      'TOO_LATE_TO_CANCEL',
    );
    expect(await s.balance('student')).toBe(8000);
    const s2 = await setup();
    const request = await s2.book({ startsAt: NOW + 20 * HOUR_MS });
    await s2.as.student.mutation(api.lessons.cancel, { lessonId: request.lessonId });
    expect(await s2.balance('student')).toBe(10_000);
  });

  it('lets the teacher cancel at any time with a full refund', async () => {
    const s = await setup({ instant: true });
    const { lessonId } = await s.book({ startsAt: NOW + 3 * HOUR_MS });
    await s.as.teacher.mutation(api.lessons.cancel, { lessonId });
    expect((await s.lesson(lessonId)).status).toBe('cancelled_by_teacher');
    expect(await s.balance('student')).toBe(10_000);
    expect(await s.notices('student')).toEqual(['lesson_cancelled']);
    expect(await code(s.as.teacher.mutation(api.lessons.cancel, { lessonId }))).toBe(
      'WRONG_STATUS',
    );
  });

  it('only lets the two people of a lesson cancel it', async () => {
    const s = await setup({ instant: true });
    const { lessonId } = await s.book();
    expect(await code(s.as.other.mutation(api.lessons.cancel, { lessonId }))).toBe('FORBIDDEN');
  });
});

describe('proposing another time', () => {
  const NEW_START = START + 24 * HOUR_MS;

  it('turns a request into a confirmed lesson when the student accepts the teacher’s time', async () => {
    const s = await setup();
    const { lessonId } = await s.book();
    expect(
      await code(s.as.student.mutation(api.lessons.proposeTime, { lessonId, startsAt: NEW_START })),
    ).toBe('FORBIDDEN');
    await s.as.teacher.mutation(api.lessons.proposeTime, { lessonId, startsAt: NEW_START });
    const waiting = await s.lesson(lessonId);
    expect(waiting.proposal?.startsAt).toBe(NEW_START);
    expect(waiting.requestExpiresAt).toBeCloseTo(NOW + 48 * HOUR_MS, -3);
    expect(await s.notices('student')).toEqual(['lesson_time_proposed']);
    expect(
      await code(s.as.teacher.mutation(api.lessons.respondToProposal, { lessonId, accept: true })),
    ).toBe('FORBIDDEN');
    await s.as.student.mutation(api.lessons.respondToProposal, { lessonId, accept: true });
    const lesson = await s.lesson(lessonId);
    expect(lesson.status).toBe('confirmed');
    expect(lesson.startsAt).toBe(NEW_START);
    expect(lesson.endsAt).toBe(NEW_START + 50 * MINUTE_MS);
    expect(lesson.proposal).toBeUndefined();
    expect(await s.notices('teacher')).toEqual(['lesson_requested', 'lesson_rescheduled']);
  });

  it('refunds the request when the student turns the other time down', async () => {
    const s = await setup();
    const { lessonId } = await s.book();
    await s.as.teacher.mutation(api.lessons.proposeTime, { lessonId, startsAt: NEW_START });
    await s.as.student.mutation(api.lessons.respondToProposal, { lessonId, accept: false });
    expect((await s.lesson(lessonId)).status).toBe('declined');
    expect(await s.balance('student')).toBe(10_000);
  });

  it('lets the request lapse when the student does not answer', async () => {
    const s = await setup();
    const { lessonId } = await s.book();
    await s.as.teacher.mutation(api.lessons.proposeTime, { lessonId, startsAt: NEW_START });
    vi.setSystemTime(NOW + 49 * HOUR_MS);
    expect(
      await code(s.as.student.mutation(api.lessons.respondToProposal, { lessonId, accept: true })),
    ).toBe('NO_PROPOSAL');
    await s.t.mutation(internal.lessons.expireDueRequests, {});
    expect((await s.lesson(lessonId)).status).toBe('expired');
  });

  it('moves a confirmed lesson when the other side accepts, and keeps the original when they decline', async () => {
    const s = await setup({ instant: true });
    const { lessonId } = await s.book();
    await s.as.student.mutation(api.lessons.proposeTime, { lessonId, startsAt: NEW_START });
    expect(
      await code(s.as.student.mutation(api.lessons.respondToProposal, { lessonId, accept: true })),
    ).toBe('FORBIDDEN');
    await s.as.teacher.mutation(api.lessons.respondToProposal, { lessonId, accept: false });
    let lesson = await s.lesson(lessonId);
    expect(lesson.startsAt).toBe(START);
    expect(lesson.status).toBe('confirmed');
    expect(lesson.proposal).toBeUndefined();
    expect(await s.notices('student')).toEqual(['lesson_proposal_declined']);

    await s.as.teacher.mutation(api.lessons.proposeTime, { lessonId, startsAt: NEW_START });
    await s.as.student.mutation(api.lessons.respondToProposal, { lessonId, accept: true });
    lesson = await s.lesson(lessonId);
    expect(lesson.startsAt).toBe(NEW_START);
    expect(await s.escrow(lessonId)).toBe(2000);
  });

  it('is not possible within 24 hours of the start', async () => {
    const s = await setup({ instant: true });
    const { lessonId } = await s.book({ startsAt: NOW + 23 * HOUR_MS });
    expect(
      await code(
        s.as.student.mutation(api.lessons.proposeTime, { lessonId, startsAt: NOW + 60 * HOUR_MS }),
      ),
    ).toBe('TOO_LATE_TO_RESCHEDULE');
  });

  it('needs a free slot and an unanswered proposal of the other side blocks a new one', async () => {
    const s = await setup({ instant: true });
    const first = await s.book();
    await s.book({ startsAt: NEW_START }, 'other');
    expect(
      await code(
        s.as.student.mutation(api.lessons.proposeTime, {
          lessonId: first.lessonId,
          startsAt: NEW_START,
        }),
      ),
    ).toBe('SLOT_TAKEN');
    await s.as.student.mutation(api.lessons.proposeTime, {
      lessonId: first.lessonId,
      startsAt: START + 6 * HOUR_MS,
    });
    expect(
      await code(
        s.as.teacher.mutation(api.lessons.proposeTime, {
          lessonId: first.lessonId,
          startsAt: START + 8 * HOUR_MS,
        }),
      ),
    ).toBe('PROPOSAL_PENDING');
    // The student can replace their own proposal.
    expect(
      await code(
        s.as.student.mutation(api.lessons.proposeTime, {
          lessonId: first.lessonId,
          startsAt: START + 7 * HOUR_MS,
        }),
      ),
    ).toBe('no error');
  });

  it('forgets an old proposal when its time is up', async () => {
    const s = await setup({ instant: true });
    const { lessonId } = await s.book();
    await s.as.student.mutation(api.lessons.proposeTime, { lessonId, startsAt: NEW_START });
    vi.setSystemTime(NOW + 49 * HOUR_MS);
    await s.t.mutation(internal.lessons.expireProposal, { lessonId });
    expect((await s.lesson(lessonId)).proposal).toBeUndefined();
  });
});

describe('reminders', () => {
  it('reaches both people only while the lesson is still on at that time', async () => {
    const s = await setup({ instant: true });
    const { lessonId } = await s.book();
    await s.t.mutation(internal.lessons.sendReminder, { lessonId, forStartsAt: START });
    expect(await s.notices('student')).toEqual(['lesson_reminder']);
    expect(await s.notices('teacher')).toEqual(['lesson_booked', 'lesson_reminder']);
    await s.t.mutation(internal.lessons.sendReminder, { lessonId, forStartsAt: START - HOUR_MS });
    expect(await s.notices('student')).toEqual(['lesson_reminder']);
    await s.as.student.mutation(api.lessons.cancel, { lessonId });
    await s.t.mutation(internal.lessons.sendReminder, { lessonId, forStartsAt: START });
    expect(await s.notices('student')).toEqual(['lesson_reminder']);
  });

  it('marks notifications as read', async () => {
    const s = await setup();
    await s.book();
    await s.as.teacher.mutation(api.notifications.markAllRead, {});
    const rows = await s.as.teacher.query(api.notifications.list, {});
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.readAt !== undefined)).toBe(true);
  });

  it('marks only one notification read, and only for its owner', async () => {
    const s = await setup();
    await s.book();
    await s.as.student.mutation(api.notifications.markAllRead, {});
    const before = await s.as.teacher.query(api.notifications.list, {});
    expect(before.length).toBeGreaterThan(0);
    // The student cannot touch the teacher's row.
    await s.as.student.mutation(api.notifications.markRead, { id: before[0]!._id });
    expect(
      (await s.as.teacher.query(api.notifications.list, {})).every((r) => r.readAt === undefined),
    ).toBe(true);
    await s.as.teacher.mutation(api.notifications.markRead, { id: before[0]!._id });
    const after = await s.as.teacher.query(api.notifications.list, {});
    expect(after.filter((row) => row.readAt !== undefined)).toHaveLength(1);
    expect(after.find((row) => row._id === before[0]!._id)?.readAt).toBeDefined();
  });
});

describe('packages', () => {
  it('prices a package with the teacher’s discount and holds it in a package account', async () => {
    const s = await setup();
    await s.topUp('student', 100, 'key-student-100-0002');
    const packageId = await s.as.student.mutation(api.packages.buy, {
      teacherId: s.ids.teacher,
      durationMin: 50,
      size: 10,
    });
    const pkg = await s.t.run(async (ctx) => (await ctx.db.get(packageId))!);
    expect(pkg.totalPriceCents).toBe(18_000); // 10 × 20.00 less 10%
    expect(pkg.unitPriceCents).toBe(1800);
    expect(pkg.commissionRateBp).toBe(1700);
    expect(pkg.expiresAt).toBeCloseTo(Date.parse('2026-12-01T08:00:00Z'), -3);
    expect(await s.balance('student')).toBe(20_000 - 18_000);
    expect((await s.integrity()).unbalancedTransactions).toEqual([]);
  });

  it('cannot be bought from a suspended teacher', async () => {
    const s = await setup();
    await s.topUp('student', 100, 'key-student-100-0002');
    await s.t.run(async (ctx) => ctx.db.patch(s.ids.teacher, { status: 'suspended' }));
    expect(
      await code(
        s.as.student.mutation(api.packages.buy, {
          teacherId: s.ids.teacher,
          durationMin: 50,
          size: 10,
        }),
      ),
    ).toBe('TEACHER_UNAVAILABLE');
  });

  it('refuses a package the wallet cannot pay, an unoffered size, and the wrong duration', async () => {
    const s = await setup();
    expect(
      await code(
        s.as.student.mutation(api.packages.buy, {
          teacherId: s.ids.teacher,
          durationMin: 50,
          size: 10,
        }),
      ),
    ).toBe('INSUFFICIENT_FUNDS');
    expect(
      await code(
        s.as.student.mutation(api.packages.buy, {
          teacherId: s.ids.teacher,
          durationMin: 50,
          size: 15,
        }),
      ),
    ).toBe('NOT_OFFERED');
    expect(
      await code(
        s.as.student.mutation(api.packages.buy, {
          teacherId: s.ids.teacher,
          durationMin: 50,
          size: 7,
        }),
      ),
    ).toBe('INVALID_SIZE');
  });

  async function withPackage() {
    const s = await setup({ instant: true });
    await s.topUp('student', 100, 'key-student-100-0002');
    await s.topUp('student', 50, 'key-student-50-0003');
    const packageId = await s.as.student.mutation(api.packages.buy, {
      teacherId: s.ids.teacher,
      durationMin: 50,
      size: 5,
    });
    return { s, packageId };
  }

  it('books lessons from the package and gives a cancelled one back', async () => {
    const { s, packageId } = await withPackage();
    const walletAfterBuy = await s.balance('student');
    expect(walletAfterBuy).toBe(25_000 - 9500); // 5 × 20.00 less 5%
    const book = (hours: number) =>
      s.book({ kind: 'package', packageId, startsAt: START + hours * HOUR_MS });
    const first = await book(0);
    const lesson = await s.lesson(first.lessonId);
    expect(lesson.priceCents).toBe(1900);
    expect(lesson.commissionRateBp).toBe(1900);
    expect(await s.balance('student')).toBe(walletAfterBuy); // paid from the package, not the wallet
    let pkg = await s.t.run(async (ctx) => (await ctx.db.get(packageId))!);
    expect(pkg.lessonsUsed).toBe(1);
    expect(pkg.remainingCents).toBe(7600);

    await s.as.student.mutation(api.lessons.cancel, { lessonId: first.lessonId });
    pkg = await s.t.run(async (ctx) => (await ctx.db.get(packageId))!);
    expect(pkg.lessonsUsed).toBe(0);
    expect(pkg.remainingCents).toBe(9500);
    expect(await s.balance('student')).toBe(walletAfterBuy); // back in the package, not the wallet
    expect((await s.integrity()).unbalancedTransactions).toEqual([]);
  });

  it('uses the whole package price over its lessons and then is used up', async () => {
    const { s, packageId } = await withPackage();
    const prices: number[] = [];
    for (let i = 0; i < 5; i++) {
      const { lessonId } = await s.book({
        kind: 'package',
        packageId,
        startsAt: START + i * 3 * HOUR_MS,
      });
      prices.push((await s.lesson(lessonId)).priceCents);
    }
    expect(prices.reduce((a, b) => a + b, 0)).toBe(9500);
    const pkg = await s.t.run(async (ctx) => (await ctx.db.get(packageId))!);
    expect(pkg.status).toBe('used');
    expect(pkg.remainingCents).toBe(0);
    expect(await code(s.book({ kind: 'package', packageId, startsAt: START + 20 * HOUR_MS }))).toBe(
      'PACKAGE_USED_UP',
    );
  });

  describe('a package that is about to end', () => {
    async function endingSoon() {
      const { s, packageId } = await withPackage();
      const endsAt = START + 2 * 24 * HOUR_MS;
      await s.t.run(async (ctx) => ctx.db.patch(packageId, { expiresAt: endsAt }));
      const { lessonId } = await s.book({ kind: 'package', packageId, startsAt: START });
      return { s, packageId, lessonId, endsAt };
    }

    it('does not let a package lesson be moved past the end of the package', async () => {
      const { s, lessonId, endsAt } = await endingSoon();
      const proposeAt = (startsAt: number) =>
        s.as.student.mutation(api.lessons.proposeTime, { lessonId, startsAt });
      expect(await code(proposeAt(endsAt + HOUR_MS))).toBe('PACKAGE_EXPIRED');
      await proposeAt(endsAt - 6 * HOUR_MS); // still covered
    });

    it('checks the end of the package again when the new time is accepted', async () => {
      const { s, packageId, lessonId, endsAt } = await endingSoon();
      await s.as.student.mutation(api.lessons.proposeTime, {
        lessonId,
        startsAt: endsAt - 6 * HOUR_MS,
      });
      await s.t.run(async (ctx) => ctx.db.patch(packageId, { expiresAt: START + HOUR_MS }));
      expect(
        await code(
          s.as.teacher.mutation(api.lessons.respondToProposal, { lessonId, accept: true }),
        ),
      ).toBe('PACKAGE_EXPIRED');
    });

    it('refunds to the wallet when the package already ended, never to the closed package', async () => {
      const { s, packageId, lessonId } = await endingSoon();
      const walletBefore = await s.balance('student');
      // What the hourly sweep does to a package that ended: remaining credits go to the wallet.
      await s.t.run(async (ctx) => {
        const pkg = (await ctx.db.get(packageId))!;
        await postTransaction(ctx, {
          type: 'package_expire',
          idempotencyKey: `package_expire:${packageId}`,
          packageId,
          entries: [
            { accountKey: accountKeys.package(packageId), amountCents: -pkg.remainingCents },
            {
              accountKey: accountKeys.studentWallet(pkg.studentId),
              amountCents: pkg.remainingCents,
            },
          ],
        });
        await ctx.db.patch(packageId, { status: 'expired', remainingCents: 0 });
      });
      await s.as.student.mutation(api.lessons.cancel, { lessonId });

      const lesson = await s.lesson(lessonId);
      expect(lesson.status).toBe('cancelled_by_student');
      const pkg = await s.t.run(async (ctx) => (await ctx.db.get(packageId))!);
      expect(pkg.status).toBe('expired');
      expect(pkg.remainingCents).toBe(0);
      // The package's credits (7 600 left after the booking) plus the lesson's 1 900 are all in the wallet.
      expect(await s.balance('student')).toBe(walletBefore + 9500);
      const packageAccount = await s.t.run(
        async (ctx) =>
          (
            await ctx.db
              .query('ledgerAccounts')
              .withIndex('by_key', (q) => q.eq('key', accountKeys.package(packageId)))
              .unique()
          )?.balanceCents,
      );
      expect(packageAccount ?? 0).toBe(0);
      expect((await s.integrity()).unbalancedTransactions).toEqual([]);
    });
  });

  it('is for one teacher, one duration and one student', async () => {
    const { s, packageId } = await withPackage();
    expect(await code(s.book({ kind: 'package', packageId, durationMin: 25 }))).toBe(
      'PACKAGE_DURATION',
    );
    expect(await code(s.book({ kind: 'package', packageId }, 'other'))).toBe('PACKAGE_NOT_FOUND');
  });

  it('cannot be used for a lesson after it ends, and can be extended once', async () => {
    const { s, packageId } = await withPackage();
    const late = Date.parse('2026-12-02T10:00:00Z');
    vi.setSystemTime(late - 30 * 24 * HOUR_MS);
    expect(await code(s.book({ kind: 'package', packageId, startsAt: late }))).toBe(
      'PACKAGE_EXPIRED',
    );
    await s.as.teacher.mutation(api.packages.extend, { packageId });
    expect(await code(s.as.student.mutation(api.packages.extend, { packageId }))).toBe(
      'ALREADY_EXTENDED',
    );
    expect(await code(s.as.other.mutation(api.packages.extend, { packageId }))).toBe('FORBIDDEN');
    expect(await code(s.book({ kind: 'package', packageId, startsAt: late }))).toBe('no error');
    const [mine] = await s.as.student.query(api.packages.listMine, {});
    expect(mine).not.toHaveProperty('commissionRateBp');
    expect(mine).not.toHaveProperty('campaignId');
    expect(mine!.expiry).toBeCloseTo(Date.parse('2027-03-01T08:00:00Z'), -3);
    expect(mine!.canExtend).toBe(false);
  });

  it('expires, returns what is left to the wallet and warns beforehand', async () => {
    const { s, packageId } = await withPackage();
    const wallet = await s.balance('student');
    const { lessonId } = await s.book({ kind: 'package', packageId });
    const end = Date.parse('2026-12-01T08:00:00Z');

    vi.setSystemTime(end - 29 * 24 * HOUR_MS);
    await s.t.mutation(internal.packages.sweep, {});
    expect(await s.notices('student')).toEqual(['package_expiring']);
    await s.t.mutation(internal.packages.sweep, {});
    expect(await s.notices('student')).toEqual(['package_expiring']); // not twice
    vi.setSystemTime(end - 6 * 24 * HOUR_MS);
    await s.t.mutation(internal.packages.sweep, {});
    expect(await s.notices('student')).toEqual(['package_expiring', 'package_expiring']);

    vi.setSystemTime(end + 1);
    expect(await s.t.mutation(internal.packages.sweep, {})).toBe(1);
    const pkg = await s.t.run(async (ctx) => (await ctx.db.get(packageId))!);
    expect(pkg.status).toBe('expired');
    expect(await s.balance('student')).toBe(wallet + 7600); // the four unused lessons
    expect(await s.escrow(lessonId)).toBe(1900); // the booked lesson keeps its escrow
    expect((await s.integrity()).unbalancedTransactions).toEqual([]);
    expect(await s.t.mutation(internal.packages.sweep, {})).toBe(0);
  });

  it('sweeps in pages and leaves packages that end far away alone', async () => {
    const { s, packageId } = await withPackage();
    const end = Date.parse('2026-12-01T08:00:00Z');
    vi.setSystemTime(end - 90 * 24 * HOUR_MS);
    // 90 days before the end nothing is in the 30-day window: the page is empty and nothing is sent.
    expect(await s.t.mutation(internal.packages.sweep, {})).toBe(0);
    expect(await s.notices('student')).toEqual([]);

    // Two more packages ending at the same time; a page size of 1 hands the rest to the next run.
    await s.t.run(async (ctx) => {
      const base = (await ctx.db.get(packageId))!;
      const { _id, _creationTime, ...copy } = base;
      void _id;
      void _creationTime;
      await ctx.db.insert('packages', { ...copy, remainingCents: 0, remindedDays: [] });
      await ctx.db.insert('packages', { ...copy, remainingCents: 0, remindedDays: [] });
    });
    vi.setSystemTime(end + 1);
    expect(await s.t.mutation(internal.packages.sweep, { pageSize: 1 })).toBe(1);
    await s.t.finishAllScheduledFunctions(vi.runAllTimers);
    const left = await s.t.run(async (ctx) =>
      (await ctx.db.query('packages').collect()).filter((p) => p.status === 'active'),
    );
    expect(left).toEqual([]);
  });
});

describe('commission campaigns', () => {
  const rates = { trial: 0, single: 1000, pack5: 900, pack10: 800, pack15: 700, pack20: 700 };
  const campaign = {
    name: 'New students',
    startsAt: NOW - HOUR_MS,
    endsAt: NOW + 30 * 24 * HOUR_MS,
    studentRegisteredWithinDays: 30,
    rates,
  };

  it('is for admins only and needs a limit and valid rates', async () => {
    const s = await setup();
    expect(await code(s.as.student.mutation(api.adminCampaigns.create, campaign))).toBe(
      'FORBIDDEN',
    );
    expect(
      await code(
        s.as.admin.mutation(api.adminCampaigns.create, {
          ...campaign,
          studentRegisteredWithinDays: undefined,
        }),
      ),
    ).toBe('NO_ELIGIBILITY');
    expect(
      await code(
        s.as.admin.mutation(api.adminCampaigns.create, { ...campaign, endsAt: campaign.startsAt }),
      ),
    ).toBe('INVALID_RANGE');
    expect(
      await code(
        s.as.admin.mutation(api.adminCampaigns.create, {
          ...campaign,
          rates: { ...rates, single: 12_000 },
        }),
      ),
    ).toBe('INVALID_RATES');
    expect(
      await code(s.as.admin.mutation(api.adminCampaigns.create, { ...campaign, name: ' ' })),
    ).toBe('INVALID_NAME');
  });

  it('lowers the commission snapshotted on a new student’s lesson, and not on an old one', async () => {
    const s = await setup();
    const campaignId = await s.as.admin.mutation(api.adminCampaigns.create, campaign);
    const { lessonId } = await s.book();
    const lesson = await s.lesson(lessonId);
    expect(lesson.commissionRateBp).toBe(1000);
    expect(lesson.campaignId).toBe(campaignId);

    // Changing the campaign later leaves the booked lesson alone.
    await s.as.admin.mutation(api.adminCampaigns.setActive, { campaignId, active: false });
    expect((await s.lesson(lessonId)).commissionRateBp).toBe(1000);
    const next = await s.book({ startsAt: START + 4 * HOUR_MS });
    expect((await s.lesson(next.lessonId)).commissionRateBp).toBe(2100);

    // A student registered long ago does not qualify.
    await s.as.admin.mutation(api.adminCampaigns.setActive, { campaignId, active: true });
    await s.t.run(async (ctx) => ctx.db.patch(s.ids.other, { createdAt: NOW - 90 * 24 * HOUR_MS }));
    const old = await s.book({ startsAt: START + 8 * HOUR_MS }, 'other');
    expect((await s.lesson(old.lessonId)).commissionRateBp).toBe(2100);
    expect((await s.as.admin.query(api.adminCampaigns.list, {})).length).toBe(1);
  });

  it('applies to packages too', async () => {
    const s = await setup();
    await s.as.admin.mutation(api.adminCampaigns.create, campaign);
    const packageId = await s.as.student.mutation(api.packages.buy, {
      teacherId: s.ids.teacher,
      durationMin: 25,
      size: 5,
    });
    const pkg = await s.t.run(async (ctx) => (await ctx.db.get(packageId))!);
    expect(pkg.commissionRateBp).toBe(900);
  });
});

describe('availability', () => {
  it('saves a schedule with checks', async () => {
    const s = await setup();
    const valid = {
      timeZone: 'Europe/Istanbul',
      minNoticeMinutes: 60,
      bufferMinutes: 15,
      instantBooking: true,
      rules: [{ weekday: 2, startMinute: 600, endMinute: 900 }],
    };
    await s.as.teacher.mutation(api.availability.save, valid);
    const mine = await s.as.teacher.query(api.availability.getMine, {});
    expect(mine).toMatchObject({
      minNoticeMinutes: 60,
      bufferMinutes: 15,
      instantBooking: true,
      rules: valid.rules,
    });
    expect(
      await code(s.as.teacher.mutation(api.availability.save, { ...valid, timeZone: 'Mars/Base' })),
    ).toBe('INVALID_TIME_ZONE');
    expect(
      await code(s.as.teacher.mutation(api.availability.save, { ...valid, minNoticeMinutes: 5 })),
    ).toBe('INVALID_NOTICE');
    expect(
      await code(
        s.as.teacher.mutation(api.availability.save, { ...valid, minNoticeMinutes: 2000 }),
      ),
    ).toBe('INVALID_NOTICE');
    expect(
      await code(s.as.teacher.mutation(api.availability.save, { ...valid, bufferMinutes: 500 })),
    ).toBe('INVALID_BUFFER');
    expect(
      await code(
        s.as.teacher.mutation(api.availability.save, {
          ...valid,
          rules: [
            { weekday: 2, startMinute: 600, endMinute: 900 },
            { weekday: 2, startMinute: 800, endMinute: 1000 },
          ],
        }),
      ),
    ).toBe('INVALID_RULES');
    expect(await code(s.as.student.mutation(api.availability.save, valid))).toBe('FORBIDDEN');
  });

  it('nextSlots answers for several teachers in one read, capped and in order', async () => {
    const s = await setup();
    await s.as.teacher.mutation(api.availability.save, {
      timeZone: 'UTC',
      minNoticeMinutes: 60,
      bufferMinutes: 0,
      instantBooking: false,
      rules: [{ weekday: 3, startMinute: 9 * 60, endMinute: 12 * 60 }],
    });
    const day = Date.parse('2026-06-03T00:00:00Z');
    const args = { fromMs: day, toMs: day + 24 * HOUR_MS };
    const batch = await s.t.query(api.availability.nextSlots, {
      requests: [{ teacherId: s.ids.teacher, durationMin: 50 }],
      limit: 2,
      ...args,
    });
    const alone = await s.t.query(api.availability.freeSlots, {
      teacherId: s.ids.teacher,
      durationMin: 50,
      ...args,
    });
    expect(batch.slots[`${s.ids.teacher}:50`]).toEqual(alone.slots.slice(0, 2));
    // The limit is clamped, and a teacher that cannot be booked just has none.
    const wide = await s.t.query(api.availability.nextSlots, {
      requests: [{ teacherId: s.ids.student, durationMin: 50 }],
      limit: 99,
      ...args,
    });
    expect(wide.slots[`${s.ids.student}:50`] ?? []).toEqual([]);
    const tooMany = Array.from({ length: 31 }, () => ({
      teacherId: s.ids.teacher,
      durationMin: 50,
    }));
    expect(
      await code(s.t.query(api.availability.nextSlots, { requests: tooMany, limit: 3, ...args })),
    ).toBe('TOO_MANY');
  });

  it('lists free slots publicly, and blocks what exceptions and lessons take', async () => {
    const s = await setup();
    await s.as.teacher.mutation(api.availability.save, {
      timeZone: 'UTC',
      minNoticeMinutes: 60,
      bufferMinutes: 0,
      instantBooking: false,
      rules: [{ weekday: 3, startMinute: 9 * 60, endMinute: 12 * 60 }], // Wednesdays
    });
    const day = Date.parse('2026-06-03T00:00:00Z');
    const query = () =>
      new Promise<number[]>((resolve) =>
        convexTest(schema, modules)
          .query(api.availability.freeSlots, {
            teacherId: s.ids.teacher,
            durationMin: 50,
            fromMs: day,
            toMs: day + 24 * HOUR_MS,
          })
          .then(() => resolve([])),
      );
    void query;
    const publicRead = await s.t.query(api.availability.freeSlots, {
      teacherId: s.ids.teacher,
      durationMin: 50,
      fromMs: day,
      toMs: day + 24 * HOUR_MS,
    });
    expect(publicRead.timeZone).toBe('UTC');
    expect(publicRead.slots.map((ms) => new Date(ms).toISOString().slice(11, 16))).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '10:30',
      '11:00',
    ]);

    await s.as.teacher.mutation(api.availability.addException, {
      kind: 'unavailable',
      startsAt: Date.parse('2026-06-03T10:00:00Z'),
      endsAt: Date.parse('2026-06-03T11:00:00Z'),
    });
    await s.book({ startsAt: Date.parse('2026-06-03T09:00:00Z') });
    const after = await s.t.query(api.availability.freeSlots, {
      teacherId: s.ids.teacher,
      durationMin: 50,
      fromMs: day,
      toMs: day + 24 * HOUR_MS,
    });
    expect(after.slots.map((ms) => new Date(ms).toISOString().slice(11, 16))).toEqual(['11:00']);

    const mine = await s.as.teacher.query(api.availability.getMine, {});
    expect(mine.exceptions).toHaveLength(1);
    await s.as.teacher.mutation(api.availability.removeException, {
      exceptionId: mine.exceptions[0]!._id,
    });
    expect(
      await code(
        s.as.student.mutation(api.availability.removeException, {
          exceptionId: mine.exceptions[0]!._id,
        }),
      ),
    ).toBe('FORBIDDEN');
    expect(
      await code(
        s.as.teacher.mutation(api.availability.addException, {
          kind: 'extra',
          startsAt: 5,
          endsAt: 5,
        }),
      ),
    ).toBe('INVALID_RANGE');
  });

  it('shows nothing for a hidden teacher or an unknown id', async () => {
    const s = await setup();
    expect(
      await s.t.query(api.availability.freeSlots, {
        teacherId: s.ids.student,
        durationMin: 50,
        fromMs: NOW,
        toMs: NOW + 24 * HOUR_MS,
      }),
    ).toEqual({ timeZone: null, slots: [] });
  });
});

describe('lists', () => {
  it('shows each person their lessons and the student’s teachers', async () => {
    const s = await setup({ instant: true });
    const { lessonId } = await s.book({ note: 'Hello' });
    const mine = await s.as.student.query(api.lessons.listMine, {});
    expect(mine.map((l) => [l._id, l.teacherName, l.status])).toEqual([
      [lessonId, 'Tara Teacher', 'confirmed'],
    ]);
    const teaching = await s.as.teacher.query(api.lessons.listTeaching, {});
    expect(teaching[0]).toMatchObject({ studentName: 'Ela Student', requestNote: 'Hello' });
    expect(await code(s.as.student.query(api.lessons.listTeaching, {}))).toBe('FORBIDDEN');
    // The platform's cut is not sent to the browser.
    for (const row of [mine[0]!, teaching[0]!]) {
      expect(row).not.toHaveProperty('commissionRateBp');
      expect(row).not.toHaveProperty('campaignId');
    }
    expect(await s.as.other.query(api.lessons.listMine, {})).toEqual([]);

    const teachers = await s.as.student.query(api.lessons.myTeachers, {});
    expect(teachers).toHaveLength(1);
    expect(teachers[0]).toMatchObject({
      displayName: 'Tara Teacher',
      lessonCount: 1,
      firstLessonAt: START,
      nextLessonAt: START,
      lastLessonAt: null,
      package: null,
    });
    // Type, languages and the single price for the card (no commission or private fields).
    expect(teachers[0]!.type).toMatch(/^(professional|community)$/);
    expect(teachers[0]!.languages.length).toBeGreaterThan(0);
    expect(teachers[0]!.lessonPrice).toMatchObject({ minutes: expect.any(Number) });
    await s.as.student.mutation(api.lessons.cancel, { lessonId });
    expect(await s.as.student.query(api.lessons.myTeachers, {})).toEqual([]);
  });
});
