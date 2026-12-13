import { pendingReminders, type UpcomingLesson } from '@videdoo/shared';

export interface ReminderDeps {
  notify(reminder: { lessonId: string; studentName: string; startsAt: number }): void;
  enabled(): boolean;
  now?: () => number;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/** A timer farther away than this is set on the next update instead (and timers cap at ~24 days). */
const HORIZON_MS = 36 * 60 * 60 * 1000;

/**
 * Notifies the teacher shortly before each lesson. The renderer sends the lesson list whenever
 * it changes; every send replaces the timers. A lesson is announced once, even if the list is
 * sent again after the notification.
 */
export class ReminderScheduler {
  private timers: unknown[] = [];
  private lessons: UpcomingLesson[] = [];
  private announced = new Set<string>();

  constructor(private readonly deps: ReminderDeps) {}

  update(lessons: UpcomingLesson[]): void {
    this.lessons = lessons;
    this.schedule();
  }

  /** Called when the settings change (reminders turned on or off). */
  refresh(): void {
    this.schedule();
  }

  get upcoming(): readonly UpcomingLesson[] {
    return this.lessons;
  }

  dispose(): void {
    this.clear();
  }

  private clear(): void {
    const clear = this.deps.clearTimer ?? ((handle) => clearTimeout(handle as NodeJS.Timeout));
    for (const handle of this.timers) clear(handle);
    this.timers = [];
  }

  private schedule(): void {
    this.clear();
    if (!this.deps.enabled()) return;
    const now = (this.deps.now ?? Date.now)();
    const set = this.deps.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
    for (const reminder of pendingReminders(this.lessons, now)) {
      if (this.announced.has(reminder.lessonId)) continue;
      const wait = reminder.at - now;
      if (wait > HORIZON_MS) continue;
      this.timers.push(
        set(
          () => {
            this.announced.add(reminder.lessonId);
            if (this.deps.enabled()) this.deps.notify(reminder);
          },
          Math.max(0, wait),
        ),
      );
    }
  }
}
