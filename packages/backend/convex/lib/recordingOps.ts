import { HOUR_MS } from '@videdoo/shared';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';

/** Hours after the lesson's end that the recording has to be uploaded (plan/07, decision A1). */
export const UPLOAD_DEADLINE_HOURS = 24;
/** The reminders to the teacher, in hours before the deadline (plan/07 "Deadline and penalty"). */
export const REMINDER_HOURS = [12, 2] as const;
/** How long a ready recording stays before it is deleted (plan/07 "Retention", M12). */
export const RETENTION_DAYS = 7;

export function dueAtFor(lesson: Pick<Doc<'lessons'>, 'endsAt'>): number {
  return lesson.endsAt + UPLOAD_DEADLINE_HOURS * HOUR_MS;
}

export async function recordingOf(
  ctx: QueryCtx,
  lessonId: Id<'lessons'>,
): Promise<Doc<'recordings'> | null> {
  return await ctx.db
    .query('recordings')
    .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
    .unique();
}

/**
 * The lesson's recording row, created when it is missing. The studio creates it at the first
 * recorded frame (`recordings.markStarted`); the lesson's end creates it for a lesson the teacher
 * held without one, so that the deadline and the holdback have something to act on.
 */
export async function ensureRecording(
  ctx: MutationCtx,
  lesson: Doc<'lessons'>,
  startedAt?: number,
): Promise<Doc<'recordings'>> {
  const existing = await recordingOf(ctx, lesson._id);
  if (existing) return existing;
  const id = await ctx.db.insert('recordings', {
    lessonId: lesson._id,
    teacherId: lesson.teacherId,
    studentId: lesson.studentId,
    status: 'pending',
    ...(startedAt === undefined ? {} : { startedAt }),
    dueAt: dueAtFor(lesson),
    late: false,
  });
  return (await ctx.db.get(id))!;
}

/**
 * How reliably a teacher uploads on time: recordings that were ready by the deadline over all that
 * are settled (ready or missed). `null` while there is nothing to judge (plan/04, M13 reliability).
 */
export async function onTimeUploadRate(
  ctx: QueryCtx,
  teacherId: Id<'users'>,
): Promise<{ onTime: number; settled: number; rate: number | null }> {
  let onTime = 0;
  let settled = 0;
  for (const status of ['ready', 'missed'] as const) {
    const rows = await ctx.db
      .query('recordings')
      .withIndex('by_teacher_status', (q) => q.eq('teacherId', teacherId).eq('status', status))
      .collect();
    for (const row of rows) {
      settled += 1;
      if (status === 'ready' && !row.late) onTime += 1;
    }
  }
  return { onTime, settled, rate: settled === 0 ? null : onTime / settled };
}
