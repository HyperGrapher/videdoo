import { v } from 'convex/values';
import { DAY_MS, splitLessonPrice } from '@videdoo/shared';
import type { Doc, Id } from './_generated/dataModel';
import { query, type QueryCtx } from './_generated/server';
import { requireRole } from './lib/auth';
import { getPolicy } from './lib/policy';

/** Server-side teacher check; teacher functions arrive with M4. */
export const access = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'teacher');
    return { ok: true as const, displayName: user.displayName };
  },
});

/** Lessons that never took place with the student: they do not count as "lessons with you". */
const NOT_TAUGHT = new Set([
  'requested',
  'declined',
  'expired',
  'cancelled_by_student',
  'cancelled_by_teacher',
]);
/** How late a side may join and still count as on time on the lessons list. */
export const LATE_AFTER_MS = 5 * 60 * 1000;
/** The window of the dashboard's "Recordings on time" tile. */
export const ON_TIME_DAYS = 90;
/** How many of the teacher's lessons `lessonDetails` covers: the same as `lessons.listTeaching`. */
const DETAILS_LIMIT = 100;

export type AttendanceSummary =
  'both' | 'student_late' | 'student_absent' | 'teacher_absent' | null;

/**
 * Who came, in one word for the lessons list (design spec §9.3): both joined, the student joined
 * late, or one side never came. Null before the lesson and for lessons that did not take place.
 */
export function attendanceSummary(
  lesson: Pick<Doc<'lessons'>, 'status' | 'startsAt' | 'endedAt'>,
  state: Doc<'lessonAttendance'>['state'] | undefined,
): AttendanceSummary {
  if (lesson.status === 'no_show_student') return 'student_absent';
  if (lesson.status === 'no_show_teacher') return 'teacher_absent';
  if (!state) return null;
  const student = state.student.joinedAt;
  const teacher = state.teacher.joinedAt;
  if (student === undefined && teacher === undefined) return null;
  if (student === undefined) return lesson.endedAt !== undefined ? 'student_absent' : null;
  if (teacher === undefined) return lesson.endedAt !== undefined ? 'teacher_absent' : null;
  return student > lesson.startsAt + LATE_AFTER_MS ? 'student_late' : 'both';
}

/**
 * What the teacher's request cards and lesson rows add to `lessons.listTeaching` (design spec §9.2,
 * §9.3), by lesson id: the student's time zone, when they joined and how many lessons they had with
 * this teacher before; the commission and what the teacher earns; attendance and the recording.
 * Only for the teacher's own lessons; the student's e-mail and other private fields stay out.
 */
export const lessonDetails = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'teacher');
    const lessons = await ctx.db
      .query('lessons')
      .withIndex('by_teacher_startsAt', (q) => q.eq('teacherId', user._id))
      .order('desc')
      .take(DETAILS_LIMIT);
    const policy = await getPolicy(ctx);
    const students = new Map<Id<'users'>, Promise<StudentInfo>>();
    const studentOf = (id: Id<'users'>) => {
      if (!students.has(id)) students.set(id, studentInfo(ctx, id, user._id));
      return students.get(id)!;
    };
    const out: Record<string, LessonDetail> = {};
    for (const lesson of lessons) {
      const student = await studentOf(lesson.studentId);
      const split = splitLessonPrice(lesson.priceCents, lesson.commissionRateBp, 0);
      out[lesson._id] = {
        studentTimeZone: student.timeZone,
        studentJoinedAt: student.joinedAt,
        studentLearning: student.learning,
        // Lessons taught before this one: "New student" when there are none.
        lessonsBefore: student.taughtStarts.filter((at) => at < lesson.startsAt).length,
        commissionRateBp: lesson.commissionRateBp,
        earnCents: split.teacherCents,
      };
    }
    return { holdbackBp: policy.holdbackBp, lessons: out };
  },
});

/**
 * Attendance and the recording of one of the teacher's lessons, for its row on the Lessons page.
 * Kept apart from `lessonDetails` on purpose: attendance pings and upload progress patch these
 * rows many times during a lesson, and each change should re-run only this small query, not the
 * list-wide one. Null for a lesson that is not the teacher's.
 */
export const lessonFacts = query({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const user = await requireRole(ctx, 'teacher');
    const lesson = await ctx.db.get(lessonId);
    if (!lesson || lesson.teacherId !== user._id) return null;
    const [attendance, recording] = await Promise.all([
      ctx.db
        .query('lessonAttendance')
        .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
        .unique(),
      ctx.db
        .query('recordings')
        .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
        .first(),
    ]);
    return {
      attendance: attendanceSummary(lesson, attendance?.state),
      recording: recording
        ? {
            status: recording.status,
            bytesUploaded: recording.bytesUploaded ?? 0,
            bytesTotal: recording.bytesTotal ?? null,
          }
        : null,
    };
  },
});

interface StudentInfo {
  timeZone: string;
  joinedAt: number;
  /** The languages on the student's learning profile (the request card's "also learning"). */
  learning: string[];
  taughtStarts: number[];
}

interface LessonDetail {
  studentTimeZone: string;
  studentJoinedAt: number;
  studentLearning: string[];
  lessonsBefore: number;
  commissionRateBp: number;
  earnCents: number;
}

async function studentInfo(
  ctx: QueryCtx,
  studentId: Id<'users'>,
  teacherId: Id<'users'>,
): Promise<StudentInfo> {
  const student = await ctx.db.get(studentId);
  const pair = await ctx.db
    .query('lessons')
    .withIndex('by_student_teacher', (q) => q.eq('studentId', studentId).eq('teacherId', teacherId))
    .take(200);
  return {
    timeZone: student?.timeZone ?? 'UTC',
    joinedAt: student?.createdAt ?? 0,
    learning: (student?.learning ?? []).map((entry) => entry.language),
    taughtStarts: pair.filter((row) => !NOT_TAUGHT.has(row.status)).map((row) => row.startsAt),
  };
}

/**
 * The dashboard's own facts (design spec §9.1): the setup checklist from existing data, the
 * instant-booking state and time zone, and recordings uploaded on time in the last 90 days.
 * Setup steps: a regular lesson price, weekly hours, a signed-in desktop app, a slide deck.
 */
export const dashboard = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'teacher');
    const profile = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();
    const [rule, desktop, deck] = await Promise.all([
      ctx.db
        .query('availabilityRules')
        .withIndex('by_teacher', (q) => q.eq('teacherId', user._id))
        .first(),
      ctx.db
        .query('desktopSessions')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .first(),
      ctx.db
        .query('slideDecks')
        .withIndex('by_teacher_createdAt', (q) => q.eq('teacherId', user._id))
        .first(),
    ]);
    const since = Date.now() - ON_TIME_DAYS * DAY_MS;
    let onTime = 0;
    let settled = 0;
    for (const status of ['ready', 'missed'] as const) {
      const rows = await ctx.db
        .query('recordings')
        .withIndex('by_teacher_status_dueAt', (q) =>
          q.eq('teacherId', user._id).eq('status', status).gte('dueAt', since),
        )
        .collect();
      for (const row of rows) {
        settled += 1;
        if (status === 'ready' && !row.late) onTime += 1;
      }
    }
    const prices = profile?.prices ?? {};
    return {
      profileId: profile?._id ?? null,
      timeZone: profile?.timeZone ?? user.timeZone,
      instantBooking: profile?.instantBooking ?? false,
      setup: {
        prices: Object.values(prices).some((cents) => typeof cents === 'number' && cents > 0),
        hours: rule !== null,
        desktopApp: desktop !== null,
        slides: deck !== null,
      },
      onTime: { onTime, settled, rate: settled === 0 ? null : onTime / settled },
    };
  },
});
