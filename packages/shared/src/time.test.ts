import { describe, expect, it } from 'vitest';
import { formatDateTime, formatDayShort, formatTimeShort, sameWallClock } from './time';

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
