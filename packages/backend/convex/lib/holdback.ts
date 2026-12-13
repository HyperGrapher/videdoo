import { accountKeys } from '@videdoo/shared';
import type { Doc } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { getBalanceCents, postTransaction } from './ledger';

/**
 * The recording holdback (plan/04 "Recording holdback"): at escrow release 5% of the price goes to
 * `holdback:<lessonId>` instead of the teacher's wallet. It is paid out when the recording is
 * `ready` on time, and kept by the platform when the deadline is missed or the upload is late.
 *
 * `settleHoldback` is the one place that decides. It is safe to call at any time and any number
 * of times: it does nothing until there is money in the holdback account and the recording's fate
 * is known, and each transaction has an idempotency key. The deadline job, the upload and the
 * escrow release (M13) all call it, so the order they happen in does not matter.
 */
export type HoldbackOutcome = 'none' | 'released' | 'penalized';

export async function settleHoldback(
  ctx: MutationCtx,
  lesson: Pick<Doc<'lessons'>, '_id' | 'teacherId'>,
  recording: Pick<Doc<'recordings'>, 'status' | 'late'> | null,
): Promise<HoldbackOutcome> {
  if (!recording) return 'none';
  const onTime = recording.status === 'ready' && !recording.late;
  const lost = recording.status === 'missed' || (recording.status === 'ready' && recording.late);
  if (!onTime && !lost) return 'none';

  const holdbackKey = accountKeys.holdback(lesson._id);
  const amount = await getBalanceCents(ctx, holdbackKey);
  if (amount <= 0) return 'none';

  if (onTime) {
    await postTransaction(ctx, {
      type: 'holdback_release',
      idempotencyKey: `holdback_release:${lesson._id}`,
      lessonId: lesson._id,
      entries: [
        { accountKey: holdbackKey, amountCents: -amount },
        { accountKey: accountKeys.teacherWallet(lesson.teacherId), amountCents: amount },
      ],
    });
    return 'released';
  }
  await postTransaction(ctx, {
    type: 'holdback_penalty',
    idempotencyKey: `holdback_penalty:${lesson._id}`,
    lessonId: lesson._id,
    entries: [
      { accountKey: holdbackKey, amountCents: -amount },
      { accountKey: accountKeys.platformRevenue, amountCents: amount },
    ],
  });
  return 'penalized';
}
