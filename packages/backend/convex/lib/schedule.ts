import {
  DAY_MS,
  OCCUPYING_STATUSES,
  freeSlots,
  isSlotFree,
  type FreeSlotsInput,
  type Interval,
  type Slot,
} from '@videdoo/shared';
import type { Doc, Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';

/**
 * Lessons of a person that overlap (or sit near) a range and still hold their time. A person can
 * both teach and learn, so lessons on either side count, whichever side is being booked.
 */
export async function occupiedIntervals(
  ctx: QueryCtx,
  userId: Id<'users'>,
  fromMs: number,
  toMs: number,
  exceptLessonId?: Id<'lessons'>,
): Promise<Interval[]> {
  // A lesson is at most 50 minutes long; widen the range by a day to catch every overlap.
  const lower = fromMs - DAY_MS;
  const teaching = await ctx.db
    .query('lessons')
    .withIndex('by_teacher_startsAt', (q) =>
      q
        .eq('teacherId', userId)
        .gte('startsAt', lower)
        .lt('startsAt', toMs + DAY_MS),
    )
    .collect();
  const learning = await ctx.db
    .query('lessons')
    .withIndex('by_student_startsAt', (q) =>
      q
        .eq('studentId', userId)
        .gte('startsAt', lower)
        .lt('startsAt', toMs + DAY_MS),
    )
    .collect();
  const seen = new Set<Id<'lessons'>>();
  return [...teaching, ...learning]
    .filter((lesson) => {
      if (seen.has(lesson._id)) return false;
      seen.add(lesson._id);
      return lesson._id !== exceptLessonId && OCCUPYING_STATUSES.includes(lesson.status);
    })
    .map((lesson) => ({ startsAt: lesson.startsAt, endsAt: lesson.endsAt }));
}

export type ScheduleInput = Omit<FreeSlotsInput, 'fromMs' | 'toMs' | 'durationMin'>;

/** Everything `freeSlots` needs about one teacher around a range. */
export async function loadSchedule(
  ctx: QueryCtx,
  profile: Doc<'teacherProfiles'>,
  now: number,
  fromMs: number,
  toMs: number,
  exceptLessonId?: Id<'lessons'>,
): Promise<ScheduleInput> {
  const rules = await ctx.db
    .query('availabilityRules')
    .withIndex('by_teacher', (q) => q.eq('teacherId', profile.userId))
    .collect();
  const exceptions = await ctx.db
    .query('availabilityExceptions')
    .withIndex('by_teacher_startsAt', (q) =>
      q
        .eq('teacherId', profile.userId)
        .gte('startsAt', fromMs - 2 * DAY_MS)
        .lt('startsAt', toMs + DAY_MS),
    )
    .collect();
  return {
    rules,
    exceptions,
    busy: await occupiedIntervals(ctx, profile.userId, fromMs, toMs, exceptLessonId),
    timeZone: profile.timeZone,
    now,
    minNoticeMinutes: profile.minNoticeMinutes,
    bufferMinutes: profile.bufferMinutes,
  };
}

export async function teacherFreeSlots(
  ctx: QueryCtx,
  profile: Doc<'teacherProfiles'>,
  now: number,
  fromMs: number,
  toMs: number,
  durationMin: number,
): Promise<Slot[]> {
  const schedule = await loadSchedule(ctx, profile, now, fromMs, toMs);
  return freeSlots({ ...schedule, fromMs, toMs, durationMin });
}

/** Whether a teacher can take a lesson at exactly this time (ignoring one lesson, when moving it). */
export async function teacherCanTake(
  ctx: QueryCtx,
  profile: Doc<'teacherProfiles'>,
  now: number,
  slot: Slot,
  exceptLessonId?: Id<'lessons'>,
  /** For an answer to a request or proposal made earlier: the notice rule was met back then. */
  skipNotice = false,
): Promise<boolean> {
  const schedule = await loadSchedule(
    ctx,
    profile,
    now,
    slot.startsAt,
    slot.endsAt,
    exceptLessonId,
  );
  return isSlotFree(skipNotice ? { ...schedule, minNoticeMinutes: 0 } : schedule, slot);
}

/** Whether the student is free: no other lesson of theirs overlaps the slot. */
export async function studentIsFree(
  ctx: QueryCtx,
  studentId: Id<'users'>,
  slot: Slot,
  exceptLessonId?: Id<'lessons'>,
): Promise<boolean> {
  const busy = await occupiedIntervals(ctx, studentId, slot.startsAt, slot.endsAt, exceptLessonId);
  return !busy.some((lesson) => slot.startsAt < lesson.endsAt && slot.endsAt > lesson.startsAt);
}
