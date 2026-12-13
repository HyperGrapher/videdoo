import { describe, expect, it } from 'vitest';
import {
  AUDIO_ONLY_SUGGEST_MS,
  VIDEO_TIERS,
  applyPing,
  callPhase,
  callWindow,
  classifyQuality,
  emptyAttendance,
  endNeedsConfirm,
  formatClock,
  formatCountdown,
  isVerified,
  nextTier,
  timeLeft,
  timerNotice,
  type AttendanceState,
} from './call';
import { DEFAULT_CALL_POLICY } from './policy';

const MIN = 60_000;
const slot = { startsAt: 1_000 * MIN, endsAt: 1_050 * MIN };
const policy = DEFAULT_CALL_POLICY;

describe('callWindow', () => {
  it('opens 10 min early and closes at the end plus the grace', () => {
    const window = callWindow(slot, policy, 10);
    expect(window.opensAt).toBe(slot.startsAt - 10 * MIN);
    expect(window.closesAt).toBe(slot.endsAt + 5 * MIN);
    expect(window.signalsUntil).toBe(slot.endsAt + 15 * MIN);
  });

  it('never lets the grace pass the teacher buffer', () => {
    expect(callWindow(slot, policy, 3).closesAt).toBe(slot.endsAt + 3 * MIN);
    expect(callWindow(slot, policy, 0).closesAt).toBe(slot.endsAt);
  });

  it('names the phase', () => {
    const window = callWindow(slot, policy, 10);
    expect(callPhase(window.opensAt - 1, window)).toBe('before');
    expect(callPhase(window.opensAt, window)).toBe('open');
    expect(callPhase(slot.endsAt, window)).toBe('over_time');
    expect(callPhase(window.closesAt, window)).toBe('closed');
  });
});

describe('timer', () => {
  it('counts down, then over', () => {
    expect(timeLeft(slot.endsAt - 90_000, slot.endsAt)).toEqual({ ms: 90_000, overtime: false });
    expect(timeLeft(slot.endsAt + 5_000, slot.endsAt)).toEqual({ ms: 5_000, overtime: true });
  });

  it('formats m:ss and lets minutes pass 59', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(65_000)).toBe('1:05');
    expect(formatClock(75 * MIN)).toBe('75:00');
  });

  it('formats the countdown with hours when there are any', () => {
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(59_100)).toBe('1:00');
    expect(formatCountdown(3_600_000)).toBe('1:00:00');
    expect(formatCountdown(26 * 3_600_000 + 5 * 60_000 + 9_000)).toBe('26:05:09');
  });

  it('shows the 5 and 1 minute notices', () => {
    expect(timerNotice(6 * MIN, [5, 1])).toBeNull();
    expect(timerNotice(5 * MIN, [5, 1])).toBe(5);
    expect(timerNotice(2 * MIN, [5, 1])).toBe(5);
    expect(timerNotice(MIN, [5, 1])).toBe(1);
    expect(timerNotice(0, [5, 1])).toBeNull();
  });

  it('asks to confirm only before end minus 5 minutes', () => {
    expect(endNeedsConfirm(slot.endsAt - 6 * MIN, slot.endsAt)).toBe(true);
    expect(endNeedsConfirm(slot.endsAt - 5 * MIN, slot.endsAt)).toBe(false);
  });
});

function pingRun(
  state: AttendanceState,
  side: 'teacher' | 'student',
  from: number,
  to: number,
): AttendanceState {
  let next = state;
  for (let at = from; at <= to; at += 30_000) {
    next = applyPing(next, side, at, slot, policy);
  }
  return next;
}

describe('attendance', () => {
  it('counts both sides once for the time both were connected', () => {
    // Teacher in from the start, student joins 10 minutes later; both stay to the end.
    let state = emptyAttendance();
    state = pingRun(state, 'teacher', slot.startsAt, slot.endsAt);
    state = pingRun(state, 'student', slot.startsAt + 10 * MIN, slot.endsAt);
    expect(state.teacher.connectedMs).toBe(50 * MIN);
    expect(state.student.connectedMs).toBe(40 * MIN);
    // The teacher's pings came first, so the student's intervals add the overlap.
    expect(state.bothConnectedMs).toBe(40 * MIN);
  });

  it('gives the same total when the pings are interleaved', () => {
    let state = emptyAttendance();
    for (let at = slot.startsAt; at <= slot.endsAt; at += 30_000) {
      state = applyPing(state, 'teacher', at, slot, policy);
      state = applyPing(
        state,
        'student',
        at + 5_000 <= slot.endsAt ? at + 5_000 : at,
        slot,
        policy,
      );
    }
    expect(state.bothConnectedMs).toBeGreaterThan(49 * MIN);
    expect(state.bothConnectedMs).toBeLessThanOrEqual(50 * MIN);
  });

  it('breaks a stretch after a long gap', () => {
    let state = emptyAttendance();
    state = applyPing(state, 'student', slot.startsAt, slot, policy);
    state = applyPing(state, 'student', slot.startsAt + 30_000, slot, policy);
    // The tab was frozen for ten minutes: that time is not credited.
    state = applyPing(state, 'student', slot.startsAt + 10 * MIN, slot, policy);
    expect(state.student.connectedMs).toBe(30_000);
  });

  it('credits the time up to a leave and ends the stretch', () => {
    let state = emptyAttendance();
    state = applyPing(state, 'teacher', slot.startsAt, slot, policy);
    state = applyPing(state, 'teacher', slot.startsAt + 20_000, slot, policy, true);
    expect(state.teacher.connectedMs).toBe(20_000);
    expect(state.teacher.lastPingAt).toBeUndefined();
    expect(state.teacher.joinedAt).toBe(slot.startsAt);
  });

  it('does not count time before the start or after the end', () => {
    let state = emptyAttendance();
    state = pingRun(state, 'teacher', slot.startsAt - 5 * MIN, slot.endsAt + 5 * MIN);
    state = pingRun(state, 'student', slot.startsAt - 5 * MIN, slot.endsAt + 5 * MIN);
    expect(state.teacher.connectedMs).toBe(50 * MIN);
    expect(state.student.connectedMs).toBe(50 * MIN);
    expect(state.bothConnectedMs).toBe(50 * MIN);
  });

  it('verifies at half the slot', () => {
    expect(isVerified({ bothConnectedMs: 25 * MIN }, slot, policy)).toBe(true);
    expect(isVerified({ bothConnectedMs: 25 * MIN - 1 }, slot, policy)).toBe(false);
    expect(isVerified({ bothConnectedMs: 0 }, { startsAt: 5, endsAt: 5 }, policy)).toBe(false);
  });
});

describe('quality', () => {
  it('classifies samples', () => {
    expect(classifyQuality({ rttMs: 40, lossRatio: 0, availableBitrate: 3_000_000 })).toBe('good');
    expect(classifyQuality({ rttMs: 350 })).toBe('weak');
    expect(classifyQuality({ lossRatio: 0.05 })).toBe('weak');
    expect(classifyQuality({ lossRatio: 0.2 })).toBe('bad');
    expect(classifyQuality({ availableBitrate: 100_000 })).toBe('bad');
    expect(classifyQuality({})).toBe('good');
  });

  it('steps the tier down on sustained trouble and back up on a good run', () => {
    const last = VIDEO_TIERS.length - 1;
    expect(nextTier(0, ['bad', 'bad'])).toBe(0);
    expect(nextTier(0, ['weak', 'bad', 'bad'])).toBe(1);
    expect(nextTier(last, ['bad', 'bad', 'bad'])).toBe(last);
    expect(nextTier(2, ['good', 'good', 'good'])).toBe(1);
    expect(nextTier(0, ['good', 'good', 'good'])).toBe(0);
    expect(nextTier(1, ['good', 'bad', 'good'])).toBe(1);
  });

  it('keeps the floor at 360p and 15 fps', () => {
    const floor = VIDEO_TIERS[VIDEO_TIERS.length - 1];
    expect(floor?.maxFramerate).toBe(15);
    expect(floor?.scaleResolutionDownBy).toBe(2);
    expect(AUDIO_ONLY_SUGGEST_MS).toBe(20_000);
  });
});
