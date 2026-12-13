import { describe, expect, it } from 'vitest';
import { nextLesson, pendingReminders } from './desktop-reminders';

const MIN = 60_000;
const NOW = Date.parse('2026-12-14T10:00:00Z');
const lesson = (id: string, startMin: number, lengthMin = 50) => ({
  lessonId: id,
  studentName: `Student ${id}`,
  startsAt: NOW + startMin * MIN,
  endsAt: NOW + (startMin + lengthMin) * MIN,
});

describe('pendingReminders', () => {
  it('reminds 10 minutes before the start, soonest first', () => {
    const list = pendingReminders([lesson('b', 120), lesson('a', 30)], NOW);
    expect(list.map((r) => r.lessonId)).toEqual(['a', 'b']);
    expect(list[0]?.at).toBe(NOW + 20 * MIN);
  });

  it('reminds at once when the lesson is less than 10 minutes away', () => {
    expect(pendingReminders([lesson('a', 4)], NOW)[0]?.at).toBe(NOW);
  });

  it('skips lessons that have started or ended, and repeats', () => {
    const list = pendingReminders(
      [lesson('started', -5), lesson('over', -90), lesson('a', 30), lesson('a', 30)],
      NOW,
    );
    expect(list.map((r) => r.lessonId)).toEqual(['a']);
  });
});

describe('nextLesson', () => {
  it('is the lesson in progress or else the soonest one', () => {
    expect(nextLesson([lesson('later', 60), lesson('now', -10)], NOW)?.lessonId).toBe('now');
    expect(nextLesson([lesson('later', 60), lesson('soon', 20)], NOW)?.lessonId).toBe('soon');
    expect(nextLesson([lesson('over', -90)], NOW)).toBeNull();
    expect(nextLesson([], NOW)).toBeNull();
  });
});
