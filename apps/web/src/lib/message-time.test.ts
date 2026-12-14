import { describe, expect, it } from 'vitest';
import { GROUP_GAP_MS, dayKey, daysBetween, threadItems, whenKind } from './message-time';

const at = (iso: string) => Date.parse(iso);

describe('message times', () => {
  it('uses the calendar day of the time zone', () => {
    const late = at('2026-12-14T23:30:00Z');
    expect(dayKey(late, 'UTC')).toBe('2026-12-14');
    expect(dayKey(late, 'Europe/Istanbul')).toBe('2026-12-15');
    expect(daysBetween(at('2026-12-13T22:00:00Z'), at('2026-12-14T08:00:00Z'), 'UTC')).toBe(1);
  });

  it('names today, yesterday, this week and older', () => {
    const now = at('2026-12-14T12:00:00Z');
    expect(whenKind(at('2026-12-14T01:00:00Z'), now, 'UTC')).toBe('today');
    expect(whenKind(at('2026-12-13T23:00:00Z'), now, 'UTC')).toBe('yesterday');
    expect(whenKind(at('2026-12-10T10:00:00Z'), now, 'UTC')).toBe('weekday');
    expect(whenKind(at('2026-12-01T10:00:00Z'), now, 'UTC')).toBe('date');
  });

  it('groups one sender within 5 minutes and separates days', () => {
    const base = at('2026-12-13T10:00:00Z');
    const messages = [
      { _id: 'a', mine: false, createdAt: base },
      { _id: 'b', mine: false, createdAt: base + 60_000 },
      { _id: 'c', mine: true, createdAt: base + 120_000 },
      { _id: 'd', mine: true, createdAt: base + 120_000 + GROUP_GAP_MS + 1 },
      { _id: 'e', mine: true, createdAt: at('2026-12-14T09:00:00Z') },
    ];
    const items = threadItems(messages, 'UTC');
    expect(
      items.map((item) =>
        item.type === 'day'
          ? `day ${item.key}`
          : `${item.message._id}${item.first ? ' first' : ''}${item.last ? ' last' : ''}`,
      ),
    ).toEqual([
      'day 2026-12-13',
      'a first',
      'b last',
      'c first last',
      'd first last',
      'day 2026-12-14',
      'e first last',
    ]);
  });
});
