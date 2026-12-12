/** Times are stored as UTC milliseconds and shown in the user's time zone (CLAUDE.md). */
export function formatDateTime(utcMs: number, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(utcMs));
}
