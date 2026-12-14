import { describe, expect, it } from 'vitest';
import {
  filterRequests,
  nextLessonAfterToday,
  openRequests,
  teacherLessonsInTab,
  teacherTab,
  teacherTabCounts,
  todaysLessons,
  waitsForStudent,
  weekCounts,
} from './teacher-lessons';

const H = 3_600_000;
// Wednesday, 2026-12-16 12:00 in Berlin (11:00 UTC).
const NOW = Date.parse('2026-12-16T11:00:00Z');
const ZONE = 'Europe/Berlin';

type Row = Parameters<typeof teacherTab>[0] & {
  startsAt: number;
  kind: 'trial' | 'single' | 'package';
  requestExpiresAt?: number;
  proposal?: { by: 'student' | 'teacher'; startsAt: number; expiresAt: number };
  id: string;
};
const row = (
  id: string,
  status: Row['status'],
  startsAt: number,
  extra: Partial<Row> = {},
): Row => ({
  id,
  status,
  startsAt,
  endsAt: startsAt + H,
  kind: 'single',
  ...extra,
});

describe('teacher lesson tabs', () => {
  const rows = [
    row('req', 'requested', NOW + 5 * H),
    row('up2', 'confirmed', NOW + 48 * H),
    row('up1', 'confirmed', NOW + 2 * H),
    row('past', 'completed', NOW - 48 * H),
    row('issue', 'in_issue', NOW - 24 * H),
    row('gone', 'cancelled_by_student', NOW + 24 * H),
  ];

  it('puts requests on no tab and sorts upcoming soonest first, past newest first', () => {
    expect(teacherTab(rows[0]!, NOW)).toBeNull();
    expect(teacherLessonsInTab(rows, 'upcoming', NOW).map((r) => r.id)).toEqual(['up1', 'up2']);
    expect(teacherLessonsInTab(rows, 'past', NOW).map((r) => r.id)).toEqual(['issue', 'past']);
    expect(teacherTabCounts(rows, NOW)).toEqual({ upcoming: 2, past: 2, cancelled: 1 });
  });
});

describe('requests', () => {
  const rows = [
    row('late', 'requested', NOW + 40 * H, { requestExpiresAt: NOW + 30 * H }),
    row('soon', 'requested', NOW + 10 * H, { requestExpiresAt: NOW + 2 * H, kind: 'trial' }),
    row('lapsed', 'requested', NOW + 10 * H, { requestExpiresAt: NOW - H }),
    row('done', 'confirmed', NOW + 10 * H),
  ];

  it('lists open requests by expiry and filters trials and expiring soon', () => {
    const open = openRequests(rows, NOW);
    expect(open.map((r) => r.id)).toEqual(['soon', 'late']);
    expect(filterRequests(open, 'trials', NOW).map((r) => r.id)).toEqual(['soon']);
    expect(filterRequests(open, 'expiring', NOW).map((r) => r.id)).toEqual(['soon']);
    expect(filterRequests(open, 'all', NOW)).toHaveLength(2);
  });

  it('knows when a suggested time waits for the student', () => {
    const proposal = { by: 'teacher' as const, startsAt: NOW + 50 * H, expiresAt: NOW + H };
    expect(waitsForStudent(row('a', 'requested', NOW, { proposal }), NOW)).toBe(true);
    expect(waitsForStudent(row('a', 'requested', NOW, { proposal }), NOW + 2 * H)).toBe(false);
    expect(
      waitsForStudent(
        row('a', 'requested', NOW, { proposal: { ...proposal, by: 'student' } }),
        NOW,
      ),
    ).toBe(false);
  });
});

describe('the dashboard week', () => {
  const rows = [
    row('mon', 'completed', Date.parse('2026-12-14T08:00:00Z')),
    row('today', 'confirmed', Date.parse('2026-12-16T15:00:00Z')),
    row('todayEarly', 'completed', Date.parse('2026-12-16T07:00:00Z')),
    // Sunday 23:30 in Berlin is still this week.
    row('sun', 'confirmed', Date.parse('2026-12-20T22:30:00Z')),
    row('nextMon', 'confirmed', Date.parse('2026-12-21T09:00:00Z')),
    row('lastSun', 'completed', Date.parse('2026-12-13T10:00:00Z')),
    row('req', 'requested', Date.parse('2026-12-16T16:00:00Z')),
    row('cancelled', 'cancelled_by_teacher', Date.parse('2026-12-16T17:00:00Z')),
  ];

  it('counts Monday to Sunday on the teacher calendar, without requests or cancellations', () => {
    expect(weekCounts(rows, NOW, ZONE)).toEqual({ week: 4, today: 2 });
  });

  it('lists today in order and finds the next lesson after today', () => {
    expect(todaysLessons(rows, NOW, ZONE).map((r) => r.id)).toEqual(['todayEarly', 'today']);
    expect(nextLessonAfterToday(rows, NOW, ZONE)?.id).toBe('sun');
  });
});
