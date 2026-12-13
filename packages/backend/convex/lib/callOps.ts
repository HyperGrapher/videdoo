import {
  applyPing,
  callWindow,
  emptyAttendance,
  type AttendanceState,
  type CallWindow,
  type LessonSide,
} from '@videdoo/shared';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { lessonError } from './lessonOps';
import { getPolicy } from './policy';

/** Loads a lesson for one of its two people; anyone else gets FORBIDDEN. */
export async function loadParticipant(
  ctx: QueryCtx,
  lessonId: Id<'lessons'>,
  user: Doc<'users'>,
): Promise<{ lesson: Doc<'lessons'>; side: LessonSide }> {
  const lesson = await ctx.db.get(lessonId);
  if (!lesson) throw lessonError('NOT_FOUND');
  if (lesson.teacherId === user._id) return { lesson, side: 'teacher' };
  if (lesson.studentId === user._id) return { lesson, side: 'student' };
  throw lessonError('FORBIDDEN');
}

/** The room's time window for a lesson: the policy numbers and the teacher's buffer. */
export async function windowOf(
  ctx: QueryCtx,
  lesson: Doc<'lessons'>,
): Promise<{ window: CallWindow; policy: Awaited<ReturnType<typeof getPolicy>> }> {
  const [policy, profile] = await Promise.all([
    getPolicy(ctx),
    ctx.db.get(lesson.teacherProfileId),
  ]);
  return {
    policy,
    window: callWindow(lesson, policy.call, profile?.bufferMinutes ?? 0),
  };
}

/** Drops `undefined` fields, which Convex values cannot hold. */
export function compactAttendance(
  state: AttendanceState,
): NonNullable<Doc<'lessons'>['attendance']> {
  const side = (value: AttendanceState['teacher']) => ({
    connectedMs: value.connectedMs,
    ...(value.joinedAt === undefined ? {} : { joinedAt: value.joinedAt }),
    ...(value.segmentStart === undefined ? {} : { segmentStart: value.segmentStart }),
    ...(value.lastPingAt === undefined ? {} : { lastPingAt: value.lastPingAt }),
  });
  return {
    teacher: side(state.teacher),
    student: side(state.student),
    bothConnectedMs: state.bothConnectedMs,
  };
}

/** The lesson's attendance row, if any (a lesson that predates the table keeps it on the lesson). */
async function attendanceRow(ctx: QueryCtx, lessonId: Id<'lessons'>) {
  return await ctx.db
    .query('lessonAttendance')
    .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
    .unique();
}

export async function attendanceOf(
  ctx: QueryCtx,
  lesson: Doc<'lessons'>,
): Promise<AttendanceState> {
  const row = await attendanceRow(ctx, lesson._id);
  return row?.state ?? lesson.attendance ?? emptyAttendance();
}

/** Saves the attendance in its own row, so the lesson row changes only with its status. */
export async function saveAttendance(
  ctx: MutationCtx,
  lesson: Doc<'lessons'>,
  state: AttendanceState,
): Promise<void> {
  const value = compactAttendance(state);
  const row = await attendanceRow(ctx, lesson._id);
  if (row) await ctx.db.patch(row._id, { state: value });
  else await ctx.db.insert('lessonAttendance', { lessonId: lesson._id, state: value });
}

/** Folds one ping (or a leave) into the lesson's attendance (plan/03). */
export async function recordPing(
  ctx: MutationCtx,
  lesson: Doc<'lessons'>,
  side: LessonSide,
  now: number,
  ended = false,
): Promise<void> {
  const { policy } = await windowOf(ctx, lesson);
  const current = await attendanceOf(ctx, lesson);
  const next = applyPing(current, side, now, lesson, policy.call, ended);
  await saveAttendance(ctx, lesson, next);
}
