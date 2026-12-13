import { ConvexError, v } from 'convex/values';
import { HOUR_MS } from '@videdoo/shared';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type QueryCtx,
} from './_generated/server';
import { requireRole, requireUser } from './lib/auth';
import { loadParticipant, windowOf } from './lib/callOps';
import { settleHoldback } from './lib/holdback';
import { lessonError, notify } from './lib/lessonOps';
import { r2Config } from './lib/r2';
import {
  abortMultipartUpload,
  completeMultipartUpload,
  createMultipartUpload,
  headObjectSize,
  partCount,
  partSizeFor,
  presignUploadPart,
  MAX_PARTS,
} from './lib/r2Multipart';
import {
  REMINDER_HOURS,
  RETENTION_DAYS,
  ensureRecording,
  onTimeUploadRate,
  recordingOf,
} from './lib/recordingOps';

/** A studio clock further off than this from the server's is not trusted for `startedAt`. */
const CLOCK_SLACK_MS = 5 * 60_000;
/** The most URLs one `signParts` call returns. */
const MAX_SIGN_PARTS = 64;
const MAX_FILE_BYTES = 50 * 1024 * 1024 * 1024;

/**
 * The studio calls this when its recorder has written the first frame (decision G5). `startedAt`
 * is the wall-clock time of that frame, which turns each saved chat message's time into a
 * position in the video. Only the lesson's teacher, only while the room is open, and only the
 * first call counts: a studio that is closed and opened again keeps recording into the same
 * file, whose start does not move.
 */
export const markStarted = mutation({
  args: { lessonId: v.id('lessons'), startedAt: v.number() },
  handler: async (ctx, { lessonId, startedAt }) => {
    const user = await requireUser(ctx);
    const { lesson, side } = await loadParticipant(ctx, lessonId, user);
    if (side !== 'teacher') throw lessonError('FORBIDDEN');
    const now = Date.now();
    const { window } = await windowOf(ctx, lesson);
    if (now < window.opensAt || now >= window.closesAt) throw lessonError('ROOM_NOT_OPEN');

    // A clock that is far off (or a made-up value) falls back to the server's time.
    const trusted = Math.abs(startedAt - now) <= CLOCK_SLACK_MS ? startedAt : now;
    const existing = await recordingOf(ctx, lessonId);
    if (existing) {
      if (existing.startedAt === undefined)
        await ctx.db.patch(existing._id, { startedAt: trusted });
      return { startedAt: existing.startedAt ?? trusted };
    }
    await ensureRecording(ctx, lesson, trusted);
    return { startedAt: trusted };
  },
});

// --- upload (plan/07 "Upload") ------------------------------------------------------------------

/** The recording of one of the signed-in teacher's lessons, for the upload functions. */
async function loadOwn(
  ctx: QueryCtx,
  lessonId: Doc<'lessons'>['_id'],
  userId: Doc<'users'>['_id'],
): Promise<Doc<'recordings'>> {
  const row = await recordingOf(ctx, lessonId);
  if (!row || row.teacherId !== userId) throw lessonError('FORBIDDEN');
  return row;
}

/** What the upload actions need to know, checked for the signed-in teacher. */
export const loadUpload = internalQuery({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const user = await requireRole(ctx, 'teacher');
    const row = await loadOwn(ctx, lessonId, user._id);
    const lesson = (await ctx.db.get(lessonId))!;
    return { row, endsAt: lesson.endsAt };
  },
});

/** Stores a new multipart upload; the first writer wins, the other gets the winner's. */
export const saveUpload = internalMutation({
  args: {
    lessonId: v.id('lessons'),
    uploadId: v.string(),
    r2Key: v.string(),
    partSizeBytes: v.number(),
    bytesTotal: v.number(),
    /** The upload this one replaces, if any: only that one may be replaced. */
    replaces: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const row = await recordingOf(ctx, args.lessonId);
    if (!row) throw lessonError('FORBIDDEN');
    if (row.status === 'ready' || row.status === 'deleted') throw lessonError('WRONG_STATUS');
    if (row.uploadId !== undefined && row.uploadId !== args.replaces) {
      return { won: false as const, uploadId: row.uploadId };
    }
    await ctx.db.patch(row._id, {
      uploadId: args.uploadId,
      r2Key: args.r2Key,
      partSizeBytes: args.partSizeBytes,
      bytesTotal: args.bytesTotal,
      bytesUploaded: 0,
      // A late upload (after `missed`) stays `missed` until it completes.
      status: row.status === 'missed' ? 'missed' : 'uploading',
    });
    return { won: true as const, uploadId: args.uploadId };
  },
});

function recordingKey(lessonId: string, endsAt: number): string {
  const date = new Date(endsAt);
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `recordings/${date.getUTCFullYear()}/${month}/${lessonId}.mp4`;
}

export interface UploadStart {
  state: 'upload' | 'ready';
  /** The upload deadline (UTC ms), for the app's "upload by" text. */
  dueAt?: number;
  uploadId?: string;
  partSizeBytes?: number;
  partCount?: number;
  r2Key?: string;
}

/**
 * Starts the multipart upload of the lesson's finished recording, or returns the one that is
 * already running (the same file size means the same file). A different size means the file
 * changed (the studio was reopened and added to it), so the old upload is aborted and a new one
 * starts. Idempotent, so the desktop app can call it again after a restart.
 */
export const startUpload = action({
  args: { lessonId: v.id('lessons'), bytesTotal: v.number() },
  handler: async (ctx, { lessonId, bytesTotal }): Promise<UploadStart> => {
    if (!Number.isSafeInteger(bytesTotal) || bytesTotal <= 0 || bytesTotal > MAX_FILE_BYTES) {
      throw lessonError('INVALID_SIZE');
    }
    const config = r2Config();
    if (!config) throw new ConvexError({ code: 'R2_NOT_CONFIGURED' });
    const { row, endsAt } = await ctx.runQuery(internal.recordings.loadUpload, { lessonId });
    if (row.status === 'ready') return { state: 'ready', dueAt: row.dueAt };
    if (row.status === 'deleted') throw lessonError('WRONG_STATUS');

    if (row.uploadId && row.bytesTotal === bytesTotal && row.partSizeBytes && row.r2Key) {
      return {
        state: 'upload',
        dueAt: row.dueAt,
        uploadId: row.uploadId,
        partSizeBytes: row.partSizeBytes,
        partCount: partCount(bytesTotal, row.partSizeBytes),
        r2Key: row.r2Key,
      };
    }
    if (row.uploadId && row.r2Key) {
      await abortMultipartUpload(config, row.r2Key, row.uploadId).catch(() => undefined);
    }

    const r2Key = recordingKey(lessonId, endsAt);
    const partSizeBytes = partSizeFor(bytesTotal);
    const uploadId = await createMultipartUpload(config, r2Key);
    const saved = await ctx.runMutation(internal.recordings.saveUpload, {
      lessonId,
      uploadId,
      r2Key,
      partSizeBytes,
      bytesTotal,
      ...(row.uploadId ? { replaces: row.uploadId } : {}),
    });
    if (!saved.won) {
      // Another call started an upload at the same moment: use that one, drop ours.
      await abortMultipartUpload(config, r2Key, uploadId).catch(() => undefined);
      const again = await ctx.runQuery(internal.recordings.loadUpload, { lessonId });
      const winner = again.row;
      if (!winner.uploadId || !winner.partSizeBytes || !winner.bytesTotal || !winner.r2Key) {
        throw lessonError('UPLOAD_CONFLICT');
      }
      return {
        state: 'upload',
        dueAt: winner.dueAt,
        uploadId: winner.uploadId,
        partSizeBytes: winner.partSizeBytes,
        partCount: partCount(winner.bytesTotal, winner.partSizeBytes),
        r2Key: winner.r2Key,
      };
    }
    return {
      state: 'upload',
      dueAt: row.dueAt,
      uploadId,
      partSizeBytes,
      partCount: partCount(bytesTotal, partSizeBytes),
      r2Key,
    };
  },
});

/** Presigned `UploadPart` URLs, valid for 6 hours; the app asks again when they run out. */
export const signParts = action({
  args: { lessonId: v.id('lessons'), partNumbers: v.array(v.number()) },
  handler: async (ctx, { lessonId, partNumbers }): Promise<{ n: number; url: string }[]> => {
    const config = r2Config();
    if (!config) throw new ConvexError({ code: 'R2_NOT_CONFIGURED' });
    if (partNumbers.length === 0 || partNumbers.length > MAX_SIGN_PARTS) {
      throw lessonError('INVALID_PARTS');
    }
    const { row } = await ctx.runQuery(internal.recordings.loadUpload, { lessonId });
    if (row.status === 'ready' || row.status === 'deleted') throw lessonError('WRONG_STATUS');
    if (!row.uploadId || !row.r2Key || !row.partSizeBytes || !row.bytesTotal) {
      throw lessonError('UPLOAD_NOT_STARTED');
    }
    const total = partCount(row.bytesTotal, row.partSizeBytes);
    const urls: { n: number; url: string }[] = [];
    for (const n of partNumbers) {
      if (!Number.isInteger(n) || n < 1 || n > total || n > MAX_PARTS) {
        throw lessonError('INVALID_PARTS');
      }
      urls.push({ n, url: await presignUploadPart(config, row.r2Key, row.uploadId, n) });
    }
    return urls;
  },
});

/** The app's upload progress, for the status the lesson page shows. Never goes backwards. */
export const progress = mutation({
  args: { lessonId: v.id('lessons'), bytesUploaded: v.number() },
  handler: async (ctx, { lessonId, bytesUploaded }) => {
    const user = await requireRole(ctx, 'teacher');
    const row = await loadOwn(ctx, lessonId, user._id);
    if (row.status === 'ready' || row.status === 'deleted' || row.bytesTotal === undefined) return;
    const next = Math.min(Math.max(0, Math.floor(bytesUploaded)), row.bytesTotal);
    if (next <= (row.bytesUploaded ?? 0)) return;
    await ctx.db.patch(row._id, { bytesUploaded: next });
  },
});

/** The upload is complete in R2: the recording is ready, on time or late. */
export const finishUpload = internalMutation({
  args: { lessonId: v.id('lessons'), durationSec: v.optional(v.number()) },
  handler: async (ctx, { lessonId, durationSec }) => {
    const row = await recordingOf(ctx, lessonId);
    if (!row) throw lessonError('FORBIDDEN');
    if (row.status === 'ready') return { late: row.late };
    if (row.status === 'deleted') throw lessonError('WRONG_STATUS');
    const lesson = (await ctx.db.get(lessonId))!;
    const now = Date.now();
    const late = now > row.dueAt;
    await ctx.db.patch(row._id, {
      status: 'ready',
      late,
      uploadedAt: now,
      expiresAt: now + RETENTION_DAYS * 24 * HOUR_MS,
      bytesUploaded: row.bytesTotal,
      ...(durationSec === undefined ? {} : { durationSec }),
    });
    const student = await ctx.db.get(row.studentId);
    const teacher = await ctx.db.get(row.teacherId);
    if (student && teacher) {
      await notify(
        ctx,
        student._id,
        'recording_ready',
        { lessonId },
        { name: teacher.displayName },
      );
    }
    await settleHoldback(ctx, lesson, { status: 'ready', late });
    return { late };
  },
});

/** Finishes the upload: R2 joins the parts, the size is checked, the recording becomes ready. */
export const completeUpload = action({
  args: {
    lessonId: v.id('lessons'),
    parts: v.array(v.object({ n: v.number(), etag: v.string() })),
    durationSec: v.optional(v.number()),
  },
  handler: async (ctx, { lessonId, parts, durationSec }): Promise<{ late: boolean }> => {
    const config = r2Config();
    if (!config) throw new ConvexError({ code: 'R2_NOT_CONFIGURED' });
    const { row } = await ctx.runQuery(internal.recordings.loadUpload, { lessonId });
    if (row.status === 'ready') return { late: row.late };
    if (row.status === 'deleted') throw lessonError('WRONG_STATUS');
    if (!row.uploadId || !row.r2Key || !row.partSizeBytes || !row.bytesTotal) {
      throw lessonError('UPLOAD_NOT_STARTED');
    }
    const total = partCount(row.bytesTotal, row.partSizeBytes);
    const numbers = new Set(parts.map((part) => part.n));
    const complete =
      parts.length === total &&
      numbers.size === total &&
      parts.every((part) => Number.isInteger(part.n) && part.n >= 1 && part.n <= total) &&
      parts.every((part) => part.etag.length > 0 && part.etag.length <= 200);
    if (!complete) throw lessonError('INVALID_PARTS');

    try {
      await completeMultipartUpload(config, row.r2Key, row.uploadId, parts);
    } catch (error) {
      // A repeat of a call that already finished: the object is there, so go on to the size check.
      if ((await headObjectSize(config, row.r2Key).catch(() => null)) === null) throw error;
    }
    const size = await headObjectSize(config, row.r2Key);
    if (size !== row.bytesTotal) throw lessonError('SIZE_MISMATCH');
    return await ctx.runMutation(internal.recordings.finishUpload, {
      lessonId,
      ...(durationSec === undefined ? {} : { durationSec }),
    });
  },
});

export const clearUpload = internalMutation({
  args: { lessonId: v.id('lessons'), uploadId: v.string() },
  handler: async (ctx, { lessonId, uploadId }) => {
    const row = await recordingOf(ctx, lessonId);
    if (!row || row.uploadId !== uploadId || row.status === 'ready') return;
    await ctx.db.patch(row._id, {
      uploadId: undefined,
      r2Key: undefined,
      partSizeBytes: undefined,
      bytesTotal: undefined,
      bytesUploaded: undefined,
      status: row.status === 'missed' ? 'missed' : 'pending',
    });
  },
});

/** For a broken upload: the next `startUpload` begins again. */
export const abortUpload = action({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }): Promise<void> => {
    const config = r2Config();
    if (!config) throw new ConvexError({ code: 'R2_NOT_CONFIGURED' });
    const { row } = await ctx.runQuery(internal.recordings.loadUpload, { lessonId });
    if (!row.uploadId || !row.r2Key || row.status === 'ready') return;
    await abortMultipartUpload(config, row.r2Key, row.uploadId);
    await ctx.runMutation(internal.recordings.clearUpload, { lessonId, uploadId: row.uploadId });
  },
});

// --- deadline (plan/07 "Deadline and penalty") --------------------------------------------------

const BATCH = 100;

/**
 * Every few minutes: recordings past their deadline become `missed` (and the holdback is kept by
 * the platform), and teachers who still have to upload get the 12-hour and 2-hour reminders.
 * A recording that is not found yet (the lesson was never held) has no row, so nothing happens.
 */
export const processDeadlines = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    for (const status of ['pending', 'uploading'] as const) {
      const late = await ctx.db
        .query('recordings')
        .withIndex('by_status_dueAt', (q) => q.eq('status', status).lte('dueAt', now))
        .take(BATCH);
      for (const row of late) {
        const lesson = await ctx.db.get(row.lessonId);
        await ctx.db.patch(row._id, { status: 'missed', missedAt: now });
        if (!lesson) continue;
        const student = await ctx.db.get(row.studentId);
        await notify(
          ctx,
          row.teacherId,
          'recording_missed',
          { lessonId: row.lessonId },
          { name: student?.displayName ?? '' },
        );
        await settleHoldback(ctx, lesson, { status: 'missed', late: true });
      }

      const horizon = now + REMINDER_HOURS[0] * HOUR_MS;
      const upcoming = await ctx.db
        .query('recordings')
        .withIndex('by_status_dueAt', (q) =>
          q.eq('status', status).gt('dueAt', now).lte('dueAt', horizon),
        )
        .take(BATCH);
      for (const row of upcoming) {
        const hoursLeft = (row.dueAt - now) / HOUR_MS;
        const final = hoursLeft <= REMINDER_HOURS[1];
        const due = final ? row.remindedAt2 === undefined : row.remindedAt12 === undefined;
        if (!due) continue;
        // The 2-hour reminder also covers the 12-hour one a late job run skipped.
        await ctx.db.patch(row._id, {
          remindedAt2: final ? now : row.remindedAt2,
          remindedAt12: row.remindedAt12 ?? now,
        });
        const student = await ctx.db.get(row.studentId);
        await notify(
          ctx,
          row.teacherId,
          'recording_due',
          { lessonId: row.lessonId },
          { name: student?.displayName ?? '', hours: Math.max(1, Math.round(hoursLeft)) },
        );
      }
    }
  },
});

/** The signed-in teacher's recordings that are not uploaded yet, for the web banner and the app. */
export const myPending = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'teacher');
    const rows: Doc<'recordings'>[] = [];
    for (const status of ['pending', 'uploading', 'missed'] as const) {
      rows.push(
        ...(await ctx.db
          .query('recordings')
          .withIndex('by_teacher_status', (q) => q.eq('teacherId', user._id).eq('status', status))
          .take(50)),
      );
    }
    const result = [];
    for (const row of rows) {
      const lesson = await ctx.db.get(row.lessonId);
      const student = await ctx.db.get(row.studentId);
      // Only lessons that are over: the recording of a running lesson is not a task yet.
      if (!lesson || lesson.endedAt === undefined) continue;
      result.push({
        lessonId: row.lessonId,
        status: row.status,
        dueAt: row.dueAt,
        late: row.status === 'missed',
        studentName: student?.displayName ?? '',
        startsAt: lesson.startsAt,
        bytesUploaded: row.bytesUploaded ?? 0,
        bytesTotal: row.bytesTotal ?? null,
      });
    }
    return result.sort((a, b) => a.dueAt - b.dueAt);
  },
});

/** The teacher's on-time upload record (plan/04), for the reliability score in M13. */
export const onTimeStats = internalQuery({
  args: { teacherId: v.id('users') },
  handler: async (ctx, { teacherId }) => await onTimeUploadRate(ctx, teacherId),
});
