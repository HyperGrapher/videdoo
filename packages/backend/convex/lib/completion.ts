import { ConvexError } from 'convex/values';
import { accountKeys, splitIssueRefund, splitLessonPrice } from '@videdoo/shared';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { settleHoldback } from './holdback';
import { endLessonWithRefund } from './lessonOps';
import { postTransaction } from './ledger';
import { notify } from './notify';
import { getPolicy } from './policy';
import { ensureRecording } from './recordingOps';
import { markFirstPaidLesson } from '../messages';

export type CompletedBy = 'student' | 'auto' | 'no_show' | 'issue';

/**
 * Moves `cents` out of the lesson's escrow the normal way (plan/04): commission to the platform,
 * the recording holdback to its own account, the rest to the teacher's wallet. One transaction
 * per lesson; the key makes a second call a no-op. Then the holdback is settled at once if the
 * recording's fate is already known (ready on time, or the deadline has passed).
 */
async function releaseCents(ctx: MutationCtx, lesson: Doc<'lessons'>, cents: number) {
  const policy = await getPolicy(ctx);
  const split = splitLessonPrice(cents, lesson.commissionRateBp, policy.holdbackBp);
  const entries = [
    { accountKey: accountKeys.escrow(lesson._id), amountCents: -cents },
    { accountKey: accountKeys.teacherWallet(lesson.teacherId), amountCents: split.teacherCents },
    { accountKey: accountKeys.holdback(lesson._id), amountCents: split.holdbackCents },
    { accountKey: accountKeys.platformRevenue, amountCents: split.commissionCents },
  ].filter((entry) => entry.amountCents !== 0);
  if (entries.length > 1) {
    await postTransaction(ctx, {
      type: 'escrow_release',
      idempotencyKey: `escrow_release:${lesson._id}`,
      lessonId: lesson._id,
      entries,
    });
  }
  // The recording row decides the holdback: a lesson nobody recorded still has its deadline.
  const recording = await ensureRecording(ctx, lesson);
  await settleHoldback(ctx, lesson, recording);
  if (cents > 0) await markFirstPaidLesson(ctx, lesson.studentId, lesson.teacherId);
}

/**
 * The lesson is done and the teacher is paid: confirmed by the student, confirmed by the clock,
 * a student who did not come, or an issue settled in the teacher's favour (plan/03). Status and
 * money change together, in the caller's mutation.
 */
export async function completeLesson(
  ctx: MutationCtx,
  lesson: Doc<'lessons'>,
  by: CompletedBy,
  options: { status?: 'completed' | 'no_show_student' | 'resolved'; notifyTeacher?: boolean } = {},
) {
  const status = options.status ?? 'completed';
  await releaseCents(ctx, lesson, lesson.priceCents);
  await ctx.db.patch(lesson._id, {
    status,
    completedAt: Date.now(),
    completedBy: by,
    autoConfirmAt: undefined,
    revision: (lesson.revision ?? 0) + 1,
  });
  if (options.notifyTeacher !== false) {
    const student = await ctx.db.get(lesson.studentId);
    await notify(
      ctx,
      lesson.teacherId,
      'lesson_completed',
      { lessonId: lesson._id },
      { name: student?.displayName ?? '', startsAt: lesson.startsAt },
    );
  }
}

/**
 * An issue settled with a partial refund: the student gets `refundPct` of the price back
 * (`issue_split`), and the rest is released the normal way. A package lesson's refund goes to the
 * wallet, not back into the package.
 */
export async function splitLesson(
  ctx: MutationCtx,
  lesson: Doc<'lessons'>,
  refundPct: number,
  options: { by: CompletedBy; actorId?: Id<'users'>; reason?: string },
) {
  const { refundCents, remainingCents } = splitIssueRefund(lesson.priceCents, refundPct);
  await postTransaction(ctx, {
    type: 'issue_split',
    idempotencyKey: `issue_split:${lesson._id}`,
    lessonId: lesson._id,
    actorId: options.actorId,
    reason: options.reason,
    entries: [
      { accountKey: accountKeys.escrow(lesson._id), amountCents: -refundCents },
      { accountKey: accountKeys.studentWallet(lesson.studentId), amountCents: refundCents },
    ].filter((entry) => entry.amountCents !== 0),
  });
  await releaseCents(ctx, lesson, remainingCents);
  await ctx.db.patch(lesson._id, {
    status: 'resolved',
    completedAt: Date.now(),
    completedBy: options.by,
    autoConfirmAt: undefined,
    revision: (lesson.revision ?? 0) + 1,
  });
}

/** The teacher did not come: the student gets everything back and it counts against the teacher. */
export async function refundTeacherAbsence(
  ctx: MutationCtx,
  lesson: Doc<'lessons'>,
  actorId?: Id<'users'>,
) {
  await endLessonWithRefund(ctx, lesson, 'no_show_teacher', { actorId });
  await ctx.db.patch(lesson._id, { teacherAbsent: true, endedAt: Date.now() });
}

export function completionError(code: string) {
  return new ConvexError({ code });
}
