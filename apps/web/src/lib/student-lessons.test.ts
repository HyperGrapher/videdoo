import { describe, expect, it } from 'vitest';
import {
  attentionEntries,
  canJoin,
  greetingKey,
  groupByDay,
  heldCents,
  lessonTab,
  lessonsInTab,
  nextLesson,
  relativeDay,
  tabCounts,
} from './student-lessons';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
// Tue 15 Dec 2026, 12:00 in Istanbul (09:00 UTC).
const NOW = Date.UTC(2026, 11, 15, 9);
const TZ = 'Europe/Istanbul';

type Row = Parameters<typeof tabCounts>[0][number] & { _id: string; endsAt: number };

function lesson(id: string, status: string, startsIn: number, extra: Partial<Row> = {}): Row {
  const startsAt = NOW + startsIn;
  return {
    _id: id,
    status: status as Row['status'],
    startsAt,
    endsAt: startsAt + 50 * MIN,
    priceCents: 2000,
    ...extra,
  };
}

describe('tabs', () => {
  it('puts each status in one tab, and a confirmed lesson that ended in Past', () => {
    expect(lessonTab(lesson('a', 'confirmed', HOUR), NOW)).toBe('upcoming');
    expect(lessonTab(lesson('b', 'live', -10 * MIN), NOW)).toBe('upcoming');
    expect(lessonTab(lesson('c', 'requested', DAY), NOW)).toBe('requests');
    expect(lessonTab(lesson('d', 'completed', -DAY), NOW)).toBe('past');
    expect(lessonTab(lesson('e', 'awaiting_confirmation', -DAY), NOW)).toBe('past');
    expect(lessonTab(lesson('f', 'confirmed', -2 * HOUR), NOW)).toBe('past');
    for (const status of ['declined', 'expired', 'cancelled_by_student', 'cancelled_by_teacher']) {
      expect(lessonTab(lesson('g', status, DAY), NOW)).toBe('cancelled');
    }
  });

  it('orders upcoming soonest first and past newest first, and counts each tab', () => {
    const rows = [
      lesson('later', 'confirmed', 2 * DAY),
      lesson('soon', 'confirmed', HOUR),
      lesson('old', 'completed', -3 * DAY),
      lesson('recent', 'completed', -DAY),
      lesson('req', 'requested', DAY),
    ];
    expect(lessonsInTab(rows, 'upcoming', NOW).map((r) => r._id)).toEqual(['soon', 'later']);
    expect(lessonsInTab(rows, 'past', NOW).map((r) => r._id)).toEqual(['recent', 'old']);
    expect(tabCounts(rows, NOW)).toEqual({ upcoming: 2, requests: 1, past: 2, cancelled: 0 });
  });
});

describe('joining', () => {
  it('opens 10 minutes before the start and stays open to the end plus the grace', () => {
    const row = lesson('a', 'confirmed', 30 * MIN);
    expect(canJoin(row, NOW)).toBe(false);
    expect(canJoin(row, NOW + 20 * MIN)).toBe(true);
    expect(canJoin(row, NOW + 30 * MIN + 51 * MIN)).toBe(true);
    expect(canJoin(row, NOW + 30 * MIN + 2 * HOUR)).toBe(false);
    expect(canJoin(lesson('b', 'requested', 5 * MIN), NOW)).toBe(false);
  });
});

describe('next lesson', () => {
  it('is the soonest confirmed lesson today or tomorrow, not later', () => {
    const tomorrow = lesson('t', 'confirmed', DAY);
    const nextWeek = lesson('w', 'confirmed', 7 * DAY);
    expect(nextLesson([nextWeek, tomorrow], NOW, TZ)?._id).toBe('t');
    expect(nextLesson([nextWeek], NOW, TZ)).toBeNull();
    expect(nextLesson([lesson('r', 'requested', HOUR)], NOW, TZ)).toBeNull();
    expect(nextLesson([lesson('l', 'live', -10 * MIN)], NOW, TZ)?._id).toBe('l');
  });

  it('knows today and tomorrow on the student’s calendar', () => {
    expect(relativeDay(NOW + HOUR, NOW, TZ)).toBe('today');
    // 23:30 tonight in Istanbul is still today there.
    expect(relativeDay(Date.UTC(2026, 11, 15, 20, 30), NOW, TZ)).toBe('today');
    expect(relativeDay(Date.UTC(2026, 11, 15, 21, 30), NOW, TZ)).toBe('tomorrow');
    expect(relativeDay(NOW + 3 * DAY, NOW, TZ)).toBeNull();
  });
});

describe('grouping, held credits and greeting', () => {
  it('groups rows by local day in the given order', () => {
    const rows = [
      lesson('a', 'confirmed', HOUR),
      lesson('b', 'confirmed', 2 * HOUR),
      lesson('c', 'confirmed', DAY),
    ];
    expect(groupByDay(rows, TZ).map((g) => g.rows.map((r) => r._id))).toEqual([['a', 'b'], ['c']]);
  });

  it('holds what was paid for lessons that are not over, but not package lessons', () => {
    expect(
      heldCents([
        lesson('a', 'requested', DAY),
        lesson('b', 'confirmed', DAY, { priceCents: 1000 }),
        lesson('c', 'confirmed', DAY, { packageId: 'p' }),
        lesson('d', 'completed', -DAY),
        lesson('e', 'cancelled_by_student', DAY),
      ]),
    ).toBe(3000);
  });

  it('greets by the hour in the student’s zone', () => {
    expect(greetingKey(NOW, TZ)).toBe('afternoon');
    expect(greetingKey(Date.UTC(2026, 11, 15, 5), TZ)).toBe('morning');
    expect(greetingKey(Date.UTC(2026, 11, 15, 17), TZ)).toBe('evening');
    expect(greetingKey(Date.UTC(2026, 11, 15, 0), TZ)).toBe('evening');
  });
});

describe('needs your attention', () => {
  it('lists confirmations, requests, proposals, issues, recordings and ending packages by deadline', () => {
    const confirm = lesson('confirm', 'awaiting_confirmation', -DAY, {
      autoConfirmAt: NOW + 6 * HOUR,
    });
    const request = lesson('request', 'requested', 2 * DAY, { requestExpiresAt: NOW + 20 * HOUR });
    const proposal = lesson('proposal', 'confirmed', 3 * DAY, {
      proposal: { by: 'teacher', startsAt: NOW + 4 * DAY, expiresAt: NOW + 30 * HOUR },
    });
    const mine = lesson('mine', 'confirmed', 3 * DAY, {
      proposal: { by: 'student', startsAt: NOW + 4 * DAY, expiresAt: NOW + 30 * HOUR },
    });
    const issue = lesson('issue', 'in_issue', -2 * DAY);
    const watched = lesson('watched', 'completed', -2 * DAY);
    const entries = attentionEntries(
      [confirm, request, proposal, mine, issue, watched],
      [
        { lessonId: 'watched', state: 'ready', expiresAt: NOW + 5 * DAY },
        { lessonId: 'confirm', state: 'uploading', expiresAt: null },
      ],
      [
        { _id: 'soon', status: 'active', lessonsLeft: 2, expiry: NOW + 10 * DAY },
        { _id: 'far', status: 'active', lessonsLeft: 2, expiry: NOW + 60 * DAY },
        { _id: 'used', status: 'active', lessonsLeft: 0, expiry: NOW + 2 * DAY },
      ],
      NOW,
    );
    expect(entries.map((e) => e.key)).toEqual([
      'confirm-confirm',
      'request-request',
      'proposal-proposal',
      'recording-watched',
      'package-soon',
      'issue-issue',
    ]);
  });
});
