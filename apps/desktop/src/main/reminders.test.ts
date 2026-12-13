import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReminderScheduler } from './reminders';

const MIN = 60_000;
const NOW = Date.parse('2026-12-14T10:00:00Z');
const lesson = (id: string, startMin: number) => ({
  lessonId: id,
  studentName: `Student ${id}`,
  startsAt: NOW + startMin * MIN,
  endsAt: NOW + (startMin + 50) * MIN,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

function setup(enabled = true) {
  const notify = vi.fn();
  const state = { enabled };
  const scheduler = new ReminderScheduler({ notify, enabled: () => state.enabled });
  return { scheduler, notify, state };
}

describe('ReminderScheduler', () => {
  it('notifies 10 minutes before each lesson, once', () => {
    const { scheduler, notify } = setup();
    scheduler.update([lesson('a', 30), lesson('b', 90)]);
    vi.advanceTimersByTime(19 * MIN);
    expect(notify).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2 * MIN);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ lessonId: 'a' }));
    // Sending the same list again does not announce a again.
    scheduler.update([lesson('a', 30), lesson('b', 90)]);
    vi.advanceTimersByTime(MIN);
    expect(notify).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60 * MIN);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('notifies at once for a lesson that starts within 10 minutes', () => {
    const { scheduler, notify } = setup();
    scheduler.update([lesson('soon', 4)]);
    vi.advanceTimersByTime(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('a new list replaces the old timers (a lesson that was cancelled is not announced)', () => {
    const { scheduler, notify } = setup();
    scheduler.update([lesson('a', 30)]);
    scheduler.update([lesson('b', 60)]);
    vi.advanceTimersByTime(35 * MIN);
    expect(notify).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20 * MIN);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ lessonId: 'b' }));
  });

  it('does nothing while reminders are off, and starts when they are turned on', () => {
    const { scheduler, notify, state } = setup(false);
    scheduler.update([lesson('a', 30)]);
    vi.advanceTimersByTime(60 * MIN);
    expect(notify).not.toHaveBeenCalled();
    state.enabled = true;
    scheduler.update([lesson('c', 90)]);
    vi.advanceTimersByTime(21 * MIN);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('leaves lessons far in the future for a later update', () => {
    const { scheduler, notify } = setup();
    scheduler.update([lesson('far', 5 * 24 * 60)]);
    vi.advanceTimersByTime(4 * 24 * 60 * MIN);
    expect(notify).not.toHaveBeenCalled();
  });
});
