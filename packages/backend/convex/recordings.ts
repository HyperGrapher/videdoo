import { v } from 'convex/values';
import { mutation } from './_generated/server';
import { requireUser } from './lib/auth';
import { loadParticipant, windowOf } from './lib/callOps';
import { lessonError } from './lib/lessonOps';

/** Hours after the lesson's end that the recording has to be uploaded (plan/07, decision A1). */
const UPLOAD_DEADLINE_HOURS = 24;
/** A studio clock further off than this from the server's is not trusted for `startedAt`. */
const CLOCK_SLACK_MS = 5 * 60_000;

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
    const existing = await ctx.db
      .query('recordings')
      .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
      .unique();
    if (existing) {
      if (existing.startedAt === undefined)
        await ctx.db.patch(existing._id, { startedAt: trusted });
      return { startedAt: existing.startedAt ?? trusted };
    }
    await ctx.db.insert('recordings', {
      lessonId,
      teacherId: lesson.teacherId,
      studentId: lesson.studentId,
      status: 'pending',
      startedAt: trusted,
      dueAt: lesson.endsAt + UPLOAD_DEADLINE_HOURS * 3_600_000,
      late: false,
    });
    return { startedAt: trusted };
  },
});
