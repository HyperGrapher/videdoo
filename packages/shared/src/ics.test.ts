import { describe, expect, it } from 'vitest';
import {
  buildCalendar,
  escapeIcsText,
  foldIcsLine,
  icsDate,
  utf8Length,
  type IcsEvent,
} from './ics';

const NOW = Date.parse('2026-06-01T10:00:00Z');
const base: IcsEvent = {
  uid: 'lesson-abc@videdoo',
  sequence: 0,
  status: 'CONFIRMED',
  startsAt: Date.parse('2026-06-02T09:00:00Z'),
  endsAt: Date.parse('2026-06-02T09:25:00Z'),
  summary: 'videdoo: Spanish with Ana',
  url: 'https://videdoo.example/app/lessons',
  alarmMinutes: 10,
};

describe('icsDate', () => {
  it('writes UTC basic format', () => {
    expect(icsDate(NOW)).toBe('20260601T100000Z');
  });
});

describe('escapeIcsText', () => {
  it('escapes backslash, semicolon, comma and newline', () => {
    expect(escapeIcsText('a\\b;c,d\ne')).toBe('a\\\\b\\;c\\,d\\ne');
  });
});

describe('foldIcsLine', () => {
  it('leaves short lines and folds long ones at 75 octets, never inside a character', () => {
    expect(foldIcsLine('SUMMARY:short')).toBe('SUMMARY:short');
    const long = `SUMMARY:${'ğ'.repeat(80)}`;
    const folded = foldIcsLine(long);
    for (const part of folded.split('\r\n')) expect(utf8Length(part)).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe(long);
  });
});

describe('buildCalendar', () => {
  it('writes a feed with CRLF line ends, a stable UID, the sequence and an alarm', () => {
    const text = buildCalendar([base], { name: 'videdoo lessons', now: NOW });
    expect(text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(text).toContain('UID:lesson-abc@videdoo');
    expect(text).toContain('SEQUENCE:0');
    expect(text).toContain('STATUS:CONFIRMED');
    expect(text).toContain('DTSTART:20260602T090000Z');
    expect(text).toContain('TRIGGER:-PT10M');
    expect(text).toContain('METHOD:PUBLISH');
    expect(text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  it('a change raises the sequence and moves the time under the same UID', () => {
    const moved: IcsEvent = {
      ...base,
      sequence: 1,
      startsAt: base.startsAt + 3_600_000,
      endsAt: base.endsAt + 3_600_000,
    };
    const text = buildCalendar([moved], { name: 'x', now: NOW });
    expect(text).toContain('UID:lesson-abc@videdoo');
    expect(text).toContain('SEQUENCE:1');
    expect(text).toContain('DTSTART:20260602T100000Z');
  });

  it('a cancellation is STATUS:CANCELLED and has no alarm', () => {
    const text = buildCalendar([{ ...base, sequence: 2, status: 'CANCELLED' }], {
      name: 'x',
      now: NOW,
      method: 'CANCEL',
    });
    expect(text).toContain('STATUS:CANCELLED');
    expect(text).toContain('METHOD:CANCEL');
    expect(text).not.toContain('VALARM');
  });
});
