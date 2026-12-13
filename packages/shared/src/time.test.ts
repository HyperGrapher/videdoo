import { describe, expect, it } from 'vitest';
import {
  dayNumberInZone,
  formatDateTime,
  formatDayShort,
  formatTimeShort,
  hourInZone,
  sameWallClock,
} from './time';

describe('formatDateTime', () => {
  const utc = Date.UTC(2026, 11, 12, 21, 30); // 12 Dec 2026, 21:30 UTC

  it('shows the same instant in the zone of the user', () => {
    expect(formatDateTime(utc, 'UTC', 'en')).toContain('9:30');
    expect(formatDateTime(utc, 'Europe/Istanbul', 'en')).toMatch(/Dec 13, 2026.*12:30/);
    expect(formatDateTime(utc, 'America/New_York', 'en')).toMatch(/Dec 12, 2026.*4:30/);
  });
});

describe('short day and time', () => {
  const utc = Date.UTC(2026, 11, 15, 16, 0); // Tue 15 Dec 2026, 16:00 UTC

  it('formats the day and the time in the zone', () => {
    expect(formatDayShort(utc, 'Europe/Istanbul', 'en')).toBe('Tue, Dec 15');
    expect(formatTimeShort(utc, 'Europe/Istanbul', 'tr')).toBe('19:00');
    expect(formatTimeShort(utc, 'Europe/Berlin', 'tr')).toBe('17:00');
  });

  it('knows when two zones show the same clock', () => {
    expect(sameWallClock(utc, 'Europe/Istanbul', 'Europe/Istanbul')).toBe(true);
    expect(sameWallClock(utc, 'Europe/Istanbul', 'Asia/Riyadh')).toBe(true);
    expect(sameWallClock(utc, 'Europe/Istanbul', 'Europe/Berlin')).toBe(false);
  });
});

describe('days and hours in a zone', () => {
  it('puts an instant on the zone’s calendar day', () => {
    const lateUtc = Date.UTC(2026, 11, 15, 22, 30); // 01:30 on Dec 16 in Istanbul
    expect(dayNumberInZone(lateUtc, 'Europe/Istanbul')).toBe(dayNumberInZone(lateUtc, 'UTC') + 1);
    expect(dayNumberInZone(Date.UTC(2026, 11, 16, 0, 0), 'UTC')).toBe(
      dayNumberInZone(Date.UTC(2026, 11, 15, 0, 0), 'UTC') + 1,
    );
  });

  it('reads the hour on the zone’s clock', () => {
    expect(hourInZone(Date.UTC(2026, 11, 15, 16), 'Europe/Istanbul')).toBe(19);
    expect(hourInZone(Date.UTC(2026, 11, 15, 0), 'UTC')).toBe(0);
  });
});
