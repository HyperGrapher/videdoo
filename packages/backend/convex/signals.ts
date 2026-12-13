import { v } from 'convex/values';
import { HOUR_MS } from '@videdoo/shared';
import { internalMutation, mutation, query } from './_generated/server';
import { internal } from './_generated/api';
import { requireUser } from './lib/auth';
import { loadParticipant, windowOf } from './lib/callOps';
import { lessonError } from './lib/lessonOps';
import { signalTypeValidator } from './lib/validators';

const MAX_PAYLOAD_CHARS = 20_000;
const MAX_SIGNALS_PER_READ = 300;

/**
 * Call signaling through Convex (plan/05 "Connection"). Only the lesson's teacher and student can
 * write or read signals, and only while the room can be open: from `roomOpenMin` before the start
 * until `signalsAfterEndMin` after the end, and only for a confirmed or live lesson.
 */
export const send = mutation({
  args: {
    lessonId: v.id('lessons'),
    type: signalTypeValidator,
    payload: v.string(),
    peer: v.optional(v.union(v.literal('main'), v.literal('tablet'))),
  },
  handler: async (ctx, { lessonId, type, payload, peer }) => {
    const user = await requireUser(ctx);
    const { lesson, side } = await loadParticipant(ctx, lessonId, user);
    if (payload.length > MAX_PAYLOAD_CHARS) throw lessonError('PAYLOAD_TOO_LARGE');
    if (lesson.status !== 'confirmed' && lesson.status !== 'live') throw lessonError('ROOM_CLOSED');
    const now = Date.now();
    const { window } = await windowOf(ctx, lesson);
    if (now < window.opensAt) throw lessonError('ROOM_NOT_OPEN');
    if (now > window.signalsUntil) throw lessonError('ROOM_CLOSED');
    await ctx.db.insert('signals', {
      lessonId,
      fromUserId: user._id,
      toUserId: side === 'teacher' ? lesson.studentId : lesson.teacherId,
      peer: peer ?? 'main',
      type,
      payload,
      createdAt: now,
    });
  },
});

/**
 * The signals sent to me for this lesson, oldest first. `after` is the newest `createdAt` the
 * client has seen: only signals from that time on come back (the same time again, so two signals
 * in one millisecond are not lost), which keeps the answer small. The client remembers which ids
 * it has handled, so a repeat is never replayed.
 */
export const forMe = query({
  args: { lessonId: v.id('lessons'), after: v.optional(v.number()) },
  handler: async (ctx, { lessonId, after }) => {
    const user = await requireUser(ctx);
    await loadParticipant(ctx, lessonId, user);
    const rows = await ctx.db
      .query('signals')
      .withIndex('by_lesson_to_createdAt', (q) =>
        after === undefined
          ? q.eq('lessonId', lessonId).eq('toUserId', user._id)
          : q.eq('lessonId', lessonId).eq('toUserId', user._id).gte('createdAt', after),
      )
      .order('desc')
      .take(MAX_SIGNALS_PER_READ);
    return rows.reverse().map((row) => ({
      id: row._id,
      type: row.type,
      peer: row.peer,
      payload: row.payload,
      createdAt: row.createdAt,
    }));
  },
});

/** Deletes signals older than an hour (plan/02); a full batch schedules the next one. */
export const cleanup = internalMutation({
  args: {},
  handler: async (ctx) => {
    const old = await ctx.db
      .query('signals')
      .withIndex('by_createdAt', (q) => q.lt('createdAt', Date.now() - HOUR_MS))
      .take(500);
    for (const row of old) await ctx.db.delete(row._id);
    if (old.length === 500) await ctx.scheduler.runAfter(0, internal.signals.cleanup, {});
    return old.length;
  },
});
