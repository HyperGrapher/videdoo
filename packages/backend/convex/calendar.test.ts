/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY_MS, HOUR_MS } from '@videdoo/shared';
import { api, internal } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);
const NOW = Date.parse('2026-06-01T08:00:00Z');
const START = NOW + 50 * HOUR_MS;
const syncArgs = { uiLanguage: 'en', timeZone: 'Europe/Istanbul', confirmed18: true } as const;
const people = {
  student: { subject: 'user_ela', email: 'delivered+ela@resend.dev', name: 'Ela Student' },
  teacher: { subject: 'user_tara', email: 'delivered+tara@resend.dev', name: 'Tara Teacher' },
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function setup() {
  const t = convexTest(schema, modules);
  const student = t.withIdentity(people.student);
  const teacher = t.withIdentity(people.teacher);
  await student.mutation(api.users.syncMe, syncArgs);
  await teacher.mutation(api.users.syncMe, syncArgs);
  await t.mutation(internal.devTools.makeTeacher, {
    clerkId: people.teacher.subject,
    headline: 'Friendly Turkish teacher for you',
    lesson25Cents: 1000,
    lesson50Cents: 2000,
    alwaysAvailable: true,
    instantBooking: false,
  });
  const teacherId = await t.run(async (ctx) => {
    const user = await ctx.db
      .query('users')
      .filter((q) => q.eq(q.field('clerkId'), people.teacher.subject))
      .unique();
    return user!._id;
  });
  await student.mutation(api.wallet.topUp, { credits: 100, idempotencyKey: 'key-ela-100-0001' });
  const book = async (startsAt = START) =>
    (
      await student.mutation(api.lessons.book, {
        teacherId,
        language: 'tr',
        kind: 'single',
        durationMin: 50,
        startsAt,
      })
    ).lessonId;
  const tokenOf = async (who: 'student' | 'teacher') =>
    await t.run(async (ctx) => {
      const user = await ctx.db
        .query('users')
        .filter((q) => q.eq(q.field('clerkId'), people[who].subject))
        .unique();
      return user!.calendarFeedToken;
    });
  const feed = async (token: string) => await t.fetch(`/calendar/${token}.ics`);
  return { t, student, teacher, teacherId, book, tokenOf, feed };
}

describe('the calendar feed', () => {
  it('shows a booked lesson to both people, as text/calendar', async () => {
    const s = await setup();
    const lessonId = await s.book();
    const studentFeed = await s.feed(await s.tokenOf('student'));
    expect(studentFeed.status).toBe(200);
    expect(studentFeed.headers.get('Content-Type')).toContain('text/calendar');
    const text = await studentFeed.text();
    expect(text).toContain(`UID:lesson-${lessonId}@videdoo`);
    expect(text).toContain('STATUS:TENTATIVE');
    expect(text).toContain('SUMMARY:videdoo: Turkish with Tara Teacher');
    expect(text).toContain('/app/lessons');
    const teacherText = await (await s.feed(await s.tokenOf('teacher'))).text();
    expect(teacherText).toContain('SUMMARY:videdoo: Turkish with Ela Student');
    expect(teacherText).toContain('/teach/lessons');
  });

  it('an accepted lesson is confirmed with a higher SEQUENCE, and a new time moves the event', async () => {
    const s = await setup();
    const lessonId = await s.book();
    await s.teacher.mutation(api.lessons.accept, { lessonId });
    let text = await (await s.feed(await s.tokenOf('student'))).text();
    expect(text).toContain('STATUS:CONFIRMED');
    expect(text).toContain('SEQUENCE:1');
    const newStart = START + 2 * HOUR_MS;
    await s.teacher.mutation(api.lessons.proposeTime, { lessonId, startsAt: newStart });
    await s.student.mutation(api.lessons.respondToProposal, { lessonId, accept: true });
    text = await (await s.feed(await s.tokenOf('student'))).text();
    expect(text).toContain('SEQUENCE:2');
    expect(text).toContain('DTSTART:20260603T120000Z');
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });

  it('a cancelled lesson is STATUS:CANCELLED for 7 days and then gone', async () => {
    const s = await setup();
    const lessonId = await s.book();
    await s.teacher.mutation(api.lessons.accept, { lessonId });
    await s.student.mutation(api.lessons.cancel, { lessonId });
    const token = await s.tokenOf('teacher');
    let text = await (await s.feed(token)).text();
    expect(text).toContain('STATUS:CANCELLED');
    expect(text).toContain('SEQUENCE:2');
    vi.setSystemTime(NOW + 8 * DAY_MS);
    text = await (await s.feed(token)).text();
    expect(text).not.toContain('BEGIN:VEVENT');
  });

  it('leaves out lessons beyond six months and shows the ones inside', async () => {
    const s = await setup();
    const lessonId = await s.book();
    const token = await s.tokenOf('student');
    const moveTo = async (startsAt: number) =>
      await s.t.run(
        async (ctx) => await ctx.db.patch(lessonId, { startsAt, endsAt: startsAt + 50 * 60_000 }),
      );
    await moveTo(NOW + 180 * DAY_MS);
    expect(await (await s.feed(token)).text()).toContain('BEGIN:VEVENT');
    await moveTo(NOW + 190 * DAY_MS);
    expect(await (await s.feed(token)).text()).not.toContain('BEGIN:VEVENT');
    await moveTo(NOW - 40 * DAY_MS);
    expect(await (await s.feed(token)).text()).not.toContain('BEGIN:VEVENT');
  });

  it('a reset link stops the old token at once, and an unknown token is a 404', async () => {
    const s = await setup();
    await s.book();
    const old = await s.tokenOf('student');
    expect((await s.feed(old)).status).toBe(200);
    vi.stubEnv('CONVEX_SITE_URL', 'https://x.convex.site');
    const { url } = await s.student.mutation(api.calendar.resetFeedToken, {});
    const fresh = await s.tokenOf('student');
    expect(fresh).not.toBe(old);
    expect(url).toBe(`https://x.convex.site/calendar/${fresh}.ics`);
    expect((await s.feed(old)).status).toBe(404);
    expect((await s.feed(fresh)).status).toBe(200);
    expect((await s.feed('not-a-real-token-at-all')).status).toBe(404);
    expect((await s.t.fetch('/calendar/short.ics')).status).toBe(404);
  });

  it('shows the signed-in person their own address only', async () => {
    vi.stubEnv('CONVEX_SITE_URL', 'https://x.convex.site');
    const s = await setup();
    const info = await s.student.query(api.calendar.feedInfo, {});
    expect(info.url).toBe(`https://x.convex.site/calendar/${await s.tokenOf('student')}.ics`);
  });

  it('does not serve a suspended account’s feed', async () => {
    const s = await setup();
    const token = await s.tokenOf('student');
    await s.t.run(async (ctx) => {
      const user = await ctx.db
        .query('users')
        .withIndex('by_calendarFeedToken', (q) => q.eq('calendarFeedToken', token))
        .unique();
      await ctx.db.patch(user!._id, { status: 'suspended' });
    });
    expect((await s.feed(token)).status).toBe(404);
  });
});
