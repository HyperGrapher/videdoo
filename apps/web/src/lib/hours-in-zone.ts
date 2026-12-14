import { DAY_MS, localParts, zonedTimeToUtc } from '@videdoo/shared';
import { addDays } from './zoned-days';

export interface WeeklyRule {
  weekday: number;
  startMinute: number;
  endMinute: number;
}
export interface HoursException {
  kind: 'unavailable' | 'extra';
  startsAt: number;
  endsAt: number;
}
export interface Interval {
  start: number;
  end: number;
}

/** Sorted, with overlapping and touching intervals joined. */
function merge(list: Interval[]): Interval[] {
  const sorted = list.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const item of sorted) {
    const last = out[out.length - 1];
    if (last && item.start <= last.end) last.end = Math.max(last.end, item.end);
    else out.push({ ...item });
  }
  return out;
}

function subtract(list: Interval[], cut: Interval): Interval[] {
  const out: Interval[] = [];
  for (const item of list) {
    if (cut.end <= item.start || cut.start >= item.end) out.push(item);
    else {
      if (cut.start > item.start) out.push({ start: item.start, end: cut.start });
      if (cut.end < item.end) out.push({ start: cut.end, end: item.end });
    }
  }
  return out;
}

/**
 * The teacher's open hours inside a UTC window: the weekly rules (written in `ruleZone`), plus
 * extra hours, minus days off. It is the same picture the booking page starts from, before
 * minimum notice, buffers and lessons already booked.
 */
export function hoursInWindow(
  rules: WeeklyRule[],
  exceptions: HoursException[],
  ruleZone: string,
  fromMs: number,
  toMs: number,
): Interval[] {
  const first = localParts(fromMs - DAY_MS, ruleZone);
  const last = localParts(toMs + DAY_MS, ruleZone);
  const lastDay = Date.UTC(last.year, last.month - 1, last.day);
  const open: Interval[] = [];
  for (let day = Date.UTC(first.year, first.month - 1, first.day); day <= lastDay; day += DAY_MS) {
    const date = new Date(day);
    const [y, m, d] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
    for (const rule of rules) {
      if (rule.weekday !== date.getUTCDay()) continue;
      open.push({
        start: zonedTimeToUtc(y, m, d, rule.startMinute, ruleZone),
        end: zonedTimeToUtc(y, m, d, rule.endMinute, ruleZone),
      });
    }
  }
  for (const e of exceptions) {
    if (e.kind === 'extra') open.push({ start: e.startsAt, end: e.endsAt });
  }
  let result = merge(open);
  for (const e of exceptions) {
    if (e.kind === 'unavailable') result = subtract(result, { start: e.startsAt, end: e.endsAt });
  }
  return merge(result)
    .map((i) => ({ start: Math.max(i.start, fromMs), end: Math.min(i.end, toMs) }))
    .filter((i) => i.end > i.start);
}

/**
 * Cuts UTC intervals into the calendar days of `viewZone`, from the day of `fromMs`: for each of
 * `days` days, the ranges as minutes since that day's midnight there.
 */
export function splitByDay(
  intervals: Interval[],
  viewZone: string,
  firstDayStart: number,
  days: number,
): { dayStart: number; ranges: { startMinute: number; endMinute: number }[] }[] {
  return Array.from({ length: days }, (_, index) => {
    const dayStart = addDays(firstDayStart, index, viewZone);
    const dayEnd = addDays(firstDayStart, index + 1, viewZone);
    const ranges = intervals
      .map((i) => ({ start: Math.max(i.start, dayStart), end: Math.min(i.end, dayEnd) }))
      .filter((i) => i.end > i.start)
      .map((i) => ({
        startMinute: Math.round((i.start - dayStart) / 60_000),
        endMinute: Math.round((i.end - dayStart) / 60_000),
      }));
    return { dayStart, ranges };
  });
}
