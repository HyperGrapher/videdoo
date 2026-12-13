import type { UpcomingLesson } from './desktop-bridge';
import { MINUTE_MS } from './availability';

export interface Reminder {
  lessonId: string;
  studentName: string;
  startsAt: number;
  /** UTC ms when the notification is due. */
  at: number;
}

/** Minutes before a lesson that the tray notifies (the room opens 10 minutes before the start). */
export const REMINDER_LEAD_MIN = 10;

/** The reminders still to come, soonest first. A lesson that has started or ended gets none. */
export function pendingReminders(
  lessons: readonly UpcomingLesson[],
  now: number,
  leadMin = REMINDER_LEAD_MIN,
): Reminder[] {
  const seen = new Set<string>();
  const reminders: Reminder[] = [];
  for (const lesson of lessons) {
    if (seen.has(lesson.lessonId)) continue;
    seen.add(lesson.lessonId);
    if (lesson.endsAt <= now || lesson.startsAt <= now) continue;
    const at = Math.max(now, lesson.startsAt - leadMin * MINUTE_MS);
    reminders.push({
      lessonId: lesson.lessonId,
      studentName: lesson.studentName,
      startsAt: lesson.startsAt,
      at,
    });
  }
  return reminders.sort((a, b) => a.at - b.at || a.startsAt - b.startsAt);
}

/** The next lesson that has not ended: the one in progress, else the soonest to come. */
export function nextLesson(lessons: readonly UpcomingLesson[], now: number): UpcomingLesson | null {
  const open = lessons.filter((lesson) => lesson.endsAt > now);
  open.sort((a, b) => a.startsAt - b.startsAt);
  return open[0] ?? null;
}
