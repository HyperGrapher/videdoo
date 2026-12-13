/** Times are stored as UTC milliseconds and shown in the user's time zone (CLAUDE.md). */
export function formatDateTime(utcMs: number, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(utcMs));
}

/** "Tue, Dec 15" in the given zone. */
export function formatDayShort(utcMs: number, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone,
  }).format(new Date(utcMs));
}

/** "19:00" (or "7:00 PM" where the locale uses a 12-hour clock) in the given zone. */
export function formatTimeShort(utcMs: number, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone }).format(new Date(utcMs));
}

/** True when the two zones show the same date and time at this moment (same UTC offset now). */
export function sameWallClock(utcMs: number, zoneA: string, zoneB: string): boolean {
  if (zoneA === zoneB) return true;
  const parts = (timeZone: string) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(utcMs));
  return parts(zoneA) === parts(zoneB);
}
