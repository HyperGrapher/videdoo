/** Messaging rules shared by the web app and the backend (plan/08 "Messaging"). */

export const MESSAGE_MAX_CHARS = 2000;
/** A sender may post this many messages per minute across all conversations. */
export const MESSAGES_PER_MINUTE = 20;
/** One person's messages per minute across all their conversations. */
export const MESSAGES_PER_MINUTE_TOTAL = 30;
/** New conversations one person may start per day with people they share no lesson with. */
export const NEW_CONVERSATIONS_PER_DAY = 10;
/** An unread message gets an e-mail digest after this long (plan/08 "Notifications"). */
export const MESSAGE_DIGEST_DELAY_MS = 10 * 60_000;

export const REPORT_CONTEXTS = ['message', 'review', 'lesson'] as const;
export type ReportContext = (typeof REPORT_CONTEXTS)[number];

export const REPORT_STATUSES = ['open', 'actioned', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
export const REPORT_NOTE_MAX_CHARS = 1000;

/**
 * Reminder e-mails go out 24 h and 1 h before a lesson; the 10-minute reminder is in-app only
 * (plan/08 "Notifications").
 */
export const REMINDER_EMAIL_MINUTES: readonly number[] = [1440, 60];

/** The reminder slot a lead time belongs to, so a late job still counts as the 24 h, 1 h or 10 min one. */
export function reminderSlotMinutes(leadMs: number): 1440 | 60 | 10 {
  const minutes = leadMs / 60_000;
  if (minutes >= 12 * 60) return 1440;
  if (minutes >= 30) return 60;
  return 10;
}
