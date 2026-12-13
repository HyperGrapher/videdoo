import { v } from 'convex/values';
import { MINUTE_MS } from '@videdoo/shared';
import { mutation } from './_generated/server';
import { requireUser } from './lib/auth';
import { loadParticipant, recordPing, windowOf } from './lib/callOps';
import { attendanceEventTypeValidator } from './lib/validators';

/**
 * Attendance (plan/03 "Attendance and verification"). The room and the studio ping when the
 * connection becomes `connected` and every 30 s while it stays that way. Pings after the room
 * closed are ignored, and the part of a ping past `endsAt` never counts.
 */
export const ping = mutation({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const user = await requireUser(ctx);
    const { lesson, side } = await loadParticipant(ctx, lessonId, user);
    if (lesson.status !== 'live') return { counted: false };
    const now = Date.now();
    const { window } = await windowOf(ctx, lesson);
    if (now < window.opensAt || now >= window.closesAt) return { counted: false };
    await recordPing(ctx, lesson, side, now);
    return { counted: true };
  },
});

export const leave = mutation({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const user = await requireUser(ctx);
    const { lesson, side } = await loadParticipant(ctx, lessonId, user);
    if (lesson.status !== 'live') return;
    const now = Date.now();
    await recordPing(ctx, lesson, side, now, true);
    await ctx.db.insert('attendanceEvents', {
      lessonId,
      userId: user._id,
      type: 'leave',
      at: now,
    });
  },
});

/** Connection events a person can log per lesson and minute; a normal call logs a few in total. */
export const EVENTS_PER_MINUTE = 30;

/** Connection events kept as evidence for issues (decision G2). Over the limit they are dropped. */
export const logEvent = mutation({
  args: {
    lessonId: v.id('lessons'),
    type: attendanceEventTypeValidator,
  },
  handler: async (ctx, { lessonId, type }) => {
    const user = await requireUser(ctx);
    const { lesson } = await loadParticipant(ctx, lessonId, user);
    if (lesson.status !== 'live') return;
    const now = Date.now();
    const recent = await ctx.db
      .query('attendanceEvents')
      .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId).gte('at', now - MINUTE_MS))
      .filter((q) => q.eq(q.field('userId'), user._id))
      .take(EVENTS_PER_MINUTE);
    if (recent.length >= EVENTS_PER_MINUTE) return;
    await ctx.db.insert('attendanceEvents', { lessonId, userId: user._id, type, at: now });
  },
});
