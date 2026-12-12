import { describe, expect, it } from 'vitest';
import { REMINDER_EMAIL_MINUTES, reminderSlotMinutes } from './messaging';

describe('reminderSlotMinutes', () => {
  it('buckets the lead time into the 24 h, 1 h and 10 min reminders', () => {
    expect(reminderSlotMinutes(24 * 60 * 60_000)).toBe(1440);
    expect(reminderSlotMinutes(23 * 60 * 60_000)).toBe(1440);
    expect(reminderSlotMinutes(60 * 60_000)).toBe(60);
    expect(reminderSlotMinutes(59 * 60_000)).toBe(60);
    expect(reminderSlotMinutes(10 * 60_000)).toBe(10);
    expect(reminderSlotMinutes(9 * 60_000)).toBe(10);
  });
  it('e-mails only the 24 h and 1 h reminders', () => {
    expect(REMINDER_EMAIL_MINUTES).toEqual([1440, 60]);
  });
});
