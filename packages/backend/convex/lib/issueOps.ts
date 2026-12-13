import type { IssueProposal } from '@videdoo/shared';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { completeLesson, splitLesson } from './completion';
import { endLessonWithRefund, lessonError, scheduleReminders } from './lessonOps';
import { notify } from './notify';
import { getPolicy } from './policy';
import { studentIsFree, teacherCanTake } from './schedule';

export interface Resolution {
  proposal: IssueProposal;
  partialPct?: number;
  rescheduleStartsAt?: number;
}

/**
 * Settles a lesson that is `in_issue` the way the proposal says (plan/03 "Issues"). The status and
 * the money change together, in the caller's mutation:
 * - `pay_teacher`: the teacher is paid as if the lesson had been confirmed.
 * - `full_refund`: the student gets everything back. If the problem was that the teacher did not
 *   come, it counts against the teacher's reliability.
 * - `partial_refund`: the student gets that share back and the teacher is paid for the rest.
 * - `reschedule`: the lesson goes back to `confirmed` at the new time and the escrow stays. It
 *   needs a free slot, and no recording that was already uploaded.
 */
export async function applyResolution(
  ctx: MutationCtx,
  lesson: Doc<'lessons'>,
  issue: Pick<Doc<'issues'>, 'reason'>,
  resolution: Resolution,
  actorId?: Id<'users'>,
) {
  switch (resolution.proposal) {
    case 'pay_teacher':
      await completeLesson(ctx, lesson, 'issue', { status: 'resolved', notifyTeacher: false });
      return;
    case 'full_refund':
      await endLessonWithRefund(ctx, lesson, 'resolved', { actorId, reason: 'issue' });
      await ctx.db.patch(lesson._id, {
        completedAt: Date.now(),
        completedBy: 'issue',
        autoConfirmAt: undefined,
        ...(issue.reason === 'teacher_absent' ? { teacherAbsent: true } : {}),
      });
      return;
    case 'partial_refund': {
      if (resolution.partialPct === undefined) throw lessonError('INVALID_ISSUE');
      await splitLesson(ctx, lesson, resolution.partialPct, {
        by: 'issue',
        actorId,
        reason: 'issue',
      });
      if (issue.reason === 'teacher_absent')
        await ctx.db.patch(lesson._id, { teacherAbsent: true });
      return;
    }
    case 'reschedule': {
      const startsAt = resolution.rescheduleStartsAt;
      if (startsAt === undefined) throw lessonError('INVALID_ISSUE');
      const now = Date.now();
      const slot = { startsAt, endsAt: startsAt + lesson.durationMin * 60_000 };
      if (slot.startsAt <= now) throw lessonError('SLOT_TAKEN');
      const profile = await ctx.db.get(lesson.teacherProfileId);
      if (!profile || !(await teacherCanTake(ctx, profile, now, slot, lesson._id, true))) {
        throw lessonError('SLOT_TAKEN');
      }
      if (!(await studentIsFree(ctx, lesson.studentId, slot, lesson._id))) {
        throw lessonError('STUDENT_BUSY');
      }
      const recording = await ctx.db
        .query('recordings')
        .withIndex('by_lesson', (q) => q.eq('lessonId', lesson._id))
        .unique();
      if (recording?.status === 'ready') throw lessonError('RECORDING_EXISTS');
      if (recording) await ctx.db.delete(recording._id);
      const attendance = await ctx.db
        .query('lessonAttendance')
        .withIndex('by_lesson', (q) => q.eq('lessonId', lesson._id))
        .unique();
      if (attendance) await ctx.db.delete(attendance._id);
      await ctx.db.patch(lesson._id, {
        ...slot,
        status: 'confirmed',
        endedAt: undefined,
        verified: undefined,
        autoConfirmAt: undefined,
        revision: (lesson.revision ?? 0) + 1,
      });
      const policy = await getPolicy(ctx);
      await scheduleReminders(ctx, { ...lesson, ...slot, status: 'confirmed' }, policy.booking);
      return;
    }
  }
}

/** Tells the person who did not decide that the issue is settled. */
export async function notifyResolved(
  ctx: MutationCtx,
  lesson: Doc<'lessons'>,
  except: Id<'users'> | undefined,
) {
  const [teacher, student] = await Promise.all([
    ctx.db.get(lesson.teacherId),
    ctx.db.get(lesson.studentId),
  ]);
  for (const [userId, other] of [
    [lesson.teacherId, student],
    [lesson.studentId, teacher],
  ] as const) {
    if (userId === except) continue;
    await notify(
      ctx,
      userId,
      'issue_resolved',
      { lessonId: lesson._id },
      { name: other?.displayName ?? '', startsAt: lesson.startsAt },
    );
  }
}
