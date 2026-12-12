/**
 * iCalendar (RFC 5545) output for the calendar feed and the booking e-mails (decision G3).
 * Pure text building: no dates are read from the clock except through `now`.
 */

export type IcsStatus = 'TENTATIVE' | 'CONFIRMED' | 'CANCELLED';

export interface IcsEvent {
  /** Stable for the life of the lesson, e.g. `lesson-<id>@videdoo`. */
  uid: string;
  /** Goes up on every change that matters to a calendar (time or status). */
  sequence: number;
  status: IcsStatus;
  startsAt: number;
  endsAt: number;
  summary: string;
  description?: string;
  /** A link to the lesson page; carries no secrets. */
  url?: string;
  /** Minutes before the start for the alarm; none for cancelled events. */
  alarmMinutes?: number;
}

export interface IcsOptions {
  /** Calendar name shown by the app. */
  name: string;
  /** `METHOD` for a single invitation e-mail (REQUEST or CANCEL); omitted for the subscribed feed. */
  method?: 'REQUEST' | 'CANCEL' | 'PUBLISH';
  /** The time the file was made (DTSTAMP). */
  now: number;
}

const PRODID = '-//videdoo//lessons//EN';

/** `20260601T120000Z` */
export function icsDate(ms: number): string {
  return new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

export function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Size in bytes of a string as UTF-8 (this package has no DOM or Node types, so no TextEncoder). */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** Lines are limited to 75 octets; longer ones continue on the next line after a space. */
export function foldIcsLine(line: string): string {
  if (utf8Length(line) <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = utf8Length(char);
    // Continuation lines start with a space, which counts towards their 75 octets.
    const limit = parts.length === 0 ? 75 : 74;
    if (size + bytes > limit) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

function eventLines(event: IcsEvent, now: number): string[] {
  const lines = [
    'BEGIN:VEVENT',
    `UID:${event.uid}`,
    `DTSTAMP:${icsDate(now)}`,
    `SEQUENCE:${event.sequence}`,
    `STATUS:${event.status}`,
    `DTSTART:${icsDate(event.startsAt)}`,
    `DTEND:${icsDate(event.endsAt)}`,
    `SUMMARY:${escapeIcsText(event.summary)}`,
  ];
  if (event.description) lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
  if (event.url) lines.push(`URL:${event.url}`);
  if (event.status !== 'CANCELLED' && event.alarmMinutes !== undefined) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(event.summary)}`,
      `TRIGGER:-PT${event.alarmMinutes}M`,
      'END:VALARM',
    );
  }
  lines.push('END:VEVENT');
  return lines;
}

/** A complete `.ics` file with CRLF line ends. */
export function buildCalendar(events: IcsEvent[], options: IcsOptions): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODID}`,
    'CALSCALE:GREGORIAN',
    `METHOD:${options.method ?? 'PUBLISH'}`,
    `X-WR-CALNAME:${escapeIcsText(options.name)}`,
    ...events.flatMap((event) => eventLines(event, options.now)),
    'END:VCALENDAR',
  ];
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}
