import { describe, expect, it } from 'vitest';
import { formatDateTime } from './time';

describe('formatDateTime', () => {
  const utc = Date.UTC(2026, 11, 12, 21, 30); // 12 Dec 2026, 21:30 UTC

  it('shows the same instant in the zone of the user', () => {
    expect(formatDateTime(utc, 'UTC', 'en')).toContain('9:30');
    expect(formatDateTime(utc, 'Europe/Istanbul', 'en')).toMatch(/Dec 13, 2026.*12:30/);
    expect(formatDateTime(utc, 'America/New_York', 'en')).toMatch(/Dec 12, 2026.*4:30/);
  });
});
