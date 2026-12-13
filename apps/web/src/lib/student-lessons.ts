import type { api } from '@videdoo/backend/api';
import type { FunctionReturnType } from 'convex/server';
import { DEFAULT_CALL_POLICY, dayNumberInZone, hourInZone } from '@videdoo/shared';

/**
 * The student's lessons as the home and Lessons pages see them (design spec §8.1, §8.5). Pure
 * functions of the `lessons.listMine` rows and the time, so they are tested without a browser.
 */
export type StudentLesson = FunctionReturnType<typeof api.lessons.listMine>[number];
/** The fields these rules read, loose enough for test rows. */
type LessonLike = Pick<StudentLesson, 'status' | 'startsAt' | 'endsAt' | 'priceCents'> & {
  packageId?: string;
  proposal?: { by: 'student' | 'teacher'; startsAt: number; expiresAt: number };
  requestExpiresAt?: number;
  autoConfirmAt?: number;
};

const MINUTE = 60_000;

export type LessonTab = 'upcoming' | 'requests' | 'past' | 'cancelled';
export const LESSON_TABS: readonly LessonTab[] = ['upcoming', 'requests', 'past', 'cancelled'];

const CANCELLED = new Set(['declined', 'expired', 'cancelled_by_student', 'cancelled_by_teacher']);

/** Which tab of the Lessons page a lesson belongs to. */
export function lessonTab(lesson: Pick<LessonLike, 'status' | 'endsAt'>, now: number): LessonTab {
  if (lesson.status === 'requested') return 'requests';
  if (CANCELLED.has(lesson.status)) return 'cancelled';
  if ((lesson.status === 'confirmed' || lesson.status === 'live') && lesson.endsAt > now)
    return 'upcoming';
  return 'past';
}

/** The room is open from 10 minutes before the start until the end plus the grace (as today). */
export function joinOpensAt(lesson: Pick<LessonLike, 'startsAt'>): number {
  return lesson.startsAt - DEFAULT_CALL_POLICY.roomOpenMin * MINUTE;
}

export function canJoin(lesson: Pick<LessonLike, 'status' | 'startsAt' | 'endsAt'>, now: number) {
  return (
    (lesson.status === 'confirmed' || lesson.status === 'live') &&
    now >= joinOpensAt(lesson) &&
    now < lesson.endsAt + DEFAULT_CALL_POLICY.endGraceMin * MINUTE
  );
}

/** Lessons of a tab in the order the page lists them: upcoming and requests soonest first. */
export function lessonsInTab<T extends LessonLike>(lessons: T[], tab: LessonTab, now: number): T[] {
  const rows = lessons.filter((lesson) => lessonTab(lesson, now) === tab);
  return tab === 'upcoming' || tab === 'requests'
    ? rows.sort((a, b) => a.startsAt - b.startsAt)
    : rows.sort((a, b) => b.startsAt - a.startsAt);
}

export function tabCounts(lessons: LessonLike[], now: number): Record<LessonTab, number> {
  const counts = { upcoming: 0, requests: 0, past: 0, cancelled: 0 };
  for (const lesson of lessons) counts[lessonTab(lesson, now)] += 1;
  return counts;
}

/**
 * The lesson for the home page's hero: the next confirmed or live one that has not ended, when it
 * starts today or tomorrow on the student's calendar.
 */
export function nextLesson<T extends LessonLike>(
  lessons: T[],
  now: number,
  timeZone: string,
): T | null {
  const next = lessons
    .filter((l) => (l.status === 'confirmed' || l.status === 'live') && l.endsAt > now)
    .sort((a, b) => a.startsAt - b.startsAt)[0];
  if (!next) return null;
  const days = dayNumberInZone(next.startsAt, timeZone) - dayNumberInZone(now, timeZone);
  return days <= 1 ? next : null;
}

/** "today", "tomorrow" or null (another day) for an instant, on the student's calendar. */
export function relativeDay(utcMs: number, now: number, timeZone: string) {
  const days = dayNumberInZone(utcMs, timeZone) - dayNumberInZone(now, timeZone);
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday' : null;
}

/** Rows grouped by local calendar day, in the order given. */
export function groupByDay<T extends Pick<LessonLike, 'startsAt'>>(rows: T[], timeZone: string) {
  const groups: { day: number; startsAt: number; rows: T[] }[] = [];
  for (const row of rows) {
    const day = dayNumberInZone(row.startsAt, timeZone);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.rows.push(row);
    else groups.push({ day, startsAt: row.startsAt, rows: [row] });
  }
  return groups;
}

/**
 * Credits held for booked lessons: what the student paid for requests and lessons that are not
 * over yet. Package lessons were paid with the package and are not counted.
 */
export function heldCents(lessons: LessonLike[]): number {
  return lessons
    .filter(
      (l) =>
        l.packageId === undefined &&
        (l.status === 'requested' ||
          l.status === 'confirmed' ||
          l.status === 'live' ||
          l.status === 'awaiting_confirmation' ||
          l.status === 'in_issue'),
    )
    .reduce((sum, l) => sum + l.priceCents, 0);
}

/** Morning from 05:00, afternoon from 12:00, evening from 18:00, on the student's clock. */
export function greetingKey(now: number, timeZone: string): 'morning' | 'afternoon' | 'evening' {
  const hour = hourInZone(now, timeZone);
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  return 'evening';
}

// --- Needs your attention (spec §8.1) ---

export type AttentionKind = 'confirm' | 'proposal' | 'request' | 'issue' | 'recording' | 'package';

export interface AttentionEntry<L> {
  kind: AttentionKind;
  /** Stable key for the list. */
  key: string;
  /** When it stops being possible or happens by itself; null sorts last. */
  deadline: number | null;
  lesson?: L;
  packageId?: string;
}

export interface RecentRecording {
  lessonId: string;
  state: string;
  expiresAt: number | null;
}

export interface PackageLike {
  _id: string;
  status: string;
  lessonsLeft: number;
  expiry: number;
}

/** Packages that end within this many days are listed. */
export const PACKAGE_WARNING_DAYS = 14;

/**
 * What needs the student, built on the client from the lessons, the recent recordings and the
 * packages, soonest deadline first.
 */
export function attentionEntries<L extends LessonLike & { _id: string }>(
  lessons: L[],
  recordings: RecentRecording[],
  packages: PackageLike[],
  now: number,
): AttentionEntry<L>[] {
  const out: AttentionEntry<L>[] = [];
  const byId = new Map(lessons.map((l) => [l._id, l]));
  for (const lesson of lessons) {
    if (lesson.status === 'awaiting_confirmation') {
      out.push({
        kind: 'confirm',
        key: `confirm-${lesson._id}`,
        deadline: lesson.autoConfirmAt ?? null,
        lesson,
      });
    } else if (lesson.status === 'requested') {
      const proposal = lesson.proposal && lesson.proposal.expiresAt > now ? lesson.proposal : null;
      if (proposal && proposal.by === 'teacher') {
        out.push({
          kind: 'proposal',
          key: `proposal-${lesson._id}`,
          deadline: proposal.expiresAt,
          lesson,
        });
      } else {
        out.push({
          kind: 'request',
          key: `request-${lesson._id}`,
          deadline: lesson.requestExpiresAt ?? null,
          lesson,
        });
      }
    } else if (lesson.status === 'confirmed' && lesson.proposal?.by === 'teacher') {
      if (lesson.proposal.expiresAt > now) {
        out.push({
          kind: 'proposal',
          key: `proposal-${lesson._id}`,
          deadline: lesson.proposal.expiresAt,
          lesson,
        });
      }
    } else if (lesson.status === 'in_issue') {
      out.push({ kind: 'issue', key: `issue-${lesson._id}`, deadline: null, lesson });
    }
  }
  for (const recording of recordings) {
    const lesson = byId.get(recording.lessonId);
    if (recording.state !== 'ready' || !lesson || recording.expiresAt === null) continue;
    if (recording.expiresAt <= now) continue;
    out.push({
      kind: 'recording',
      key: `recording-${recording.lessonId}`,
      deadline: recording.expiresAt,
      lesson,
    });
  }
  for (const pkg of packages) {
    if (pkg.status !== 'active' || pkg.lessonsLeft <= 0) continue;
    if (pkg.expiry - now > PACKAGE_WARNING_DAYS * 24 * 60 * MINUTE) continue;
    out.push({
      kind: 'package',
      key: `package-${pkg._id}`,
      deadline: pkg.expiry,
      packageId: pkg._id,
    });
  }
  return out.sort((a, b) => (a.deadline ?? Infinity) - (b.deadline ?? Infinity));
}
