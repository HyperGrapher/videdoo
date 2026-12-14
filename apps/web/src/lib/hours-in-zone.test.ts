import { describe, expect, it } from 'vitest';
import { hoursInWindow, splitByDay } from './hours-in-zone';

const MON = Date.UTC(2030, 0, 7); // a Monday
const DAY = 24 * 60 * 60 * 1000;
const monday = { weekday: 1, startMinute: 9 * 60, endMinute: 12 * 60 };

describe('hoursInWindow', () => {
  it('draws the weekly rules in the zone they were written in', () => {
    const open = hoursInWindow([monday], [], 'UTC', MON, MON + 7 * DAY);
    expect(open).toEqual([{ start: MON + 9 * 3_600_000, end: MON + 12 * 3_600_000 }]);
  });

  it('shows them shifted for a viewer in another zone', () => {
    const open = hoursInWindow([monday], [], 'Europe/Istanbul', MON, MON + 7 * DAY);
    // 09:00 in Istanbul (UTC+3) is 06:00 UTC, which is 07:00 in Berlin (UTC+1).
    const [day] = splitByDay(open, 'Europe/Berlin', MON - 3_600_000, 1);
    expect(day?.ranges).toEqual([{ startMinute: 7 * 60, endMinute: 10 * 60 }]);
  });

  it('removes days off and adds extra hours', () => {
    const open = hoursInWindow(
      [monday],
      [
        { kind: 'unavailable', startsAt: MON + 10 * 3_600_000, endsAt: MON + 11 * 3_600_000 },
        { kind: 'extra', startsAt: MON + 15 * 3_600_000, endsAt: MON + 16 * 3_600_000 },
      ],
      'UTC',
      MON,
      MON + 7 * DAY,
    );
    expect(open.map((i) => [(i.start - MON) / 3_600_000, (i.end - MON) / 3_600_000])).toEqual([
      [9, 10],
      [11, 12],
      [15, 16],
    ]);
  });

  it('splits a range across midnight into two days', () => {
    const late = { weekday: 1, startMinute: 22 * 60, endMinute: 1440 };
    const open = hoursInWindow([late], [], 'Europe/Istanbul', MON, MON + 7 * DAY);
    // 22:00 to midnight in Istanbul = 19:00 to 21:00 UTC; in Los Angeles it is the day before.
    const days = splitByDay(open, 'America/Los_Angeles', MON + 8 * 3_600_000, 2);
    expect(days.map((d) => d.ranges)).toEqual([[{ startMinute: 11 * 60, endMinute: 13 * 60 }], []]);
  });
});
