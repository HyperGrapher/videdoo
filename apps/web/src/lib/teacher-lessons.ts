import { dayNumberInZone } from '@videdoo/shared';
import { canJoin, type StudentLesson } from './student-lessons';

/**
 * The teacher's lessons as the dashboard, Requests and Lessons pages see them (design spec §9.1
 * to §9.3). Pure functions of the `lessons.listTeaching` rows and the time, tested without a
 * browser. The rows have the same shape as the student's.
 */
export type TeacherLesson = StudentLesson;
type LessonLike = Pick<TeacherLesson, 'status' | 'startsAt' | 'endsAt' | 'kind'> & {
  requestExpiresAt?: number;
  proposal?: { by: 'student' | 'teacher'; startsAt: number; expiresAt: number };
};

const HOUR = 3_600_000;
/** A request that lapses within this long is "expiring soon" (the Requests filter chip). */
export const EXPIRING_SOON_MS = 6 * HOUR;

export type TeacherTab = 'upcoming' | 'past' | 'cancelled';
export const TEACHER_TABS: readonly TeacherTab[] = ['upcoming', 'past', 'cancelled'];
const CANCELLED = new Set(['declined', 'expired', 'cancelled_by_student', 'cancelled_by_teacher']);

/** Which tab of the teacher's Lessons page a lesson is on; requests live on the Requests page. */
export function teacherTab(lesson: Pick<LessonLike, 'status' | 'endsAt'>, now: number) {
  if (lesson.status === 'requested') return null;
  if (CANCELLED.has(lesson.status)) return 'cancelled';
  if ((lesson.status === 'confirmed' || lesson.status === 'live') && lesson.endsAt > now)
    return 'upcoming';
  return 'past';
}

export function teacherLessonsInTab<T extends LessonLike>(
  lessons: T[],
  tab: TeacherTab,
  now: number,
) {
  const rows = lessons.filter((lesson) => teacherTab(lesson, now) === tab);
  return tab === 'upcoming'
    ? rows.sort((a, b) => a.startsAt - b.startsAt)
    : rows.sort((a, b) => b.startsAt - a.startsAt);
}

export function teacherTabCounts(lessons: LessonLike[], now: number): Record<TeacherTab, number> {
  const counts = { upcoming: 0, past: 0, cancelled: 0 };
  for (const lesson of lessons) {
    const tab = teacherTab(lesson, now);
    if (tab) counts[tab] += 1;
  }
  return counts;
}

/** Open requests that have not lapsed yet, the one that lapses first on top. */
export function openRequests<T extends LessonLike>(lessons: T[], now: number): T[] {
  return lessons
    .filter((l) => l.status === 'requested' && (l.requestExpiresAt ?? Infinity) > now)
    .sort((a, b) => (a.requestExpiresAt ?? Infinity) - (b.requestExpiresAt ?? Infinity));
}

/** The teacher suggested another time and waits for the student: not the teacher's move. */
export function waitsForStudent(lesson: LessonLike, now: number): boolean {
  return (
    lesson.proposal !== undefined &&
    lesson.proposal.by === 'teacher' &&
    lesson.proposal.expiresAt > now
  );
}

export type RequestFilter = 'all' | 'trials' | 'expiring';

export function filterRequests<T extends LessonLike>(
  requests: T[],
  filter: RequestFilter,
  now: number,
) {
  if (filter === 'trials') return requests.filter((l) => l.kind === 'trial');
  if (filter === 'expiring')
    return requests.filter((l) => (l.requestExpiresAt ?? Infinity) - now <= EXPIRING_SOON_MS);
  return requests;
}

/** Lessons the teacher teaches (or taught): confirmed and later, not cancelled or requested. */
function taught(lesson: Pick<LessonLike, 'status'>) {
  return lesson.status !== 'requested' && !CANCELLED.has(lesson.status);
}

/**
 * "Lessons this week" (Monday to Sunday on the teacher's calendar) and how many of them are today,
 * for the dashboard KPI tile.
 */
export function weekCounts(lessons: LessonLike[], now: number, timeZone: string) {
  const today = dayNumberInZone(now, timeZone);
  // Day 0 (1970-01-01) was a Thursday: Monday is (day + 3) % 7 === 0.
  const monday = today - ((today + 3) % 7);
  let week = 0;
  let todayCount = 0;
  for (const lesson of lessons) {
    if (!taught(lesson)) continue;
    const day = dayNumberInZone(lesson.startsAt, timeZone);
    if (day >= monday && day < monday + 7) week += 1;
    if (day === today) todayCount += 1;
  }
  return { week, today: todayCount };
}

/** Today's lessons on the teacher's calendar, in order (the dashboard's Today timeline). */
export function todaysLessons<T extends LessonLike>(lessons: T[], now: number, timeZone: string) {
  const today = dayNumberInZone(now, timeZone);
  return lessons
    .filter((l) => taught(l) && dayNumberInZone(l.startsAt, timeZone) === today)
    .sort((a, b) => a.startsAt - b.startsAt);
}

/** The next confirmed lesson after today, for "No lessons today" with the next date. */
export function nextLessonAfterToday<T extends LessonLike>(
  lessons: T[],
  now: number,
  timeZone: string,
) {
  const today = dayNumberInZone(now, timeZone);
  return (
    lessons
      .filter((l) => l.status === 'confirmed' && dayNumberInZone(l.startsAt, timeZone) > today)
      .sort((a, b) => a.startsAt - b.startsAt)[0] ?? null
  );
}

/** Lessons start in the desktop app; this link opens it on the lesson (apps/desktop deep links). */
export function desktopLessonLink(lessonId: string): string {
  return `videdoo://lesson/${lessonId}`;
}

/** Inside the start window: from 10 minutes before the start to the end plus the grace. */
export { canJoin as inStartWindow };
