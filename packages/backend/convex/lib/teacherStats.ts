import { DAY_MS, evaluateReliability, type PolicySettings } from '@videdoo/shared';
import type { Doc } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { onTimeUploadRate } from './recordingOps';
import { isListed } from './teachers';

/** Statuses a lesson has once the teacher accepted it: what counts as a booking in the window. */
const BOOKED = new Set<Doc<'lessons'>['status']>([
  'confirmed',
  'live',
  'awaiting_confirmation',
  'completed',
  'no_show_student',
  'no_show_teacher',
  'in_issue',
  'resolved',
  'cancelled_by_teacher',
]);
/** Lessons that took place (or should have): the base of the attendance rate. */
const HELD = new Set<Doc<'lessons'>['status']>([
  'awaiting_confirmation',
  'completed',
  'no_show_student',
  'no_show_teacher',
  'in_issue',
  'resolved',
]);

/**
 * Recomputes one teacher's public numbers and the reliability check (plan/03 "Teacher reliability"):
 * bookings, teacher cancellations, absences and short-notice reschedules over the last
 * `windowDays`, hidden from search while over a threshold and listed again when the numbers recover.
 * Existing students can still book a hidden teacher (`lessons.book` checks `visible` only).
 */
export async function refreshTeacherStats(
  ctx: MutationCtx,
  profile: Doc<'teacherProfiles'>,
  policy: PolicySettings,
  now: number,
): Promise<void> {
  const lessons = await ctx.db
    .query('lessons')
    .withIndex('by_teacher_startsAt', (q) => q.eq('teacherId', profile.userId))
    .collect();
  const windowStart = now - policy.reliability.windowDays * DAY_MS;

  let bookings = 0;
  let absences = 0;
  let cancellations = 0;
  let shortReschedules = 0;
  let held = 0;
  let attended = 0;
  let taught = 0;
  const students = new Set<string>();
  for (const lesson of lessons) {
    const given =
      (lesson.status === 'completed' || lesson.status === 'resolved') && !lesson.teacherAbsent;
    if (given) {
      taught += 1;
      students.add(lesson.studentId);
    }
    if (lesson.startsAt < windowStart) continue;
    if (BOOKED.has(lesson.status)) bookings += 1;
    if (lesson.status === 'cancelled_by_teacher') cancellations += 1;
    if (lesson.teacherAbsent) absences += 1;
    shortReschedules += lesson.teacherShortReschedules ?? 0;
    if (HELD.has(lesson.status)) {
      held += 1;
      if (!lesson.teacherAbsent) attended += 1;
    }
  }

  const ratings = await ctx.db
    .query('lessonRatings')
    .withIndex('by_teacher_createdAt', (q) => q.eq('teacherId', profile.userId))
    .collect();
  const ratingCount = ratings.length;
  const ratingAvg =
    ratingCount === 0 ? 0 : ratings.reduce((sum, row) => sum + row.stars, 0) / ratingCount;
  const uploads = await onTimeUploadRate(ctx, profile.userId);

  const verdict = evaluateReliability(
    { bookings, absences, cancellations, shortReschedules },
    policy.reliability,
  );
  const hiddenByReliability = verdict.hidden;
  await ctx.db.patch(profile._id, {
    hiddenByReliability,
    reliability: {
      checkedAt: now,
      bookings,
      absences,
      cancellations,
      shortReschedules,
      failing: verdict.failing,
    },
    listed: isListed({ ...profile, hiddenByReliability }),
    stats: {
      ...profile.stats,
      lessonsTaught: taught,
      students: students.size,
      ratingAvg: Math.round(ratingAvg * 100) / 100,
      ratingCount,
      attendanceRate: held === 0 ? 1 : attended / held,
      cancellationRate: bookings === 0 ? 0 : cancellations / bookings,
      onTimeUploadRate: uploads.rate ?? 1,
    },
  });
}
