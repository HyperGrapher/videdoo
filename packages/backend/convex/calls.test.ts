/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUR_MS, MINUTE_MS } from '@videdoo/shared';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { EVENTS_PER_MINUTE } from './attendance';
import { SIGNALS_PER_MINUTE } from './signals';
import {
  FALLBACK_ICE_SERVERS,
  TURN_EARLY_MS,
  TURN_MAX_REQUESTS,
  parseIceServers,
  turnTtlSeconds,
} from './turn';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

const NOW = Date.parse('2026-06-01T08:00:00Z');
const START = NOW + 50 * HOUR_MS;
const END = START + 50 * MINUTE_MS;
const syncArgs = { uiLanguage: 'en', timeZone: 'Europe/Istanbul', confirmed18: true } as const;
const people = {
  student: { subject: 'user_ela', email: 'ela@example.com', name: 'Ela Student' },
  other: { subject: 'user_omar', email: 'omar@example.com', name: 'Omar Student' },
  teacher: { subject: 'user_tara', email: 'tara@example.com', name: 'Tara Teacher' },
};
type Who = keyof typeof people;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function at(time: number) {
  vi.setSystemTime(time);
}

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
  const lesson = async () => await t.run(async (ctx) => (await ctx.db.get(lessonId))!);
  // The tests below want START and END to be exactly the constants above.
  await t.run(async (ctx) => await ctx.db.patch(lessonId, { startsAt: START, endsAt: END }));
  const attendance = async () =>
    await t.run(async (ctx) => {
      const row = await ctx.db
        .query('lessonAttendance')
        .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
        .unique();
      return row?.state;
    });
  return { t, as, lessonId, lesson, attendance };
}

async function code(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
  return 'no error';
}

describe('lessons.startNowForTesting', () => {
  it('is refused unless TEST_UI is on', async () => {
    const s = await setup();
    vi.stubEnv('DEV_TOOLS', '');
    expect(
      await code(s.as.student.mutation(api.lessons.startNowForTesting, { lessonId: s.lessonId })),
    ).toBe('FORBIDDEN');
  });

  it('moves a lesson to now so the room opens, for either person but nobody else', async () => {
    vi.stubEnv('TEST_UI', 'true');
    const s = await setup();
    expect(
      await code(s.as.other.mutation(api.lessons.startNowForTesting, { lessonId: s.lessonId })),
    ).toBe('FORBIDDEN');
    at(NOW);
    await s.as.teacher.mutation(api.lessons.startNowForTesting, { lessonId: s.lessonId });
    const moved = await s.lesson();
    expect(moved.status).toBe('confirmed');
    // The fake clock keeps ticking, so allow a few milliseconds.
    expect(moved.startsAt - (NOW + MINUTE_MS)).toBeLessThan(1000);
    expect(moved.endsAt - moved.startsAt).toBe(50 * MINUTE_MS);
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    expect((await s.lesson()).status).toBe('live');
  });
});

describe('lessons.joinRoom', () => {
  it('opens 10 minutes before the start and moves the lesson to live', async () => {
    const s = await setup();
    at(START - 11 * MINUTE_MS);
    expect(await code(s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId }))).toBe(
      'ROOM_NOT_OPEN',
    );
    at(START - 10 * MINUTE_MS);
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    const lesson = await s.lesson();
    expect(lesson.status).toBe('live');
    expect((await s.attendance())?.student.joinedAt).toBeCloseTo(START - 10 * MINUTE_MS, -1);
    expect((await s.attendance())?.teacher.joinedAt).toBeUndefined();
    // The second person in does not change the status again.
    await s.as.teacher.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    expect((await s.attendance())?.teacher.joinedAt).toBeCloseTo(START - 10 * MINUTE_MS, -1);
  });

  it('is for the two people of the lesson only', async () => {
    const s = await setup();
    at(START);
    expect(await code(s.as.other.mutation(api.lessons.joinRoom, { lessonId: s.lessonId }))).toBe(
      'FORBIDDEN',
    );
  });

  it('is closed once the end plus the grace has passed', async () => {
    const s = await setup();
    at(END + 5 * MINUTE_MS);
    expect(await code(s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId }))).toBe(
      'ROOM_CLOSED',
    );
  });

  it('logs a join event', async () => {
    const s = await setup();
    at(START);
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    const events = await s.t.run(async (ctx) => await ctx.db.query('attendanceEvents').collect());
    expect(events.map((event) => event.type)).toEqual(['join']);
  });
});

describe('signals', () => {
  it('delivers a signal to the other person only', async () => {
    const s = await setup();
    at(START - 5 * MINUTE_MS);
    await s.as.teacher.mutation(api.signals.send, {
      lessonId: s.lessonId,
      type: 'offer',
      payload: '{"s":"t1"}',
    });
    expect(await s.as.student.query(api.signals.forMe, { lessonId: s.lessonId })).toHaveLength(1);
    expect(await s.as.teacher.query(api.signals.forMe, { lessonId: s.lessonId })).toHaveLength(0);
    const [signal] = await s.as.student.query(api.signals.forMe, { lessonId: s.lessonId });
    expect(signal).toMatchObject({ type: 'offer', payload: '{"s":"t1"}', peer: 'main' });
  });

  it('answers only the signals from `after` on', async () => {
    const s = await setup();
    at(START);
    for (const [i, type] of (['offer', 'candidate', 'candidate'] as const).entries()) {
      at(START + i * 1000);
      await s.as.teacher.mutation(api.signals.send, {
        lessonId: s.lessonId,
        type,
        payload: `p${i}`,
      });
    }
    const all = await s.as.student.query(api.signals.forMe, { lessonId: s.lessonId });
    expect(all).toHaveLength(3);
    const later = await s.as.student.query(api.signals.forMe, {
      lessonId: s.lessonId,
      after: all[1]!.createdAt,
    });
    // From that time on, the same one included (the client drops what it has handled).
    expect(later.map((signal) => signal.payload)).toEqual(['p1', 'p2']);
    expect(
      await s.as.student.query(api.signals.forMe, { lessonId: s.lessonId, after: START + 5000 }),
    ).toEqual([]);
  });

  it('keeps signals in order', async () => {
    const s = await setup();
    at(START - 5 * MINUTE_MS);
    for (const type of ['offer', 'candidate', 'candidate'] as const) {
      at(Date.now() + 10);
      await s.as.teacher.mutation(api.signals.send, { lessonId: s.lessonId, type, payload: type });
    }
    const list = await s.as.student.query(api.signals.forMe, { lessonId: s.lessonId });
    expect(list.map((signal) => signal.type)).toEqual(['offer', 'candidate', 'candidate']);
  });

  it('is closed to outsiders, before the room opens and after the window', async () => {
    const s = await setup();
    at(START - 11 * MINUTE_MS);
    expect(
      await code(
        s.as.teacher.mutation(api.signals.send, {
          lessonId: s.lessonId,
          type: 'offer',
          payload: 'x',
        }),
      ),
    ).toBe('ROOM_NOT_OPEN');
    at(START);
    expect(
      await code(
        s.as.other.mutation(api.signals.send, {
          lessonId: s.lessonId,
          type: 'offer',
          payload: 'x',
        }),
      ),
    ).toBe('FORBIDDEN');
    expect(await code(s.as.other.query(api.signals.forMe, { lessonId: s.lessonId }))).toBe(
      'FORBIDDEN',
    );
    at(END + 16 * MINUTE_MS);
    expect(
      await code(
        s.as.teacher.mutation(api.signals.send, {
          lessonId: s.lessonId,
          type: 'offer',
          payload: 'x',
        }),
      ),
    ).toBe('ROOM_CLOSED');
  });

  it('refuses a huge payload', async () => {
    const s = await setup();
    at(START);
    expect(
      await code(
        s.as.teacher.mutation(api.signals.send, {
          lessonId: s.lessonId,
          type: 'offer',
          payload: 'x'.repeat(20_001),
        }),
      ),
    ).toBe('PAYLOAD_TOO_LARGE');
  });

  it('deletes signals older than an hour', async () => {
    const s = await setup();
    at(START - 5 * MINUTE_MS);
    await s.as.teacher.mutation(api.signals.send, {
      lessonId: s.lessonId,
      type: 'offer',
      payload: 'old',
    });
    at(START - 5 * MINUTE_MS + 30 * MINUTE_MS);
    await s.as.teacher.mutation(api.signals.send, {
      lessonId: s.lessonId,
      type: 'offer',
      payload: 'new',
    });
    at(START - 5 * MINUTE_MS + 61 * MINUTE_MS);
    expect(await s.t.mutation(internal.signals.cleanup, {})).toBe(1);
    const left = await s.t.run(async (ctx) => await ctx.db.query('signals').collect());
    expect(left.map((row) => row.payload)).toEqual(['new']);
  });
});

describe('rate limits in the room', () => {
  const send = (s: Awaited<ReturnType<typeof setup>>, who: 'teacher' | 'student') =>
    s.as[who].mutation(api.signals.send, { lessonId: s.lessonId, type: 'candidate', payload: 'c' });

  it('limits the signals one person can send in a minute, for that person only', async () => {
    const s = await setup();
    at(START - 5 * MINUTE_MS);
    for (let i = 0; i < SIGNALS_PER_MINUTE; i++) await send(s, 'teacher');
    expect(await code(send(s, 'teacher'))).toBe('RATE_LIMIT');
    // The other person has their own allowance, and what was sent stays readable.
    await send(s, 'student');
    expect(await s.as.student.query(api.signals.forMe, { lessonId: s.lessonId })).toHaveLength(
      SIGNALS_PER_MINUTE,
    );
    // A minute later the teacher can send again.
    at(START - 5 * MINUTE_MS + MINUTE_MS + 1);
    await send(s, 'teacher');
  });

  it('drops connection events over the limit instead of storing them', async () => {
    const s = await setup();
    at(START);
    await s.as.teacher.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    for (let i = 0; i < EVENTS_PER_MINUTE + 20; i++) {
      await s.as.teacher.mutation(api.attendance.logEvent, {
        lessonId: s.lessonId,
        type: 'ice_disconnected',
      });
    }
    const mine = async (who: 'teacher' | 'student') =>
      await s.t.run(async (ctx) => {
        const user = await ctx.db
          .query('users')
          .withIndex('by_clerkId', (q) => q.eq('clerkId', people[who].subject))
          .unique();
        return (
          await ctx.db
            .query('attendanceEvents')
            .withIndex('by_lesson', (q) => q.eq('lessonId', s.lessonId))
            .collect()
        ).filter((event) => event.userId === user!._id).length;
      });
    expect(await mine('teacher')).toBe(EVENTS_PER_MINUTE);
    await s.as.student.mutation(api.attendance.logEvent, {
      lessonId: s.lessonId,
      type: 'ice_disconnected',
    });
    expect(await mine('student')).toBe(2);
    at(START + MINUTE_MS + 1);
    await s.as.teacher.mutation(api.attendance.logEvent, {
      lessonId: s.lessonId,
      type: 'ice_connected',
    });
    expect(await mine('teacher')).toBe(EVENTS_PER_MINUTE + 1);
  });
});

describe('attendance storage', () => {
  it('pings change the attendance row, never the lesson row', async () => {
    const s = await setup();
    at(START);
    await s.as.teacher.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    const before = await s.lesson();
    for (let minute = 0.5; minute <= 5; minute += 0.5) {
      at(START + minute * MINUTE_MS);
      await s.as.teacher.mutation(api.attendance.ping, { lessonId: s.lessonId });
      await s.as.student.mutation(api.attendance.ping, { lessonId: s.lessonId });
    }
    expect(await s.lesson()).toEqual(before);
    expect((await s.attendance())?.bothConnectedMs).toBeGreaterThan(0);
    const rows = await s.t.run(async (ctx) => await ctx.db.query('lessonAttendance').collect());
    expect(rows).toHaveLength(1);
  });

  it('closing a lesson reads the attendance from the table', async () => {
    const s = await setup();
    at(START);
    await s.as.teacher.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    for (let minute = 0.5; minute <= 40; minute += 0.5) {
      at(START + minute * MINUTE_MS);
      await s.as.teacher.mutation(api.attendance.ping, { lessonId: s.lessonId });
      await s.as.student.mutation(api.attendance.ping, { lessonId: s.lessonId });
    }
    at(END + 20 * MINUTE_MS);
    await s.t.mutation(internal.lessons.closeDueRooms, {});
    expect((await s.lesson()).verified).toBe(true);
  });

  it('a lesson from before the table still reads its own attendance', async () => {
    const s = await setup();
    await s.t.run(async (ctx) => {
      await ctx.db.patch(s.lessonId, {
        attendance: {
          teacher: { connectedMs: 40 * MINUTE_MS },
          student: { connectedMs: 40 * MINUTE_MS },
          bothConnectedMs: 40 * MINUTE_MS,
        },
      });
    });
    at(END + 20 * MINUTE_MS);
    await s.t.mutation(internal.lessons.closeDueRooms, {});
    expect((await s.lesson()).verified).toBe(true);
    expect((await s.attendance())?.bothConnectedMs).toBe(40 * MINUTE_MS);
  });
});

describe('attendance', () => {
  it('folds pings from both sides and verifies a lesson both attended', async () => {
    const s = await setup();
    at(START);
    await s.as.teacher.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    for (let minute = 0.5; minute <= 40; minute += 0.5) {
      at(START + minute * MINUTE_MS);
      await s.as.teacher.mutation(api.attendance.ping, { lessonId: s.lessonId });
      await s.as.student.mutation(api.attendance.ping, { lessonId: s.lessonId });
    }
    const attendance = (await s.attendance())!;
    expect(attendance.teacher.connectedMs).toBe(40 * MINUTE_MS);
    expect(attendance.student.connectedMs).toBe(40 * MINUTE_MS);
    expect(attendance.bothConnectedMs).toBe(40 * MINUTE_MS);
  });

  it('stops counting a side at its leave and logs it', async () => {
    const s = await setup();
    at(START);
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    at(START + 20_000);
    await s.as.student.mutation(api.attendance.leave, { lessonId: s.lessonId });
    const attendance = (await s.attendance())!;
    expect(attendance.student.connectedMs).toBe(20_000);
    expect(attendance.student.lastPingAt).toBeUndefined();
    const events = await s.t.run(async (ctx) => await ctx.db.query('attendanceEvents').collect());
    expect(events.map((event) => event.type)).toEqual(['join', 'leave']);
  });

  it('ignores pings from outsiders, before the lesson is live and after the room closed', async () => {
    const s = await setup();
    at(START);
    expect(await s.as.student.mutation(api.attendance.ping, { lessonId: s.lessonId })).toEqual({
      counted: false,
    });
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    expect(await code(s.as.other.mutation(api.attendance.ping, { lessonId: s.lessonId }))).toBe(
      'FORBIDDEN',
    );
    at(END + 5 * MINUTE_MS);
    expect(await s.as.student.mutation(api.attendance.ping, { lessonId: s.lessonId })).toEqual({
      counted: false,
    });
  });

  it('records quality events as evidence', async () => {
    const s = await setup();
    at(START);
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    for (const type of ['audio_only_on', 'audio_only_off', 'rejoin', 'ice_disconnected'] as const) {
      await s.as.student.mutation(api.attendance.logEvent, { lessonId: s.lessonId, type });
    }
    const events = await s.t.run(async (ctx) => await ctx.db.query('attendanceEvents').collect());
    expect(events.map((event) => event.type)).toEqual([
      'join',
      'audio_only_on',
      'audio_only_off',
      'rejoin',
      'ice_disconnected',
    ]);
  });
});

async function liveWithPings(s: Awaited<ReturnType<typeof setup>>, minutes: number, until = END) {
  at(START);
  await s.as.teacher.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
  await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
  for (
    let minute = 0.5;
    START + minute * MINUTE_MS <= Math.min(START + minutes * MINUTE_MS, until);
    minute += 0.5
  ) {
    at(START + minute * MINUTE_MS);
    await s.as.teacher.mutation(api.attendance.ping, { lessonId: s.lessonId });
    await s.as.student.mutation(api.attendance.ping, { lessonId: s.lessonId });
  }
}

describe('closing the room', () => {
  it('closes at the end plus the grace, keeps over-time out of attendance and verifies', async () => {
    const s = await setup();
    await liveWithPings(s, 49);
    // The call carries on past the end; those minutes must not count.
    for (let minute = 0.5; minute <= 4.5; minute += 0.5) {
      at(END + minute * MINUTE_MS);
      await s.as.teacher.mutation(api.attendance.ping, { lessonId: s.lessonId });
      await s.as.student.mutation(api.attendance.ping, { lessonId: s.lessonId });
    }
    expect(await s.t.mutation(internal.lessons.closeDueRooms, {})).toBe(0);
    expect((await s.lesson()).status).toBe('live');
    at(END + 5 * MINUTE_MS);
    expect(await s.t.mutation(internal.lessons.closeDueRooms, {})).toBe(1);
    const lesson = await s.lesson();
    expect(lesson.status).toBe('awaiting_confirmation');
    expect(lesson.endedAt).toBe(END + 5 * MINUTE_MS);
    expect((await s.attendance())!.bothConnectedMs).toBeLessThanOrEqual(50 * MINUTE_MS);
    expect((await s.attendance())!.bothConnectedMs).toBeGreaterThan(48 * MINUTE_MS);
    expect(lesson.verified).toBe(true);
    expect(lesson.autoConfirmAt).toBe(END + 24 * HOUR_MS);
    expect((await s.attendance())!.student.lastPingAt).toBeUndefined();
    expect(lesson.revision).toBeGreaterThan(1);
  });

  it('caps the grace at the teacher buffer', async () => {
    const s = await setup();
    await s.t.run(async (ctx) => {
      const lesson = (await ctx.db.get(s.lessonId))!;
      await ctx.db.patch(lesson.teacherProfileId, { bufferMinutes: 2 });
    });
    await liveWithPings(s, 10);
    at(END + 2 * MINUTE_MS - 1);
    expect(await s.t.mutation(internal.lessons.closeDueRooms, {})).toBe(0);
    at(END + 2 * MINUTE_MS);
    expect(await s.t.mutation(internal.lessons.closeDueRooms, {})).toBe(1);
  });

  it('does not verify a lesson both sides were barely in, and waits 72 hours', async () => {
    const s = await setup();
    await liveWithPings(s, 10);
    at(END + 5 * MINUTE_MS);
    await s.t.mutation(internal.lessons.closeDueRooms, {});
    const lesson = await s.lesson();
    expect(lesson.verified).toBe(false);
    expect(lesson.autoConfirmAt).toBe(END + 72 * HOUR_MS);
  });

  it('gives a held lesson a recording due 24 hours after its end, and none for a no-show', async () => {
    const held = await setup();
    await liveWithPings(held, 10);
    at(END + 5 * MINUTE_MS);
    await held.t.mutation(internal.lessons.closeDueRooms, {});
    const rows = await held.t.run(async (ctx) => await ctx.db.query('recordings').collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'pending', dueAt: END + 24 * HOUR_MS, late: false });

    const noShow = await setup();
    at(END + 5 * MINUTE_MS);
    await noShow.t.mutation(internal.lessons.closeDueRooms, {});
    expect(await noShow.t.run(async (ctx) => await ctx.db.query('recordings').collect())).toEqual(
      [],
    );
  });

  it('does not count a lesson both joined only in over-time as verified', async () => {
    const s = await setup();
    at(END + 1 * MINUTE_MS);
    await s.as.teacher.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    for (let minute = 1.5; minute <= 4.5; minute += 0.5) {
      at(END + minute * MINUTE_MS);
      await s.as.teacher.mutation(api.attendance.ping, { lessonId: s.lessonId });
      await s.as.student.mutation(api.attendance.ping, { lessonId: s.lessonId });
    }
    at(END + 5 * MINUTE_MS);
    await s.t.mutation(internal.lessons.closeDueRooms, {});
    const lesson = await s.lesson();
    expect((await s.attendance())!.bothConnectedMs).toBe(0);
    expect(lesson.verified).toBe(false);
  });

  it('closes a confirmed lesson nobody joined, unverified', async () => {
    const s = await setup();
    at(END + 5 * MINUTE_MS - 1);
    expect(await s.t.mutation(internal.lessons.closeDueRooms, {})).toBe(0);
    at(END + 5 * MINUTE_MS);
    expect(await s.t.mutation(internal.lessons.closeDueRooms, {})).toBe(1);
    const lesson = await s.lesson();
    expect(lesson.status).toBe('awaiting_confirmation');
    expect(lesson.verified).toBe(false);
    expect(lesson.autoConfirmAt).toBe(END + 72 * HOUR_MS);
  });

  it('closes through the job scheduled by the first join', async () => {
    const s = await setup();
    at(START);
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    at(END + 5 * MINUTE_MS);
    await s.t.mutation(internal.lessons.closeRoom, { lessonId: s.lessonId });
    expect((await s.lesson()).status).toBe('awaiting_confirmation');
    // Running it again changes nothing.
    await s.t.mutation(internal.lessons.closeRoom, { lessonId: s.lessonId });
    expect((await s.lesson()).endedAt).toBe(END + 5 * MINUTE_MS);
  });
});

describe('lessons.endLesson', () => {
  it('asks for a confirmation before five minutes from the end', async () => {
    const s = await setup();
    at(START);
    await s.as.teacher.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    at(START + 10 * MINUTE_MS);
    expect(await code(s.as.teacher.mutation(api.lessons.endLesson, { lessonId: s.lessonId }))).toBe(
      'CONFIRM_REQUIRED',
    );
    await s.as.teacher.mutation(api.lessons.endLesson, { lessonId: s.lessonId, confirmed: true });
    const lesson = await s.lesson();
    expect(lesson.status).toBe('awaiting_confirmation');
    expect(lesson.endedAt).toBe(START + 10 * MINUTE_MS);
  });

  it('ends without a question in the last five minutes', async () => {
    const s = await setup();
    at(START);
    await s.as.teacher.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    at(END - 5 * MINUTE_MS);
    await s.as.teacher.mutation(api.lessons.endLesson, { lessonId: s.lessonId });
    expect((await s.lesson()).status).toBe('awaiting_confirmation');
  });

  it('is for the lesson teacher, while it is live', async () => {
    const s = await setup();
    at(START);
    expect(
      await code(
        s.as.teacher.mutation(api.lessons.endLesson, { lessonId: s.lessonId, confirmed: true }),
      ),
    ).toBe('WRONG_STATUS');
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    expect(
      await code(
        s.as.student.mutation(api.lessons.endLesson, { lessonId: s.lessonId, confirmed: true }),
      ),
    ).toBe('FORBIDDEN');
  });
});

describe('calls.roomState', () => {
  it('describes the room for either side and for nobody else', async () => {
    const s = await setup();
    at(START - 3 * MINUTE_MS);
    const forStudent = await s.as.student.query(api.calls.roomState, { lessonId: s.lessonId });
    expect(forStudent).toMatchObject({
      side: 'student',
      otherName: 'Tara Teacher',
      selfName: 'Ela Student',
      phase: 'open',
      serverNow: START - 3 * MINUTE_MS,
      timerNoticeMin: [5, 1],
      pingIntervalSec: 30,
    });
    expect(forStudent.window.opensAt).toBe(START - 10 * MINUTE_MS);
    const forTeacher = await s.as.teacher.query(api.calls.roomState, { lessonId: s.lessonId });
    expect(forTeacher.side).toBe('teacher');
    expect(await code(s.as.other.query(api.calls.roomState, { lessonId: s.lessonId }))).toBe(
      'FORBIDDEN',
    );
  });
});

describe('turn credentials', () => {
  it('parses both shapes of the Cloudflare answer', () => {
    const turn = {
      urls: [
        'turn:turn.cloudflare.com:3478?transport=udp',
        'turns:turn.cloudflare.com:5349?transport=tcp',
      ],
      username: 'u',
      credential: 'c',
    };
    expect(
      parseIceServers({ iceServers: [{ urls: ['stun:stun.cloudflare.com:3478'] }, turn] }),
    ).toEqual([{ urls: ['stun:stun.cloudflare.com:3478'] }, turn]);
    expect(parseIceServers({ iceServers: turn })).toEqual([turn]);
    expect(parseIceServers({ iceServers: [{ urls: 'stun:a' }, { nope: 1 }] })).toEqual([
      { urls: ['stun:a'] },
    ]);
    expect(parseIceServers(null)).toEqual([]);
  });

  it('answers with public STUN when the Cloudflare keys are not set', async () => {
    vi.stubEnv('CF_TURN_KEY_ID', '');
    vi.stubEnv('CF_TURN_API_TOKEN', '');
    const s = await setup();
    at(START);
    const result = await s.as.student.action(api.turn.credentials, { lessonId: s.lessonId });
    expect(result).toEqual({ iceServers: FALLBACK_ICE_SERVERS, turn: false });
  });

  it('mints short-lived credentials through Cloudflare and never returns the keys', async () => {
    vi.stubEnv('CF_TURN_KEY_ID', 'key-123');
    vi.stubEnv('CF_TURN_API_TOKEN', 'secret-token');
    const fetchMock = vi.fn(async () =>
      Response.json({
        iceServers: [
          { urls: ['stun:stun.cloudflare.com:3478'] },
          {
            urls: ['turn:turn.cloudflare.com:3478?transport=udp'],
            username: 'tmp-user',
            credential: 'tmp-pass',
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const s = await setup();
    at(START);
    const result = await s.as.student.action(api.turn.credentials, { lessonId: s.lessonId });
    expect(result.turn).toBe(true);
    expect(JSON.stringify(result)).not.toContain('secret-token');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      'https://rtc.live.cloudflare.com/v1/turn/keys/key-123/credentials/generate-ice-servers',
    );
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer secret-token');
    // Valid until an hour after the signaling window closes.
    const ttl = (JSON.parse(init.body as string) as { ttl: number }).ttl;
    expect(ttl).toBe(Math.ceil((END + 15 * MINUTE_MS + HOUR_MS - START) / 1000));
  });

  it('refuses credentials long before the room opens, and not more than 10 times', async () => {
    vi.stubEnv('CF_TURN_KEY_ID', '');
    vi.stubEnv('CF_TURN_API_TOKEN', '');
    const s = await setup();
    // The room opens 10 minutes before the start; credentials 5 minutes earlier still.
    at(START - 60 * 24 * HOUR_MS);
    expect(await code(s.as.student.action(api.turn.credentials, { lessonId: s.lessonId }))).toBe(
      'ROOM_NOT_OPEN',
    );
    at(START - 10 * MINUTE_MS - TURN_EARLY_MS - 1);
    expect(await code(s.as.student.action(api.turn.credentials, { lessonId: s.lessonId }))).toBe(
      'ROOM_NOT_OPEN',
    );
    at(START - 10 * MINUTE_MS - TURN_EARLY_MS);
    for (let i = 0; i < TURN_MAX_REQUESTS; i++) {
      await s.as.student.action(api.turn.credentials, { lessonId: s.lessonId });
    }
    expect(await code(s.as.student.action(api.turn.credentials, { lessonId: s.lessonId }))).toBe(
      'TOO_MANY_REQUESTS',
    );
    // The limit is per person.
    await s.as.teacher.action(api.turn.credentials, { lessonId: s.lessonId });
  });

  it('caps the credentials lifetime', () => {
    const now = 1_000_000;
    expect(turnTtlSeconds(now + 60 * MINUTE_MS, now)).toBe(2 * 3600);
    expect(turnTtlSeconds(now + 100 * HOUR_MS, now)).toBe(4 * 3600);
    expect(turnTtlSeconds(now - HOUR_MS, now)).toBe(60);
  });

  it('falls back to STUN when Cloudflare fails', async () => {
    vi.stubEnv('CF_TURN_KEY_ID', 'key-123');
    vi.stubEnv('CF_TURN_API_TOKEN', 'secret-token');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 500 })),
    );
    const s = await setup();
    at(START);
    const result = await s.as.teacher.action(api.turn.credentials, { lessonId: s.lessonId });
    expect(result).toEqual({ iceServers: FALLBACK_ICE_SERVERS, turn: false });
  });

  it('is for the lesson participants while the room can be open', async () => {
    const s = await setup();
    at(START);
    expect(await code(s.as.other.action(api.turn.credentials, { lessonId: s.lessonId }))).toBe(
      'FORBIDDEN',
    );
    at(END + 16 * MINUTE_MS);
    expect(await code(s.as.student.action(api.turn.credentials, { lessonId: s.lessonId }))).toBe(
      'ROOM_CLOSED',
    );
  });
});

describe('removing a test user', () => {
  it('also removes the signals and attendance events of their lessons', async () => {
    const s = await setup();
    at(START);
    await s.as.student.mutation(api.lessons.joinRoom, { lessonId: s.lessonId });
    await s.as.teacher.mutation(api.signals.send, {
      lessonId: s.lessonId,
      type: 'offer',
      payload: 'x',
    });
    await s.t.mutation(internal.devTools.deleteUser, { clerkId: people.student.subject });
    const rows = await s.t.run(async (ctx) => ({
      signals: await ctx.db.query('signals').collect(),
      events: await ctx.db.query('attendanceEvents').collect(),
      lessons: await ctx.db.query('lessons').collect(),
    }));
    expect(rows.signals).toEqual([]);
    expect(rows.events).toEqual([]);
    expect(rows.lessons).toEqual([]);
  });
});
