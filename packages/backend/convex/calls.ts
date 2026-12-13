import { v } from 'convex/values';
import { callPhase } from '@videdoo/shared';
import { query } from './_generated/server';
import { requireUser } from './lib/auth';
import { loadParticipant, windowOf } from './lib/callOps';

/**
 * What the student room and the teacher studio need to know about a lesson: who is on the other
 * side, the room's window and the server's clock (the client keeps the offset from its first read
 * so the timer on both sides agrees, decision G1).
 */
export const roomState = query({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const user = await requireUser(ctx);
    const { lesson, side } = await loadParticipant(ctx, lessonId, user);
    const { window, policy } = await windowOf(ctx, lesson);
    const other = await ctx.db.get(side === 'teacher' ? lesson.studentId : lesson.teacherId);
    const now = Date.now();
    return {
      lessonId,
      side,
      status: lesson.status,
      startsAt: lesson.startsAt,
      endsAt: lesson.endsAt,
      durationMin: lesson.durationMin,
      language: lesson.language,
      otherName: other?.displayName ?? '',
      selfName: user.displayName,
      window,
      phase: callPhase(now, window),
      serverNow: now,
      endedAt: lesson.endedAt,
      verified: lesson.verified,
      timerNoticeMin: policy.call.timerNoticeMin,
      pingIntervalSec: policy.call.pingIntervalSec,
    };
  },
});
