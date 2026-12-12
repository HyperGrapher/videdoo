import { ConvexError } from 'convex/values';
import { accountKeys, type BookingPolicy, type LessonStatus, reminderTimes } from '@videdoo/shared';
import { internal } from '../_generated/api';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { postTransaction } from './ledger';
import { notify } from './notify';

export type LessonEndStatus = Extract<
  LessonStatus,
  'declined' | 'expired' | 'cancelled_by_student' | 'cancelled_by_teacher'
>;

/**
 * Ends a lesson that never took place and gives the escrowed money back (plan/03: decline, expire,
 * cancel). A lesson paid from a package returns its share to the package and frees the lesson.
 * One ledger transaction, in the same mutation as the status change.
 */
export async function endLessonWithRefund(
  ctx: MutationCtx,
  lesson: Doc<'lessons'>,
  status: LessonEndStatus,
  extra: {
    cancelledBy?: 'student' | 'teacher';
    reason?: string;
    actorId?: Id<'users'>;
  } = {},
) {
  const now = Date.now();
  const escrow = accountKeys.escrow(lesson._id);
  if (lesson.kind === 'package' && lesson.packageId) {
    const pkg = await ctx.db.get(lesson.packageId);
    await postTransaction(ctx, {
      type: 'escrow_refund',
      idempotencyKey: `escrow_refund:${lesson._id}`,
      lessonId: lesson._id,
      packageId: lesson.packageId,
      actorId: extra.actorId,
      reason: status,
      entries: [
        { accountKey: escrow, amountCents: -lesson.priceCents },
        { accountKey: accountKeys.package(lesson.packageId), amountCents: lesson.priceCents },
      ],
    });
    if (pkg) {
      await ctx.db.patch(pkg._id, {
        remainingCents: pkg.remainingCents + lesson.priceCents,
        lessonsUsed: Math.max(0, pkg.lessonsUsed - 1),
        status: pkg.status === 'used' ? 'active' : pkg.status,
      });
    }
  } else {
    await postTransaction(ctx, {
      type: 'escrow_refund',
      idempotencyKey: `escrow_refund:${lesson._id}`,
      lessonId: lesson._id,
      actorId: extra.actorId,
      reason: status,
      entries: [
        { accountKey: escrow, amountCents: -lesson.priceCents },
        { accountKey: accountKeys.studentWallet(lesson.studentId), amountCents: lesson.priceCents },
      ],
    });
  }
  await ctx.db.patch(lesson._id, {
    status,
    cancelledAt: now,
    cancelledBy: extra.cancelledBy,
    cancelReason: extra.reason,
    requestExpiresAt: undefined,
    proposal: undefined,
  });
}

/** In-app reminders before a lesson (plan/03; e-mail comes with M5). Stale ones check the start time. */
export async function scheduleReminders(
  ctx: MutationCtx,
  lesson: Doc<'lessons'>,
  policy: BookingPolicy,
) {
  for (const at of reminderTimes(lesson.startsAt, policy, Date.now())) {
    await ctx.scheduler.runAt(at, internal.lessons.sendReminder, {
      lessonId: lesson._id,
      forStartsAt: lesson.startsAt,
    });
  }
}

export function lessonError(code: string, detail?: string) {
  return new ConvexError({ code, ...(detail === undefined ? {} : { detail }) });
}

export { notify };
