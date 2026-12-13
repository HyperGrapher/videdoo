/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUR_MS, MINUTE_MS } from '@videdoo/shared';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

const NOW = Date.parse('2026-06-01T08:00:00Z');
const START = NOW + 50 * HOUR_MS;
const END = START + 50 * MINUTE_MS;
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
  const lessonId = (await t.mutation(internal.devTools.createTestLesson, {
    teacherClerkId: people.teacher.subject,
    studentClerkId: people.student.subject,
    startsInMin: 50 * 60,
    durationMin: 50,
  })) as Id<'lessons'>;
  await t.run(async (ctx) => await ctx.db.patch(lessonId, { startsAt: START, endsAt: END }));
  const rows = async () =>
    await t.run(
      async (ctx) =>
        await ctx.db
          .query('recordings')
          .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
          .collect(),
    );
  return { t, as, lessonId, rows };
}

async function code(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
  return 'no error';
}

describe('recordings.markStarted', () => {
  it('records the first frame time once, with the upload deadline 24 hours after the lesson', async () => {
    const s = await setup();
    vi.setSystemTime(START + MINUTE_MS);
    const first = START + MINUTE_MS - 800;
    await s.as.teacher.mutation(api.recordings.markStarted, {
      lessonId: s.lessonId,
      startedAt: first,
    });
    const [row] = await s.rows();
    expect(row).toMatchObject({
      status: 'pending',
      startedAt: first,
      dueAt: END + 24 * HOUR_MS,
      late: false,
    });

    // A studio opened again keeps recording into the same file: the start does not move.
    const again = await s.as.teacher.mutation(api.recordings.markStarted, {
      lessonId: s.lessonId,
      startedAt: first + 600_000,
    });
    expect(again.startedAt).toBe(first);
    expect(await s.rows()).toHaveLength(1);
  });

  it('is for the lesson’s teacher while the room is open', async () => {
    const s = await setup();
    vi.setSystemTime(START);
    expect(
      await code(
        s.as.student.mutation(api.recordings.markStarted, {
          lessonId: s.lessonId,
          startedAt: START,
        }),
      ),
    ).toBe('FORBIDDEN');
    vi.setSystemTime(START - 11 * MINUTE_MS);
    expect(
      await code(
        s.as.teacher.mutation(api.recordings.markStarted, {
          lessonId: s.lessonId,
          startedAt: START,
        }),
      ),
    ).toBe('ROOM_NOT_OPEN');
    vi.setSystemTime(END + 6 * MINUTE_MS);
    expect(
      await code(
        s.as.teacher.mutation(api.recordings.markStarted, {
          lessonId: s.lessonId,
          startedAt: START,
        }),
      ),
    ).toBe('ROOM_NOT_OPEN');
    expect(await s.rows()).toHaveLength(0);
  });

  it('does not trust a studio clock that is far off', async () => {
    const s = await setup();
    vi.setSystemTime(START);
    const result = await s.as.teacher.mutation(api.recordings.markStarted, {
      lessonId: s.lessonId,
      startedAt: START - 3 * HOUR_MS,
    });
    expect(result.startedAt).toBe(START);
  });
});
