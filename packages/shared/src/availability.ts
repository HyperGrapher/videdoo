/**
 * Availability and free slots (plan/02 "Availability", plan/03 "Booking"). Pure functions: the
 * backend gathers the rows and passes them in. All times are UTC milliseconds; weekly rules are in
 * the teacher's own time zone, so they follow that zone's daylight saving changes.
 */

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** Slots start on multiples of this many minutes of the teacher's local clock (:00 and :30). */
export const SLOT_STEP_MINUTES = 30;

export interface AvailabilityRule {
  /** 0 = Sunday … 6 = Saturday, in the teacher's zone. */
  weekday: number;
  /** Minutes from local midnight. */
  startMinute: number;
  endMinute: number;
}

export interface AvailabilityException {
  startsAt: number;
  endsAt: number;
  kind: 'unavailable' | 'extra';
}

export interface Interval {
  startsAt: number;
  endsAt: number;
}

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** The wall-clock reading of a UTC instant in a zone. */
export function localParts(utcMs: number, timeZone: string): LocalParts {
  const parts = formatterFor(timeZone).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') % 24,
    minute: get('minute'),
  };
}

/** The offset of a zone from UTC at an instant, in minutes (Istanbul is +180). */
export function zoneOffsetMinutes(utcMs: number, timeZone: string): number {
  const p = localParts(utcMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((asUtc - Math.floor(utcMs / MINUTE_MS) * MINUTE_MS) / MINUTE_MS);
}

/**
 * The UTC instant of a wall-clock time in a zone. A time that does not exist (the hour skipped when
 * the clocks go forward) maps to the same minute after the jump; a time that happens twice (the
 * clocks go back) maps to its first occurrence.
 */
export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  minuteOfDay: number,
  timeZone: string,
): number {
  const wallAsUtc = Date.UTC(year, month - 1, day, 0, minuteOfDay);
  // Try the offsets in force a day either side of the wall time; the right one maps back to it.
  const candidates = new Set<number>();
  for (const probe of [wallAsUtc - DAY_MS, wallAsUtc, wallAsUtc + DAY_MS]) {
    candidates.add(zoneOffsetMinutes(probe, timeZone));
  }
  const valid: number[] = [];
  for (const offset of candidates) {
    const guess = wallAsUtc - offset * MINUTE_MS;
    if (zoneOffsetMinutes(guess, timeZone) === offset) valid.push(guess);
  }
  if (valid.length > 0) return Math.min(...valid);
  // A skipped wall time: use the offset from before the jump, which lands just after it.
  return wallAsUtc - Math.min(...candidates) * MINUTE_MS;
}

/** Day of week (0 = Sunday) of a calendar date. */
function weekdayOf(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/**
 * The weekly rules written out as UTC intervals between `fromMs` and `toMs`, day by day in the
 * teacher's zone, clipped to that range.
 */
export function expandRules(
  rules: AvailabilityRule[],
  timeZone: string,
  fromMs: number,
  toMs: number,
): Interval[] {
  const out: Interval[] = [];
  const start = localParts(fromMs - DAY_MS, timeZone);
  const cursor = new Date(Date.UTC(start.year, start.month - 1, start.day));
  const lastDay = toMs + DAY_MS;
  for (; ; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const year = cursor.getUTCFullYear();
    const month = cursor.getUTCMonth() + 1;
    const day = cursor.getUTCDate();
    if (Date.UTC(year, month - 1, day) > lastDay) break;
    const weekday = weekdayOf(year, month, day);
    for (const rule of rules) {
      if (rule.weekday !== weekday) continue;
      const startsAt = zonedTimeToUtc(year, month, day, rule.startMinute, timeZone);
      // An end of 1440 means midnight at the end of the day.
      const endsAt = zonedTimeToUtc(year, month, day, rule.endMinute, timeZone);
      if (endsAt <= fromMs || startsAt >= toMs || endsAt <= startsAt) continue;
      out.push({ startsAt: Math.max(startsAt, fromMs), endsAt: Math.min(endsAt, toMs) });
    }
  }
  return out;
}

/** Sorts intervals and joins the ones that touch or overlap. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter((interval) => interval.endsAt > interval.startsAt)
    .map((interval) => ({ ...interval }))
    .sort((a, b) => a.startsAt - b.startsAt);
  const merged: Interval[] = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (last && interval.startsAt <= last.endsAt)
      last.endsAt = Math.max(last.endsAt, interval.endsAt);
    else merged.push(interval);
  }
  return merged;
}

/** `intervals` with `holes` cut out of them. */
export function subtractIntervals(intervals: Interval[], holes: Interval[]): Interval[] {
  const cuts = mergeIntervals(holes);
  const out: Interval[] = [];
  for (const interval of mergeIntervals(intervals)) {
    let from = interval.startsAt;
    for (const cut of cuts) {
      if (cut.endsAt <= from) continue;
      if (cut.startsAt >= interval.endsAt) break;
      if (cut.startsAt > from) out.push({ startsAt: from, endsAt: cut.startsAt });
      from = Math.max(from, cut.endsAt);
    }
    if (from < interval.endsAt) out.push({ startsAt: from, endsAt: interval.endsAt });
  }
  return out;
}

export interface FreeSlotsInput {
  rules: AvailabilityRule[];
  exceptions: AvailabilityException[];
  /** Lessons that occupy the teacher (requested and confirmed ones). */
  busy: Interval[];
  /** The teacher's zone. */
  timeZone: string;
  fromMs: number;
  toMs: number;
  durationMin: number;
  now: number;
  minNoticeMinutes: number;
  bufferMinutes: number;
}

export interface Slot {
  startsAt: number;
  endsAt: number;
}

/**
 * Start times a student can book (plan/02): the weekly rules plus "extra" exceptions, minus
 * "unavailable" exceptions, minus existing lessons with the buffer on both sides, and nothing that
 * starts inside the minimum notice. A slot is `durationMin` long and starts on the half hour of
 * the teacher's own clock (`SLOT_STEP_MINUTES`).
 */
export function freeSlots(input: FreeSlotsInput): Slot[] {
  const { rules, exceptions, busy, timeZone, fromMs, toMs, durationMin, now } = input;
  const earliest = Math.max(fromMs, now + input.minNoticeMinutes * MINUTE_MS);
  if (earliest >= toMs) return [];

  const open = mergeIntervals([
    // Whole windows, not clipped to the range, so the 30-minute grid always starts at the window start.
    ...expandRules(rules, timeZone, fromMs - DAY_MS, toMs + DAY_MS),
    ...exceptions
      .filter((exception) => exception.kind === 'extra')
      .map(({ startsAt, endsAt }) => ({ startsAt, endsAt })),
  ]);
  const closed = [
    ...exceptions
      .filter((exception) => exception.kind === 'unavailable')
      .map(({ startsAt, endsAt }) => ({ startsAt, endsAt })),
    ...busy.map(({ startsAt, endsAt }) => ({
      startsAt: startsAt - input.bufferMinutes * MINUTE_MS,
      endsAt: endsAt + input.bufferMinutes * MINUTE_MS,
    })),
  ];

  const length = durationMin * MINUTE_MS;
  const step = SLOT_STEP_MINUTES * MINUTE_MS;
  // The grid is the teacher's own clock: starts at :00 and :30 local time, whatever the range asked
  // for and however the windows merge. (Zones with a 45-minute offset keep their local :00 and :30.)
  const gridShiftMs =
    (((-zoneOffsetMinutes(fromMs, timeZone) % SLOT_STEP_MINUTES) + SLOT_STEP_MINUTES) %
      SLOT_STEP_MINUTES) *
    MINUTE_MS;
  const slots: Slot[] = [];
  for (const window of subtractIntervals(open, closed)) {
    const from = Math.max(window.startsAt, earliest);
    let startsAt = Math.ceil((from - gridShiftMs) / step) * step + gridShiftMs;
    for (; startsAt + length <= window.endsAt && startsAt < toMs; startsAt += step) {
      slots.push({ startsAt, endsAt: startsAt + length });
    }
  }
  return slots;
}

/** Whether one slot is still free (the check `lessons.book` makes inside its mutation). */
export function isSlotFree(
  input: Omit<FreeSlotsInput, 'fromMs' | 'toMs' | 'durationMin'>,
  slot: Slot,
): boolean {
  return freeSlots({
    ...input,
    fromMs: slot.startsAt,
    toMs: slot.startsAt + 1,
    durationMin: Math.round((slot.endsAt - slot.startsAt) / MINUTE_MS),
  }).some((candidate) => candidate.startsAt === slot.startsAt);
}

export function validateRules(rules: AvailabilityRule[]): string | null {
  for (const rule of rules) {
    if (!Number.isInteger(rule.weekday) || rule.weekday < 0 || rule.weekday > 6) return 'weekday';
    if (!Number.isInteger(rule.startMinute) || !Number.isInteger(rule.endMinute)) return 'minutes';
    if (rule.startMinute < 0 || rule.endMinute > 1440 || rule.endMinute <= rule.startMinute) {
      return 'range';
    }
  }
  const byDay = new Map<number, AvailabilityRule[]>();
  for (const rule of rules) byDay.set(rule.weekday, [...(byDay.get(rule.weekday) ?? []), rule]);
  for (const dayRules of byDay.values()) {
    const sorted = [...dayRules].sort((a, b) => a.startMinute - b.startMinute);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i]!.startMinute < sorted[i - 1]!.endMinute) return 'overlap';
    }
  }
  return null;
}
