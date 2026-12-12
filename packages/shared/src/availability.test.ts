import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  HOUR_MS,
  MINUTE_MS,
  expandRules,
  freeSlots,
  isSlotFree,
  localParts,
  mergeIntervals,
  subtractIntervals,
  validateRules,
  zoneOffsetMinutes,
  zonedTimeToUtc,
  type FreeSlotsInput,
} from './availability';

const utc = (iso: string) => Date.parse(iso);

describe('zone helpers', () => {
  it('knows the offset of Istanbul (no daylight saving) and Berlin (with it)', () => {
    expect(zoneOffsetMinutes(utc('2026-01-15T12:00:00Z'), 'Europe/Istanbul')).toBe(180);
    expect(zoneOffsetMinutes(utc('2026-07-15T12:00:00Z'), 'Europe/Istanbul')).toBe(180);
    expect(zoneOffsetMinutes(utc('2026-01-15T12:00:00Z'), 'Europe/Berlin')).toBe(60);
    expect(zoneOffsetMinutes(utc('2026-07-15T12:00:00Z'), 'Europe/Berlin')).toBe(120);
    expect(zoneOffsetMinutes(utc('2026-01-15T12:00:00Z'), 'Asia/Kolkata')).toBe(330);
  });

  it('converts wall time to UTC either side of a daylight saving change', () => {
    // Berlin: clocks go forward on 2026-03-29 at 02:00 and back on 2026-10-25 at 03:00.
    expect(zonedTimeToUtc(2026, 3, 28, 10 * 60, 'Europe/Berlin')).toBe(utc('2026-03-28T09:00:00Z'));
    expect(zonedTimeToUtc(2026, 3, 29, 10 * 60, 'Europe/Berlin')).toBe(utc('2026-03-29T08:00:00Z'));
    expect(zonedTimeToUtc(2026, 10, 24, 10 * 60, 'Europe/Berlin')).toBe(
      utc('2026-10-24T08:00:00Z'),
    );
    expect(zonedTimeToUtc(2026, 10, 25, 10 * 60, 'Europe/Berlin')).toBe(
      utc('2026-10-25T09:00:00Z'),
    );
  });

  it('maps a skipped wall time to just after the jump and a repeated one to its first occurrence', () => {
    // 02:30 on 2026-03-29 does not exist in Berlin: the clocks jump from 02:00 to 03:00.
    expect(zonedTimeToUtc(2026, 3, 29, 2 * 60 + 30, 'Europe/Berlin')).toBe(
      utc('2026-03-29T01:30:00Z'),
    );
    // 02:30 on 2026-10-25 happens twice; the first is still summer time (UTC+2).
    expect(zonedTimeToUtc(2026, 10, 25, 2 * 60 + 30, 'Europe/Berlin')).toBe(
      utc('2026-10-25T00:30:00Z'),
    );
  });

  it('round-trips through localParts for zones west and east of UTC', () => {
    for (const zone of ['America/New_York', 'Pacific/Auckland', 'Asia/Kolkata', 'Europe/London']) {
      for (const iso of ['2026-01-10T03:15:00Z', '2026-03-08T12:00:00Z', '2026-11-01T12:00:00Z']) {
        const ms = utc(iso);
        const p = localParts(ms, zone);
        expect(zonedTimeToUtc(p.year, p.month, p.day, p.hour * 60 + p.minute, zone)).toBe(ms);
      }
    }
  });
});

describe('intervals', () => {
  it('merges touching and overlapping intervals', () => {
    expect(
      mergeIntervals([
        { startsAt: 10, endsAt: 20 },
        { startsAt: 0, endsAt: 5 },
        { startsAt: 20, endsAt: 30 },
        { startsAt: 4, endsAt: 8 },
      ]),
    ).toEqual([
      { startsAt: 0, endsAt: 8 },
      { startsAt: 10, endsAt: 30 },
    ]);
  });

  it('cuts holes out of intervals', () => {
    expect(
      subtractIntervals(
        [{ startsAt: 0, endsAt: 100 }],
        [
          { startsAt: 10, endsAt: 20 },
          { startsAt: 90, endsAt: 120 },
          { startsAt: -5, endsAt: 2 },
        ],
      ),
    ).toEqual([
      { startsAt: 2, endsAt: 10 },
      { startsAt: 20, endsAt: 90 },
    ]);
  });
});

describe('expandRules', () => {
  it('writes a weekly rule out in the teacher zone', () => {
    // Mondays 09:00-12:00 in Istanbul (UTC+3).
    const rules = [{ weekday: 1, startMinute: 9 * 60, endMinute: 12 * 60 }];
    const out = expandRules(
      rules,
      'Europe/Istanbul',
      utc('2026-06-01T00:00:00Z'),
      utc('2026-06-15T00:00:00Z'),
    );
    expect(out).toEqual([
      { startsAt: utc('2026-06-01T06:00:00Z'), endsAt: utc('2026-06-01T09:00:00Z') },
      { startsAt: utc('2026-06-08T06:00:00Z'), endsAt: utc('2026-06-08T09:00:00Z') },
    ]);
  });

  it('keeps the local hour across the change to summer time', () => {
    // Sundays 10:00-11:00 in Berlin: UTC+1 before 2026-03-29, UTC+2 on and after it.
    const rules = [{ weekday: 0, startMinute: 600, endMinute: 660 }];
    const out = expandRules(
      rules,
      'Europe/Berlin',
      utc('2026-03-22T00:00:00Z'),
      utc('2026-04-06T00:00:00Z'),
    );
    expect(out.map((i) => new Date(i.startsAt).toISOString())).toEqual([
      '2026-03-22T09:00:00.000Z',
      '2026-03-29T08:00:00.000Z',
      '2026-04-05T08:00:00.000Z',
    ]);
  });

  it('clips to the requested range and handles a window that ends at midnight', () => {
    const rules = [{ weekday: 3, startMinute: 22 * 60, endMinute: 1440 }];
    const out = expandRules(rules, 'UTC', utc('2026-06-03T23:00:00Z'), utc('2026-06-10T00:00:00Z'));
    expect(out[0]).toEqual({
      startsAt: utc('2026-06-03T23:00:00Z'),
      endsAt: utc('2026-06-04T00:00:00Z'),
    });
    expect(out).toHaveLength(1);
  });

  it('puts a late evening window of a far-east teacher on the right UTC day', () => {
    // Auckland (UTC+12/13): Saturday 23:00-24:00 is still Saturday morning in UTC.
    const rules = [{ weekday: 6, startMinute: 23 * 60, endMinute: 1440 }];
    const out = expandRules(
      rules,
      'Pacific/Auckland',
      utc('2026-06-05T00:00:00Z'),
      utc('2026-06-08T00:00:00Z'),
    );
    expect(out).toEqual([
      { startsAt: utc('2026-06-06T11:00:00Z'), endsAt: utc('2026-06-06T12:00:00Z') },
    ]);
  });
});

const base: FreeSlotsInput = {
  rules: [{ weekday: 1, startMinute: 9 * 60, endMinute: 12 * 60 }], // Monday 09:00-12:00
  exceptions: [],
  busy: [],
  timeZone: 'UTC',
  fromMs: utc('2026-06-01T00:00:00Z'),
  toMs: utc('2026-06-02T00:00:00Z'),
  durationMin: 50,
  now: utc('2026-05-20T00:00:00Z'),
  minNoticeMinutes: 120,
  bufferMinutes: 10,
};
const starts = (input: FreeSlotsInput) =>
  freeSlots(input).map((slot) => new Date(slot.startsAt).toISOString().slice(11, 16));

describe('freeSlots', () => {
  it('offers a start every 30 minutes for as long as the lesson fits', () => {
    expect(starts(base)).toEqual(['09:00', '09:30', '10:00', '10:30', '11:00']);
    expect(starts({ ...base, durationMin: 25 })).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '10:30',
      '11:00',
      '11:30',
    ]);
  });

  it('removes "unavailable" exceptions and adds "extra" ones', () => {
    const out = starts({
      ...base,
      exceptions: [
        {
          kind: 'unavailable',
          startsAt: utc('2026-06-01T10:00:00Z'),
          endsAt: utc('2026-06-01T11:00:00Z'),
        },
        {
          kind: 'extra',
          startsAt: utc('2026-06-01T14:00:00Z'),
          endsAt: utc('2026-06-01T15:30:00Z'),
        },
      ],
    });
    expect(out).toEqual(['09:00', '11:00', '14:00', '14:30']);
  });

  it('keeps the buffer on both sides of an existing lesson', () => {
    // A lesson 10:00-10:50 blocks 09:50-11:00 with a 10 min buffer.
    const out = starts({
      ...base,
      busy: [{ startsAt: utc('2026-06-01T10:00:00Z'), endsAt: utc('2026-06-01T10:50:00Z') }],
      durationMin: 25,
    });
    expect(out).toEqual(['09:00', '11:00', '11:30']);
  });

  it('with no buffer a slot may start right when the lesson ends', () => {
    const out = starts({
      ...base,
      bufferMinutes: 0,
      busy: [{ startsAt: utc('2026-06-01T10:00:00Z'), endsAt: utc('2026-06-01T10:30:00Z') }],
      durationMin: 25,
    });
    expect(out).toEqual(['09:00', '09:30', '10:30', '11:00', '11:30']);
  });

  it('hides anything inside the minimum notice', () => {
    const out = starts({ ...base, now: utc('2026-06-01T08:00:00Z'), minNoticeMinutes: 150 });
    expect(out).toEqual(['10:30', '11:00']);
  });

  it('returns nothing in the past or when the range is empty', () => {
    expect(freeSlots({ ...base, now: utc('2026-06-02T00:00:00Z') })).toEqual([]);
    expect(freeSlots({ ...base, fromMs: base.toMs })).toEqual([]);
  });

  it('is by the teacher zone, whatever zone the student is in', () => {
    // Teacher in Istanbul: Monday 20:00-22:00 local is 17:00-19:00 UTC.
    const out = freeSlots({
      ...base,
      timeZone: 'Europe/Istanbul',
      rules: [{ weekday: 1, startMinute: 20 * 60, endMinute: 22 * 60 }],
      durationMin: 25,
    });
    expect(out[0]!.startsAt).toBe(utc('2026-06-01T17:00:00Z'));
    // A student in New York (UTC-4 in June) sees the first slot at 13:00 on the same day.
    const shown = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/New_York',
      hour: '2-digit',
      minute: '2-digit',
    }).format(out[0]!.startsAt);
    expect(shown).toBe('13:00');
  });

  it('keeps the same local hours for the teacher either side of a clock change', () => {
    // Berlin teacher, Sundays 10:00-11:00 local. The slot is 09:00 UTC before, 08:00 UTC after 29 March.
    const input: FreeSlotsInput = {
      ...base,
      timeZone: 'Europe/Berlin',
      rules: [{ weekday: 0, startMinute: 600, endMinute: 660 }],
      durationMin: 25,
      fromMs: utc('2026-03-20T00:00:00Z'),
      toMs: utc('2026-04-03T00:00:00Z'),
      now: utc('2026-03-01T00:00:00Z'),
    };
    expect(freeSlots(input).map((slot) => new Date(slot.startsAt).toISOString())).toEqual([
      '2026-03-22T09:00:00.000Z',
      '2026-03-22T09:30:00.000Z',
      '2026-03-29T08:00:00.000Z',
      '2026-03-29T08:30:00.000Z',
    ]);
  });

  it('shows the same lesson one hour apart in a student zone that changes on another date', () => {
    // The US changes on 2026-03-08, three weeks before Europe. A slot at 09:00 UTC is 05:00 in
    // New York on 2026-03-01 (UTC-5 → 04:00) and 05:00 after the change (UTC-4).
    const at = (iso: string) =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'America/New_York',
        hour: '2-digit',
        minute: '2-digit',
      }).format(utc(iso));
    expect(at('2026-03-01T09:00:00Z')).toBe('04:00');
    expect(at('2026-03-10T09:00:00Z')).toBe('05:00');
  });

  it('does not offer the hour that is skipped when the clocks go forward', () => {
    // Berlin teacher, Sunday 29 March 2026, window 01:00-04:00 local. 02:00-03:00 does not exist.
    const out = freeSlots({
      ...base,
      timeZone: 'Europe/Berlin',
      rules: [{ weekday: 0, startMinute: 60, endMinute: 240 }],
      durationMin: 25,
      bufferMinutes: 0,
      fromMs: utc('2026-03-29T00:00:00Z'),
      toMs: utc('2026-03-30T00:00:00Z'),
      now: utc('2026-03-01T00:00:00Z'),
    });
    // 01:00 CET = 00:00 UTC … 04:00 CEST = 02:00 UTC: two real hours.
    const total = out.length * 30 * MINUTE_MS;
    expect(total).toBeLessThanOrEqual(2 * HOUR_MS);
    expect(out.every((slot) => slot.startsAt >= utc('2026-03-29T00:00:00Z'))).toBe(true);
    expect(out.every((slot) => slot.endsAt <= utc('2026-03-29T02:00:00Z'))).toBe(true);
  });

  it('keeps the same half-hour grid however the range is cut', () => {
    const open = {
      ...base,
      timeZone: 'Europe/Istanbul',
      rules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 0, endMinute: 1440 })),
      fromMs: utc('2026-06-01T00:00:00Z'),
      toMs: utc('2026-06-04T00:00:00Z'),
    };
    const whole = freeSlots(open).map((slot) => slot.startsAt);
    for (const offset of [0, 7, 15, 29, 31]) {
      const cut = freeSlots({ ...open, fromMs: open.fromMs + offset * MINUTE_MS }).map(
        (slot) => slot.startsAt,
      );
      expect(cut.every((startsAt) => whole.includes(startsAt))).toBe(true);
      expect(cut.length).toBeGreaterThan(100);
    }
    expect(whole.every((startsAt) => startsAt % (30 * MINUTE_MS) === 0)).toBe(true);
  });

  it('puts slots on the local half hour in a zone with a 45-minute offset', () => {
    // Kathmandu is UTC+5:45; local 09:00 is 03:15 UTC.
    const out = freeSlots({
      ...base,
      timeZone: 'Asia/Kathmandu',
      rules: [{ weekday: 1, startMinute: 9 * 60, endMinute: 11 * 60 }],
      durationMin: 25,
    });
    expect(out.map((slot) => new Date(slot.startsAt).toISOString().slice(11, 16))).toEqual([
      '03:15',
      '03:45',
      '04:15',
      '04:45',
    ]);
  });

  it('rounds the first slot of an odd window up to the next half hour', () => {
    const out = freeSlots({
      ...base,
      rules: [{ weekday: 1, startMinute: 9 * 60 + 10, endMinute: 11 * 60 }],
      durationMin: 25,
      bufferMinutes: 0,
    });
    expect(out.map((slot) => new Date(slot.startsAt).toISOString().slice(11, 16))).toEqual([
      '09:30',
      '10:00',
      '10:30',
    ]);
  });

  it('is a pure function of its input', () => {
    expect(freeSlots(base)).toEqual(freeSlots(base));
  });

  it('never overlaps itself with a busy lesson, over a whole week of random lessons', () => {
    const week = {
      ...base,
      fromMs: utc('2026-06-01T00:00:00Z'),
      toMs: utc('2026-06-01T00:00:00Z') + 7 * DAY_MS,
    };
    const rules = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      startMinute: 8 * 60,
      endMinute: 20 * 60,
    }));
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const busy = Array.from({ length: 12 }, () => {
      const startsAt = week.fromMs + Math.floor(rand() * 7 * 24 * 2) * 30 * MINUTE_MS;
      return { startsAt, endsAt: startsAt + 50 * MINUTE_MS };
    });
    const out = freeSlots({ ...week, rules, busy });
    expect(out.length).toBeGreaterThan(50);
    for (const slot of out) {
      for (const lesson of busy) {
        const clash =
          slot.startsAt < lesson.endsAt + 10 * MINUTE_MS &&
          slot.endsAt + 10 * MINUTE_MS > lesson.startsAt;
        expect(clash).toBe(false);
      }
    }
  });
});

describe('isSlotFree', () => {
  const rest: Omit<FreeSlotsInput, 'fromMs' | 'toMs' | 'durationMin'> = base;
  it('checks one slot against the same rules', () => {
    const slot = { startsAt: utc('2026-06-01T10:00:00Z'), endsAt: utc('2026-06-01T10:50:00Z') };
    expect(isSlotFree(rest, slot)).toBe(true);
    expect(
      isSlotFree(
        {
          ...rest,
          busy: [{ startsAt: utc('2026-06-01T10:30:00Z'), endsAt: utc('2026-06-01T11:00:00Z') }],
        },
        slot,
      ),
    ).toBe(false);
    expect(
      isSlotFree(rest, {
        startsAt: utc('2026-06-01T10:15:00Z'),
        endsAt: utc('2026-06-01T11:05:00Z'),
      }),
    ).toBe(false);
  });
});

describe('validateRules', () => {
  it('accepts sensible rules and names the first problem otherwise', () => {
    expect(validateRules([{ weekday: 1, startMinute: 540, endMinute: 720 }])).toBeNull();
    expect(validateRules([{ weekday: 7, startMinute: 540, endMinute: 720 }])).toBe('weekday');
    expect(validateRules([{ weekday: 1, startMinute: 720, endMinute: 540 }])).toBe('range');
    expect(validateRules([{ weekday: 1, startMinute: 0, endMinute: 1441 }])).toBe('range');
    expect(
      validateRules([
        { weekday: 1, startMinute: 540, endMinute: 720 },
        { weekday: 1, startMinute: 700, endMinute: 800 },
      ]),
    ).toBe('overlap');
    expect(
      validateRules([
        { weekday: 1, startMinute: 540, endMinute: 720 },
        { weekday: 2, startMinute: 700, endMinute: 800 },
      ]),
    ).toBeNull();
  });
});
