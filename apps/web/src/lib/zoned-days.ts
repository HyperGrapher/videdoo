import { localParts, zonedTimeToUtc } from '@videdoo/shared';

/** The UTC instant at which `utcMs`'s calendar day starts in a zone. */
export function startOfDay(utcMs: number, timeZone: string): number {
  const p = localParts(utcMs, timeZone);
  return zonedTimeToUtc(p.year, p.month, p.day, 0, timeZone);
}

/** The start of the day `days` after (or before) the day of `utcMs`, in a zone. */
export function addDays(utcMs: number, days: number, timeZone: string): number {
  const p = localParts(utcMs, timeZone);
  const moved = new Date(Date.UTC(p.year, p.month - 1, p.day + days));
  return zonedTimeToUtc(
    moved.getUTCFullYear(),
    moved.getUTCMonth() + 1,
    moved.getUTCDate(),
    0,
    timeZone,
  );
}

export type DayPart = 'morning' | 'afternoon' | 'evening';

/** Morning until 12:00, afternoon until 18:00, evening after, by the clock in the zone. */
export function dayPart(utcMs: number, timeZone: string): DayPart {
  const hour = localParts(utcMs, timeZone).hour;
  return hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
}
