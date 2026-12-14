/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY_MS, HOUR_MS, MINUTE_MS } from '@videdoo/shared';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { attendanceSummary } from './teacher';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

const NOW = Date.parse('2026-06-01T08:00:00Z');
const syncArgs = { uiLanguage: 'en', timeZone: 'Europe/Istanbul', confirmed18: true } as const;
const people = {
  student: { subject: 'user_ela', email: 'ela@example.com', name: 'Ela Student' },
  teacher: { subject: 'user_tara', email: 'tara@example.com', name: 'Tara Teacher' },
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
  await t.mutation(internal.devTools.makeTeacher, {
    clerkId: people.teacher.subject,
    headline: 'Friendly Turkish teacher for you',
    lesson25Cents: 1000,
    lesson50Cents: 2000,
    alwaysAvailable: true,
    instantBooking: true,
  });
  const lesson = async (startsInMin: number) =>
    (await t.mutation(internal.devTools.createTestLesson, {
      teacherClerkId: people.teacher.subject,
      studentClerkId: people.student.subject,
      startsInMin,
      durationMin: 50,
    })) as Id<'lessons'>;
  return { t, as, lesson };
}

describe('attendanceSummary', () => {
  const lesson = { status: 'completed' as const, startsAt: NOW, endedAt: NOW + HOUR_MS };
  const side = (joinedAt?: number) => ({ joinedAt, connectedMs: 0 });
  const state = (teacher?: number, student?: number) => ({
    teacher: side(teacher),
    student: side(student),
    bothConnectedMs: 0,
  });

  it('says both joined, or that the student was late', () => {
    expect(attendanceSummary(lesson, state(NOW, NOW + MINUTE_MS))).toBe('both');
    expect(attendanceSummary(lesson, state(NOW, NOW + 6 * MINUTE_MS))).toBe('student_late');
  });

  it('names the side that never came once the lesson has ended', () => {
    expect(attendanceSummary(lesson, state(NOW, undefined))).toBe('student_absent');
    expect(attendanceSummary(lesson, state(undefined, NOW))).toBe('teacher_absent');
    const live = { ...lesson, status: 'live' as const, endedAt: undefined };
    expect(attendanceSummary(live, state(NOW, undefined))).toBeNull();
  });

  it('follows no-show statuses and says nothing without attendance', () => {
    expect(attendanceSummary({ ...lesson, status: 'no_show_student' }, undefined)).toBe(
      'student_absent',
    );
    expect(attendanceSummary({ ...lesson, status: 'no_show_teacher' }, undefined)).toBe(
      'teacher_absent',
    );
    expect(attendanceSummary(lesson, undefined)).toBeNull();
  });
});

describe('teacher.lessonDetails', () => {
  it('adds the student and earnings to each lesson, and lessonFacts the attendance', async () => {
    const { t, as, lesson } = await setup();
    const first = await lesson(-3 * 24 * 60);
    const second = await lesson(2 * 24 * 60);
    await t.run(async (ctx) => {
      await ctx.db.patch(first, { status: 'completed', commissionRateBp: 2000, priceCents: 2000 });
      const row = await ctx.db.get(first);
      await ctx.db.insert('lessonAttendance', {
        lessonId: first,
        state: {
          teacher: { joinedAt: row!.startsAt, connectedMs: 0 },
          student: { joinedAt: row!.startsAt + 10 * MINUTE_MS, connectedMs: 0 },
          bothConnectedMs: 0,
        },
      });
    });
    const details = await as.teacher.query(api.teacher.lessonDetails, {});
    const a = details.lessons[first]!;
    expect(a.studentTimeZone).toBe('Europe/Istanbul');
    expect(a.lessonsBefore).toBe(0);
    expect(a.commissionRateBp).toBe(2000);
    expect(a.earnCents).toBe(1600);
    const b = details.lessons[second]!;
    expect(b.lessonsBefore).toBe(1);
    // Attendance and the recording are not part of this list-wide query any more.
    expect(a).not.toHaveProperty('attendance');
    expect(a).not.toHaveProperty('recording');
    const facts = await as.teacher.query(api.teacher.lessonFacts, { lessonId: first });
    expect(facts?.attendance).toBe('student_late');
    expect(facts?.recording).toBeNull();
    const upcoming = await as.teacher.query(api.teacher.lessonFacts, { lessonId: second });
    expect(upcoming?.attendance).toBeNull();
  });

  it('lessonFacts answers only for the teacher’s own lessons', async () => {
    const { as, lesson } = await setup();
    const id = await lesson(-60);
    await expect(as.student.query(api.teacher.lessonFacts, { lessonId: id })).rejects.toThrow();
  });

  it('is for teachers only', async () => {
    const { as } = await setup();
    await expect(as.student.query(api.teacher.lessonDetails, {})).rejects.toThrow();
  });
});

describe('teacher.dashboard', () => {
  it('reports the setup steps and the 90-day on-time rate', async () => {
    const { t, as, lesson } = await setup();
    const before = await as.teacher.query(api.teacher.dashboard, {});
    expect(before.setup).toEqual({ prices: true, hours: true, desktopApp: false, slides: false });
    expect(before.instantBooking).toBe(true);
    expect(before.onTime.rate).toBeNull();

    const ids = [await lesson(-60), await lesson(-120), await lesson(-180)];
    const teacherId = await t.run(
      async (ctx) =>
        (await ctx.db
          .query('users')
          .withIndex('by_clerkId', (q) => q.eq('clerkId', people.teacher.subject))
          .unique())!._id,
    );
    await t.run(async (ctx) => {
      const studentId = (await ctx.db.get(ids[0]!))!.studentId;
      const base = { teacherId, studentId, late: false };
      await ctx.db.insert('recordings', {
        ...base,
        lessonId: ids[0]!,
        status: 'ready',
        dueAt: NOW - DAY_MS,
      } as never);
      await ctx.db.insert('recordings', {
        ...base,
        lessonId: ids[1]!,
        status: 'missed',
        dueAt: NOW - DAY_MS,
      } as never);
      // Outside the 90-day window: not counted.
      await ctx.db.insert('recordings', {
        ...base,
        lessonId: ids[2]!,
        status: 'missed',
        dueAt: NOW - 100 * DAY_MS,
      } as never);
    });
    const after = await as.teacher.query(api.teacher.dashboard, {});
    expect(after.onTime).toEqual({ onTime: 1, settled: 2, rate: 0.5 });
  });
});
