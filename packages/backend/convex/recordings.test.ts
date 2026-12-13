/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUR_MS, MINUTE_MS, accountKeys, checkMediaToken } from '@videdoo/shared';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { postTransaction } from './lib/ledger';
import { settleHoldback } from './lib/holdback';
import { PART_BYTES } from './lib/r2Multipart';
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

// --- upload, deadline and holdback (M11) ----------------------------------------------------------

const R2_ENV = {
  R2_ACCOUNT_ID: 'acct123',
  R2_ACCESS_KEY_ID: 'AKIATEST',
  R2_SECRET_ACCESS_KEY: 'secret-for-tests',
  R2_BUCKET: 'test-bucket',
};
const FILE_BYTES = 2 * PART_BYTES + 1000; // 3 parts
const PARTS = [1, 2, 3].map((n) => ({ n, etag: `"etag-${n}"` }));

/** R2 as far as the recording functions see it: start, complete, abort and the size check. */
function mockR2(options: { size?: () => number } = {}) {
  const calls: string[] = [];
  let started = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      if (method === 'POST' && url.searchParams.has('uploads')) {
        started += 1;
        calls.push('create');
        return new Response(`<Result><UploadId>upload-${started}</UploadId></Result>`);
      }
      if (method === 'POST' && url.searchParams.has('uploadId')) {
        calls.push('complete');
        return new Response('<CompleteMultipartUploadResult/>');
      }
      if (method === 'DELETE') {
        calls.push('abort');
        return new Response(null, { status: 204 });
      }
      if (method === 'HEAD') {
        calls.push('head');
        return new Response(null, {
          headers: { 'content-length': String(options.size?.() ?? FILE_BYTES) },
        });
      }
      return new Response('{}');
    }),
  );
  return calls;
}

async function expectBooksBalance(t: Awaited<ReturnType<typeof setup>>['t']) {
  const report = await t.query(internal.ledger.verify, {});
  expect(report.unbalancedTransactions).toEqual([]);
  expect(report.wrongBalances).toEqual([]);
  expect(report.illegalNegatives).toEqual([]);
  expect(report.totalCents).toBe(0);
}

async function uploadSetup() {
  for (const [name, value] of Object.entries(R2_ENV)) vi.stubEnv(name, value);
  const s = await setup();
  const lesson = await s.t.run(async (ctx) => (await ctx.db.get(s.lessonId))!);
  // The lesson was held: the teacher recorded it and it ended.
  vi.setSystemTime(START + MINUTE_MS);
  await s.as.teacher.mutation(api.recordings.markStarted, {
    lessonId: s.lessonId,
    startedAt: START + MINUTE_MS,
  });
  await s.t.run(async (ctx) => await ctx.db.patch(s.lessonId, { endedAt: END }));
  vi.setSystemTime(END + 5 * MINUTE_MS);
  /** The 5% holdback an escrow release (M13) would have put aside. */
  const holdBack = async (cents = 100) =>
    await s.t.run(
      async (ctx) =>
        await postTransaction(ctx, {
          type: 'escrow_release',
          idempotencyKey: `test-holdback:${s.lessonId}`,
          lessonId: s.lessonId,
          entries: [
            { accountKey: accountKeys.clearingSimulated, amountCents: -cents },
            { accountKey: accountKeys.holdback(s.lessonId), amountCents: cents },
          ],
        }),
    );
  const balance = async (key: string) =>
    await s.t.run(
      async (ctx) =>
        (
          await ctx.db
            .query('ledgerAccounts')
            .withIndex('by_key', (q) => q.eq('key', key))
            .unique()
        )?.balanceCents ?? 0,
    );
  const row = async () => (await s.rows())[0]!;
  const notifications = async (kind: string) =>
    await s.t.run(async (ctx) =>
      (await ctx.db.query('notifications').collect()).filter((entry) => entry.kind === kind),
    );
  return { ...s, lesson, holdBack, balance, row, notifications };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('recordings.startUpload / signParts / progress', () => {
  it('starts one multipart upload per file size and returns the same one again', async () => {
    const calls = mockR2();
    const s = await uploadSetup();
    const first = await s.as.teacher.action(api.recordings.startUpload, {
      lessonId: s.lessonId,
      bytesTotal: FILE_BYTES,
    });
    expect(first).toMatchObject({
      state: 'upload',
      uploadId: 'upload-1',
      partCount: 3,
      dueAt: END + 24 * HOUR_MS,
    });
    expect(first.partSizeBytes).toBe(PART_BYTES);
    expect(first.r2Key).toBe(`recordings/2026/06/${s.lessonId}.mp4`);
    expect(await s.row()).toMatchObject({ status: 'uploading', bytesUploaded: 0 });

    const again = await s.as.teacher.action(api.recordings.startUpload, {
      lessonId: s.lessonId,
      bytesTotal: FILE_BYTES,
    });
    expect(again.uploadId).toBe('upload-1');
    expect(calls.filter((call) => call === 'create')).toHaveLength(1);

    // The file changed (the studio was reopened and added to it): the old upload is dropped.
    const changed = await s.as.teacher.action(api.recordings.startUpload, {
      lessonId: s.lessonId,
      bytesTotal: FILE_BYTES + 5_000,
    });
    expect(changed.uploadId).toBe('upload-2');
    expect(calls).toContain('abort');
  });

  it('is for the lesson’s teacher, with a sane size, and needs R2 to be set up', async () => {
    mockR2();
    const s = await uploadSetup();
    const args = { lessonId: s.lessonId, bytesTotal: FILE_BYTES };
    expect(await code(s.as.student.action(api.recordings.startUpload, args))).toBe('FORBIDDEN');
    expect(
      await code(s.as.teacher.action(api.recordings.startUpload, { ...args, bytesTotal: 0 })),
    ).toBe('INVALID_SIZE');
    vi.stubEnv('R2_BUCKET', '');
    expect(await code(s.as.teacher.action(api.recordings.startUpload, args))).toBe(
      'R2_NOT_CONFIGURED',
    );
  });

  it('signs only parts of the started upload', async () => {
    mockR2();
    const s = await uploadSetup();
    expect(
      await code(
        s.as.teacher.action(api.recordings.signParts, { lessonId: s.lessonId, partNumbers: [1] }),
      ),
    ).toBe('UPLOAD_NOT_STARTED');
    await s.as.teacher.action(api.recordings.startUpload, {
      lessonId: s.lessonId,
      bytesTotal: FILE_BYTES,
    });
    const urls = await s.as.teacher.action(api.recordings.signParts, {
      lessonId: s.lessonId,
      partNumbers: [3, 1],
    });
    expect(urls.map((entry) => entry.n)).toEqual([3, 1]);
    expect(new URL(urls[0]!.url).searchParams.get('uploadId')).toBe('upload-1');
    expect(new URL(urls[0]!.url).searchParams.get('partNumber')).toBe('3');
    for (const partNumbers of [[4], [0], [1.5], []]) {
      expect(
        await code(
          s.as.teacher.action(api.recordings.signParts, { lessonId: s.lessonId, partNumbers }),
        ),
      ).toBe('INVALID_PARTS');
    }
  });

  it('keeps the progress between 0 and the file size and never lets it go back', async () => {
    mockR2();
    const s = await uploadSetup();
    await s.as.teacher.action(api.recordings.startUpload, {
      lessonId: s.lessonId,
      bytesTotal: FILE_BYTES,
    });
    const report = async (bytesUploaded: number) => {
      await s.as.teacher.mutation(api.recordings.progress, { lessonId: s.lessonId, bytesUploaded });
      return (await s.row()).bytesUploaded;
    };
    expect(await report(5000)).toBe(5000);
    expect(await report(1000)).toBe(5000);
    expect(await report(FILE_BYTES * 3)).toBe(FILE_BYTES);
    expect(
      await code(
        s.as.student.mutation(api.recordings.progress, { lessonId: s.lessonId, bytesUploaded: 1 }),
      ),
    ).toBe('FORBIDDEN');
  });
});

describe('recordings.completeUpload', () => {
  it('needs every part, and a stored size that matches the file', async () => {
    let stored = FILE_BYTES - 1;
    mockR2({ size: () => stored });
    const s = await uploadSetup();
    await s.as.teacher.action(api.recordings.startUpload, {
      lessonId: s.lessonId,
      bytesTotal: FILE_BYTES,
    });
    expect(
      await code(
        s.as.teacher.action(api.recordings.completeUpload, {
          lessonId: s.lessonId,
          parts: PARTS.slice(0, 2),
        }),
      ),
    ).toBe('INVALID_PARTS');
    expect(
      await code(
        s.as.teacher.action(api.recordings.completeUpload, { lessonId: s.lessonId, parts: PARTS }),
      ),
    ).toBe('SIZE_MISMATCH');
    expect((await s.row()).status).toBe('uploading');
    stored = FILE_BYTES;
    await s.as.teacher.action(api.recordings.completeUpload, {
      lessonId: s.lessonId,
      parts: PARTS,
    });
    expect((await s.row()).status).toBe('ready');
  });

  it('makes the recording ready for a week, tells the student, and is safe to repeat', async () => {
    const calls = mockR2();
    const s = await uploadSetup();
    await s.as.teacher.action(api.recordings.startUpload, {
      lessonId: s.lessonId,
      bytesTotal: FILE_BYTES,
    });
    const now = Date.now();
    const done = await s.as.teacher.action(api.recordings.completeUpload, {
      lessonId: s.lessonId,
      parts: PARTS,
      durationSec: 1500,
    });
    expect(done).toEqual({ late: false });
    expect(await s.row()).toMatchObject({
      status: 'ready',
      late: false,
      uploadedAt: now,
      expiresAt: now + 7 * 24 * HOUR_MS,
      bytesUploaded: FILE_BYTES,
      durationSec: 1500,
    });
    const notes = await s.notifications('recording_ready');
    expect(notes).toHaveLength(1);
    expect(notes[0]!.data?.name).toBe('Tara Teacher');

    const completeCalls = calls.filter((call) => call === 'complete').length;
    await s.as.teacher.action(api.recordings.completeUpload, {
      lessonId: s.lessonId,
      parts: PARTS,
    });
    expect(calls.filter((call) => call === 'complete')).toHaveLength(completeCalls);
    expect(await s.notifications('recording_ready')).toHaveLength(1);
    expect(
      await s.as.teacher.action(api.recordings.startUpload, {
        lessonId: s.lessonId,
        bytesTotal: FILE_BYTES,
      }),
    ).toEqual({ state: 'ready', dueAt: END + 24 * HOUR_MS });
  });

  it('pays the holdback to the teacher when the recording is ready on time', async () => {
    mockR2();
    const s = await uploadSetup();
    await s.holdBack(100);
    await s.as.teacher.action(api.recordings.startUpload, {
      lessonId: s.lessonId,
      bytesTotal: FILE_BYTES,
    });
    await s.as.teacher.action(api.recordings.completeUpload, {
      lessonId: s.lessonId,
      parts: PARTS,
    });
    const teacherId = s.lesson.teacherId;
    expect(await s.balance(accountKeys.holdback(s.lessonId))).toBe(0);
    expect(await s.balance(accountKeys.teacherWallet(teacherId))).toBe(100);
    await expectBooksBalance(s.t);
  });

  it('abortUpload lets the next start begin again', async () => {
    const calls = mockR2();
    const s = await uploadSetup();
    await s.as.teacher.action(api.recordings.startUpload, {
      lessonId: s.lessonId,
      bytesTotal: FILE_BYTES,
    });
    await s.as.teacher.action(api.recordings.abortUpload, { lessonId: s.lessonId });
    expect(calls).toContain('abort');
    const after = await s.row();
    expect(after.status).toBe('pending');
    expect(after.uploadId).toBeUndefined();
    const next = await s.as.teacher.action(api.recordings.startUpload, {
      lessonId: s.lessonId,
      bytesTotal: FILE_BYTES,
    });
    expect(next.uploadId).toBe('upload-2');
  });
});

describe('the upload deadline', () => {
  it('reminds the teacher 12 hours and 2 hours before the deadline, once each', async () => {
    const s = await uploadSetup();
    const due = (await s.row()).dueAt;
    expect(due).toBe(END + 24 * HOUR_MS);

    vi.setSystemTime(due - 13 * HOUR_MS);
    await s.t.mutation(internal.recordings.processDeadlines, {});
    expect(await s.notifications('recording_due')).toHaveLength(0);

    vi.setSystemTime(due - 11 * HOUR_MS - 30 * MINUTE_MS);
    await s.t.mutation(internal.recordings.processDeadlines, {});
    await s.t.mutation(internal.recordings.processDeadlines, {});
    let reminders = await s.notifications('recording_due');
    expect(reminders).toHaveLength(1);
    expect(reminders[0]!.data).toMatchObject({ name: 'Ela Student', hours: 12 });

    vi.setSystemTime(due - 90 * MINUTE_MS);
    await s.t.mutation(internal.recordings.processDeadlines, {});
    await s.t.mutation(internal.recordings.processDeadlines, {});
    reminders = await s.notifications('recording_due');
    expect(reminders).toHaveLength(2);
    expect(reminders[1]!.data?.hours).toBe(2);
    expect((await s.row()).status).toBe('pending');
  });

  it('does not remind about a recording that is already ready', async () => {
    mockR2();
    const s = await uploadSetup();
    await s.as.teacher.action(api.recordings.startUpload, {
      lessonId: s.lessonId,
      bytesTotal: FILE_BYTES,
    });
    await s.as.teacher.action(api.recordings.completeUpload, {
      lessonId: s.lessonId,
      parts: PARTS,
    });
    vi.setSystemTime((await s.row()).dueAt - HOUR_MS);
    await s.t.mutation(internal.recordings.processDeadlines, {});
    expect(await s.notifications('recording_due')).toHaveLength(0);
    vi.setSystemTime((await s.row()).dueAt + HOUR_MS);
    await s.t.mutation(internal.recordings.processDeadlines, {});
    expect((await s.row()).status).toBe('ready');
  });

  it('marks it missed at the deadline and the platform keeps the holdback', async () => {
    const s = await uploadSetup();
    await s.holdBack(100);
    vi.setSystemTime((await s.row()).dueAt - 1);
    await s.t.mutation(internal.recordings.processDeadlines, {});
    expect((await s.row()).status).toBe('pending');
    expect(await s.balance(accountKeys.holdback(s.lessonId))).toBe(100);

    vi.setSystemTime((await s.row()).dueAt);
    await s.t.mutation(internal.recordings.processDeadlines, {});
    await s.t.mutation(internal.recordings.processDeadlines, {});
    expect(await s.row()).toMatchObject({ status: 'missed', missedAt: Date.now() });
    expect(await s.notifications('recording_missed')).toHaveLength(1);
    expect(await s.balance(accountKeys.holdback(s.lessonId))).toBe(0);
    expect(await s.balance(accountKeys.platformRevenue)).toBe(100);
    expect(await s.balance(accountKeys.teacherWallet(s.lesson.teacherId))).toBe(0);
    await expectBooksBalance(s.t);
  });

  it('accepts a late upload, marks it late, and pays nothing more', async () => {
    mockR2();
    const s = await uploadSetup();
    await s.holdBack(100);
    vi.setSystemTime((await s.row()).dueAt + HOUR_MS);
    await s.t.mutation(internal.recordings.processDeadlines, {});
    await s.as.teacher.action(api.recordings.startUpload, {
      lessonId: s.lessonId,
      bytesTotal: FILE_BYTES,
    });
    // A late upload stays "missed" until it completes.
    expect((await s.row()).status).toBe('missed');
    const done = await s.as.teacher.action(api.recordings.completeUpload, {
      lessonId: s.lessonId,
      parts: PARTS,
    });
    expect(done).toEqual({ late: true });
    expect(await s.row()).toMatchObject({ status: 'ready', late: true });
    expect(await s.balance(accountKeys.teacherWallet(s.lesson.teacherId))).toBe(0);
    expect(await s.balance(accountKeys.platformRevenue)).toBe(100);
    expect(await s.notifications('recording_ready')).toHaveLength(1);
    await expectBooksBalance(s.t);
  });

  it('counts on-time and late uploads for the teacher’s record', async () => {
    mockR2();
    const s = await uploadSetup();
    expect(
      await s.t.query(internal.recordings.onTimeStats, { teacherId: s.lesson.teacherId }),
    ).toEqual({ onTime: 0, settled: 0, rate: null });
    vi.setSystemTime((await s.row()).dueAt + HOUR_MS);
    await s.t.mutation(internal.recordings.processDeadlines, {});
    expect(
      await s.t.query(internal.recordings.onTimeStats, { teacherId: s.lesson.teacherId }),
    ).toEqual({ onTime: 0, settled: 1, rate: 0 });
  });

  it('lists what is still to upload for the teacher, soonest deadline first', async () => {
    const s = await uploadSetup();
    const pending = await s.as.teacher.query(api.recordings.myPending, {});
    expect(pending).toEqual([
      expect.objectContaining({
        lessonId: s.lessonId,
        status: 'pending',
        studentName: 'Ela Student',
        dueAt: END + 24 * HOUR_MS,
        late: false,
      }),
    ]);
    expect(await code(s.as.student.query(api.recordings.myPending, {}))).toBe('FORBIDDEN');
  });
});

describe('settleHoldback', () => {
  it('waits while the recording is open, and pays once escrow is released after a ready upload', async () => {
    mockR2();
    const s = await uploadSetup();
    const lesson = { _id: s.lessonId, teacherId: s.lesson.teacherId };
    await s.holdBack(100);
    const run = async () =>
      await s.t.run(async (ctx) => {
        const row = (await ctx.db
          .query('recordings')
          .withIndex('by_lesson', (q) => q.eq('lessonId', s.lessonId))
          .unique())!;
        return await settleHoldback(ctx, lesson, row);
      });
    expect(await run()).toBe('none');
    await s.t.run(async (ctx) => {
      const row = (await ctx.db
        .query('recordings')
        .withIndex('by_lesson', (q) => q.eq('lessonId', s.lessonId))
        .unique())!;
      await ctx.db.patch(row._id, { status: 'ready', late: false });
    });
    expect(await run()).toBe('released');
    expect(await run()).toBe('none');
    expect(await s.balance(accountKeys.teacherWallet(s.lesson.teacherId))).toBe(100);
  });

  it('does nothing without a recording row or without a holdback balance', async () => {
    const s = await uploadSetup();
    const lesson = { _id: s.lessonId, teacherId: s.lesson.teacherId };
    expect(await s.t.run(async (ctx) => await settleHoldback(ctx, lesson, null))).toBe('none');
    expect(
      await s.t.run(
        async (ctx) => await settleHoldback(ctx, lesson, { status: 'missed', late: true }),
      ),
    ).toBe('none');
  });
});

// --- playback, delete and retention (M12) ---------------------------------------------------------

const MEDIA_BASE = 'https://media.example.com';
const MEDIA_SECRET = 'a-secret-of-at-least-32-bytes-for-tests';
const DAY_MS = 24 * HOUR_MS;

/** A recording that is ready, with the uploaded file at `recordings/…/<lesson>.mp4`. */
async function readySetup(options: { media?: boolean } = {}) {
  const calls = mockR2();
  const s = await uploadSetup();
  if (options.media) {
    vi.stubEnv('R2_PUBLIC_MEDIA_BASE', MEDIA_BASE);
    vi.stubEnv('MEDIA_TOKEN_SECRET', MEDIA_SECRET);
  }
  await s.as.teacher.action(api.recordings.startUpload, {
    lessonId: s.lessonId,
    bytesTotal: FILE_BYTES,
  });
  await s.as.teacher.action(api.recordings.completeUpload, {
    lessonId: s.lessonId,
    parts: PARTS,
    durationSec: 1500,
  });
  const deletes = () => calls.filter((call) => call === 'abort').length;
  const setLessonStatus = async (status: 'awaiting_confirmation' | 'completed' | 'in_issue') =>
    await s.t.run(async (ctx) => await ctx.db.patch(s.lessonId, { status }));
  return { ...s, calls, deletes, setLessonStatus };
}

describe('recordings.view', () => {
  it('follows the recording from nothing to ready, for both people', async () => {
    mockR2();
    const s = await uploadSetup();
    await s.t.run(async (ctx) => {
      for (const row of await ctx.db.query('recordings').collect()) await ctx.db.delete(row._id);
    });
    expect(await s.as.student.query(api.recordings.view, { lessonId: s.lessonId })).toMatchObject({
      state: 'none',
      side: 'student',
      url: null,
    });

    await s.t.run(async (ctx) => {
      const lesson = (await ctx.db.get(s.lessonId))!;
      await ctx.db.insert('recordings', {
        lessonId: s.lessonId,
        teacherId: lesson.teacherId,
        studentId: lesson.studentId,
        status: 'pending',
        startedAt: START + MINUTE_MS,
        dueAt: END + 24 * HOUR_MS,
        late: false,
      });
    });
    expect(await s.as.teacher.query(api.recordings.view, { lessonId: s.lessonId })).toMatchObject({
      state: 'pending',
      side: 'teacher',
      startedAt: START + MINUTE_MS,
      canDelete: false,
    });

    await s.as.teacher.action(api.recordings.startUpload, {
      lessonId: s.lessonId,
      bytesTotal: FILE_BYTES,
    });
    await s.as.teacher.mutation(api.recordings.progress, {
      lessonId: s.lessonId,
      bytesUploaded: Math.floor(FILE_BYTES * 0.625),
    });
    expect(await s.as.student.query(api.recordings.view, { lessonId: s.lessonId })).toMatchObject({
      state: 'uploading',
      percent: 62,
      url: null,
    });
  });

  it('gives both people a Worker link that the Worker accepts, and a download variant', async () => {
    const s = await readySetup({ media: true });
    const key = (await s.row()).r2Key!;
    expect(key).toMatch(/^recordings\/2026\/06\/.+\.mp4$/);
    for (const who of ['student', 'teacher'] as const) {
      const view = await s.as[who].query(api.recordings.view, { lessonId: s.lessonId });
      expect(view).toMatchObject({
        state: 'ready',
        playback: true,
        durationSec: 1500,
        canDelete: who === 'student',
      });
      const url = view.url!;
      const match = new RegExp(`^${MEDIA_BASE}/${key}\\?exp=(\\d+)&sig=([0-9a-f]{64})$`).exec(url);
      expect(match).not.toBeNull();
      expect(Number(match![1])).toBe(view.linkExpiresAt);
      expect(view.linkExpiresAt! - Date.now()).toBeGreaterThanOrEqual(HOUR_MS);
      expect(
        await checkMediaToken(
          MEDIA_SECRET,
          { key, expiresAt: Number(match![1]) },
          match![2]!,
          Date.now(),
        ),
      ).toBe('ok');
      expect(view.downloadUrl).toBe(`${url}&download=1`);
    }
  });

  it('keeps the link the same within ten minutes so the result does not churn', async () => {
    const s = await readySetup({ media: true });
    const first = await s.as.student.query(api.recordings.view, { lessonId: s.lessonId });
    vi.setSystemTime(Date.now() + 2 * MINUTE_MS);
    const soon = await s.as.student.query(api.recordings.view, { lessonId: s.lessonId });
    expect(soon.url).toBe(first.url);
    vi.setSystemTime(Date.now() + 20 * MINUTE_MS);
    const later = await s.as.student.query(api.recordings.view, { lessonId: s.lessonId });
    expect(later.url).not.toBe(first.url);
  });

  it('falls back to a signed R2 read URL without the Worker, and says so when neither is set up', async () => {
    const s = await readySetup();
    const view = await s.as.teacher.query(api.recordings.view, { lessonId: s.lessonId });
    expect(view.url).toContain('acct123.r2.cloudflarestorage.com/test-bucket/recordings/');
    expect(view.url).toContain('X-Amz-Signature=');
    expect(view.downloadUrl).toContain('response-content-disposition');

    for (const name of Object.keys(R2_ENV)) vi.stubEnv(name, undefined);
    expect(await s.as.teacher.query(api.recordings.view, { lessonId: s.lessonId })).toMatchObject({
      state: 'ready',
      url: null,
      playback: false,
    });
  });

  it('is for the lesson’s two people only', async () => {
    const s = await readySetup({ media: true });
    const stranger = s.t.withIdentity({ subject: 'user_x', email: 'x@example.com', name: 'X' });
    await stranger.mutation(api.users.syncMe, syncArgs);
    expect(await code(stranger.query(api.recordings.view, { lessonId: s.lessonId }))).toBe(
      'FORBIDDEN',
    );
  });

  it('says expired once the week is over, even before the hourly job runs', async () => {
    const s = await readySetup({ media: true });
    const { expiresAt } = await s.row();
    vi.setSystemTime(expiresAt! - 1);
    expect((await s.as.student.query(api.recordings.view, { lessonId: s.lessonId })).state).toBe(
      'ready',
    );
    vi.setSystemTime(expiresAt!);
    expect(await s.as.student.query(api.recordings.view, { lessonId: s.lessonId })).toMatchObject({
      state: 'expired',
      url: null,
      canDelete: false,
    });
  });
});

describe('deleting a recording', () => {
  it('hides it from both people at once, and removes the file after the issue window', async () => {
    const s = await readySetup({ media: true });
    await s.setLessonStatus('awaiting_confirmation');
    expect(
      await s.as.student.mutation(api.recordings.requestDelete, { lessonId: s.lessonId }),
    ).toEqual({ deleted: true });
    for (const who of ['student', 'teacher'] as const) {
      expect(await s.as[who].query(api.recordings.view, { lessonId: s.lessonId })).toMatchObject({
        state: 'deleted',
        url: null,
        downloadUrl: null,
        canDelete: false,
      });
    }

    // The issue window is open: the file stays in R2 (decision A3).
    expect(await s.t.action(internal.recordings.sweepRecordings, {})).toEqual({
      deleted: 0,
      failed: 0,
    });
    expect(s.deletes()).toBe(0);
    await s.setLessonStatus('in_issue');
    await s.t.action(internal.recordings.sweepRecordings, {});
    expect(s.deletes()).toBe(0);

    await s.setLessonStatus('completed');
    expect(await s.t.action(internal.recordings.sweepRecordings, {})).toEqual({
      deleted: 1,
      failed: 0,
    });
    expect(s.deletes()).toBe(1);
    expect(await s.row()).toMatchObject({ status: 'deleted', deletedBy: 'student' });
    expect((await s.row()).r2Key).toBeUndefined();

    // Nothing left to do on the next run.
    expect(await s.t.action(internal.recordings.sweepRecordings, {})).toEqual({
      deleted: 0,
      failed: 0,
    });
  });

  it('is for the student, once, and only while it is ready', async () => {
    const s = await readySetup();
    expect(
      await code(s.as.teacher.mutation(api.recordings.requestDelete, { lessonId: s.lessonId })),
    ).not.toBe('no error');
    await s.as.student.mutation(api.recordings.requestDelete, { lessonId: s.lessonId });
    expect(
      await s.as.student.mutation(api.recordings.requestDelete, { lessonId: s.lessonId }),
    ).toEqual({ deleted: false });
  });

  it('cannot delete a recording that is not ready yet', async () => {
    mockR2();
    const fresh = await uploadSetup();
    expect(
      await code(
        fresh.as.student.mutation(api.recordings.requestDelete, { lessonId: fresh.lessonId }),
      ),
    ).toBe('WRONG_STATUS');
  });

  it('leaves the row ready for the next run when R2 refuses', async () => {
    const s = await readySetup();
    await s.setLessonStatus('completed');
    await s.as.student.mutation(api.recordings.requestDelete, { lessonId: s.lessonId });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('no', { status: 500 })),
    );
    expect(await s.t.action(internal.recordings.sweepRecordings, {})).toEqual({
      deleted: 0,
      failed: 1,
    });
    expect((await s.row()).status).toBe('ready');
    mockR2();
    expect(await s.t.action(internal.recordings.sweepRecordings, {})).toEqual({
      deleted: 1,
      failed: 0,
    });
  });
});

describe('retention', () => {
  it('deletes the file a week after the upload, and not a minute before', async () => {
    const s = await readySetup({ media: true });
    await s.setLessonStatus('completed');
    const { expiresAt } = await s.row();
    vi.setSystemTime(expiresAt! - MINUTE_MS);
    expect(await s.t.action(internal.recordings.sweepRecordings, {})).toEqual({
      deleted: 0,
      failed: 0,
    });
    vi.setSystemTime(expiresAt!);
    expect(await s.t.action(internal.recordings.sweepRecordings, {})).toEqual({
      deleted: 1,
      failed: 0,
    });
    expect(s.deletes()).toBe(1);
    expect(await s.row()).toMatchObject({ status: 'deleted', deletedBy: 'expiry' });
    expect(await s.as.student.query(api.recordings.view, { lessonId: s.lessonId })).toMatchObject({
      state: 'expired',
      url: null,
    });
  });

  it('keeps the file while an issue is open on the lesson', async () => {
    const s = await readySetup();
    await s.setLessonStatus('in_issue');
    vi.setSystemTime((await s.row()).expiresAt! + DAY_MS);
    await s.t.action(internal.recordings.sweepRecordings, {});
    expect(s.deletes()).toBe(0);
    expect((await s.row()).status).toBe('ready');
    await s.setLessonStatus('completed');
    await s.t.action(internal.recordings.sweepRecordings, {});
    expect(s.deletes()).toBe(1);
  });

  it('does nothing when R2 is not set up', async () => {
    const s = await readySetup();
    vi.setSystemTime((await s.row()).expiresAt! + DAY_MS);
    for (const name of Object.keys(R2_ENV)) vi.stubEnv(name, undefined);
    expect(await s.t.action(internal.recordings.sweepRecordings, {})).toEqual({
      deleted: 0,
      failed: 0,
    });
    expect((await s.row()).status).toBe('ready');
  });
});

describe('recordings.mineRecent', () => {
  it('lists the student’s recent recordings with their state and the end of a ready one', async () => {
    const s = await setup();
    const expiresAt = END + 8 * 24 * HOUR_MS;
    await s.t.run(async (ctx) => {
      for (const row of await ctx.db.query('recordings').collect()) await ctx.db.delete(row._id);
      const lesson = (await ctx.db.get(s.lessonId))!;
      await ctx.db.insert('recordings', {
        lessonId: s.lessonId,
        teacherId: lesson.teacherId,
        studentId: lesson.studentId,
        status: 'ready',
        dueAt: END + 24 * HOUR_MS,
        late: false,
        expiresAt,
      });
    });
    // Before the lesson it is not recent yet; a day after it, it is listed.
    expect(await s.as.student.query(api.recordings.mineRecent, {})).toEqual([]);
    vi.setSystemTime(END + 24 * HOUR_MS);
    expect(await s.as.student.query(api.recordings.mineRecent, {})).toEqual([
      { lessonId: s.lessonId, state: 'ready', expiresAt },
    ]);
    // Past its 7 days it reads as expired, without a date.
    vi.setSystemTime(expiresAt + MINUTE_MS);
    expect(await s.as.student.query(api.recordings.mineRecent, {})).toEqual([
      { lessonId: s.lessonId, state: 'expired', expiresAt: null },
    ]);
  });
});
