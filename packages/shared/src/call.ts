import { MINUTE_MS } from './availability';
import type { CallPolicy } from './policy';

/**
 * Rules for the live call (plan/03 "Attendance and verification", plan/05 "Lesson timer").
 * Pure functions: the backend and both call UIs use the same numbers.
 */

export type LessonSide = 'teacher' | 'student';

export interface CallWindow {
  /** The room opens (start minus `roomOpenMin`). */
  opensAt: number;
  /** The slot ends. */
  endsAt: number;
  /** The room closes: end plus the grace, never past the teacher's buffer. */
  closesAt: number;
  /** Signals are rejected after this. */
  signalsUntil: number;
}

export function callWindow(
  slot: { startsAt: number; endsAt: number },
  policy: CallPolicy,
  bufferMinutes: number,
): CallWindow {
  const graceMin = Math.max(0, Math.min(policy.endGraceMin, bufferMinutes));
  return {
    opensAt: slot.startsAt - policy.roomOpenMin * MINUTE_MS,
    endsAt: slot.endsAt,
    closesAt: slot.endsAt + graceMin * MINUTE_MS,
    signalsUntil: slot.endsAt + policy.signalsAfterEndMin * MINUTE_MS,
  };
}

export type CallPhase = 'before' | 'open' | 'over_time' | 'closed';

export function callPhase(now: number, window: CallWindow): CallPhase {
  if (now < window.opensAt) return 'before';
  if (now < window.endsAt) return 'open';
  if (now < window.closesAt) return 'over_time';
  return 'closed';
}

/** Time left in the slot, or the time over it, from a server-synced clock. */
export function timeLeft(now: number, endsAt: number): { ms: number; overtime: boolean } {
  const diff = endsAt - now;
  return diff >= 0 ? { ms: diff, overtime: false } : { ms: -diff, overtime: true };
}

/** "m:ss" for the timer; the minutes grow past 59 rather than wrapping. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** "h:mm:ss" from one hour up, "m:ss" below it; for the countdown before the room opens. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${minutes}:${ss}`;
}

/**
 * The notice that is due when `msLeft` is left: the smallest configured notice minute that has
 * been reached (so 5 and 1 min each show once as the time runs down), or null.
 */
export function timerNotice(msLeft: number, noticeMinutes: readonly number[]): number | null {
  if (msLeft <= 0) return null;
  const reached = noticeMinutes.filter((minutes) => msLeft <= minutes * MINUTE_MS);
  return reached.length > 0 ? Math.min(...reached) : null;
}

/** Ending before `endsAt − 5 min` asks for a confirmation (plan/05). */
export const END_WITHOUT_CONFIRM_MIN = 5;

export function endNeedsConfirm(now: number, endsAt: number): boolean {
  return now < endsAt - END_WITHOUT_CONFIRM_MIN * MINUTE_MS;
}

// --- Attendance ---

export interface SideAttendance {
  joinedAt?: number;
  /** When the current connected stretch began (cleared on leave or a long gap). */
  segmentStart?: number;
  lastPingAt?: number;
  connectedMs: number;
}

export interface AttendanceState {
  teacher: SideAttendance;
  student: SideAttendance;
  bothConnectedMs: number;
}

export function emptyAttendance(): AttendanceState {
  return { teacher: { connectedMs: 0 }, student: { connectedMs: 0 }, bothConnectedMs: 0 };
}

/** A missed ping or two is a short stall; longer than this the stretch is broken. */
export function maxPingGapMs(policy: CallPolicy): number {
  return policy.pingIntervalSec * 1000 * 2.5;
}

function overlapMs(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

function other(side: LessonSide): LessonSide {
  return side === 'teacher' ? 'student' : 'teacher';
}

/**
 * A ping (or a leave, with `ended`) from one side at `now`. The time since this side's last ping
 * counts as connected if the gap is short, clipped to the slot so over-time never counts. The time
 * both sides were connected is the overlap with the other side's current stretch; each interval is
 * credited once, because a side only credits overlap with what the other has already reported.
 */
export function applyPing(
  state: AttendanceState,
  side: LessonSide,
  now: number,
  slot: { startsAt: number; endsAt: number },
  policy: CallPolicy,
  ended = false,
): AttendanceState {
  const mine = state[side];
  const theirs = state[other(side)];
  const next: AttendanceState = {
    teacher: { ...state.teacher },
    student: { ...state.student },
    bothConnectedMs: state.bothConnectedMs,
  };
  const me = next[side];
  me.joinedAt ??= now;

  const previous = mine.lastPingAt;
  const continuing =
    previous !== undefined &&
    mine.segmentStart !== undefined &&
    now - previous <= maxPingGapMs(policy);
  if (continuing && previous !== undefined) {
    const start = Math.max(previous, slot.startsAt);
    const end = Math.min(now, slot.endsAt);
    if (end > start) {
      me.connectedMs += end - start;
      if (theirs.segmentStart !== undefined && theirs.lastPingAt !== undefined) {
        next.bothConnectedMs += overlapMs(start, end, theirs.segmentStart, theirs.lastPingAt);
      }
    }
  } else {
    me.segmentStart = now;
  }
  me.lastPingAt = now;
  if (ended) {
    me.segmentStart = undefined;
    me.lastPingAt = undefined;
  }
  return next;
}

export function isVerified(
  attendance: { bothConnectedMs: number },
  slot: { startsAt: number; endsAt: number },
  policy: CallPolicy,
): boolean {
  const slotMs = slot.endsAt - slot.startsAt;
  return slotMs > 0 && attendance.bothConnectedMs * 10_000 >= slotMs * policy.verifiedShareBp;
}

// --- Connection quality (decision G2) ---

export type QualityLevel = 'good' | 'weak' | 'bad';

export interface QualitySample {
  /** Round-trip time in ms, if known. */
  rttMs?: number;
  /** Share of packets lost over the last window, 0 to 1. */
  lossRatio?: number;
  /** Available outgoing bitrate in bits per second, if known. */
  availableBitrate?: number;
}

export function classifyQuality(sample: QualitySample): QualityLevel {
  const rtt = sample.rttMs ?? 0;
  const loss = sample.lossRatio ?? 0;
  const bitrate = sample.availableBitrate;
  if (loss >= 0.1 || rtt >= 800 || (bitrate !== undefined && bitrate < 150_000)) return 'bad';
  if (loss >= 0.03 || rtt >= 300 || (bitrate !== undefined && bitrate < 500_000)) return 'weak';
  return 'good';
}

/** Steps of the automatic downgrade; the floor is 360p at 15 fps (plan/05). */
export interface VideoTier {
  maxBitrate: number;
  scaleResolutionDownBy: number;
  maxFramerate: number;
}

export const VIDEO_TIERS: readonly VideoTier[] = [
  { maxBitrate: 2_500_000, scaleResolutionDownBy: 1, maxFramerate: 30 },
  { maxBitrate: 1_200_000, scaleResolutionDownBy: 1, maxFramerate: 30 },
  { maxBitrate: 600_000, scaleResolutionDownBy: 1.5, maxFramerate: 24 },
  { maxBitrate: 300_000, scaleResolutionDownBy: 2, maxFramerate: 15 },
];

/** A window of recent quality levels decides the tier: down on sustained bad, up on a good run. */
export function nextTier(current: number, recent: readonly QualityLevel[], windowSize = 3): number {
  if (recent.length < windowSize) return current;
  const window = recent.slice(-windowSize);
  const last = VIDEO_TIERS.length - 1;
  if (window.every((level) => level !== 'good')) return Math.min(current + 1, last);
  if (window.every((level) => level === 'good')) return Math.max(current - 1, 0);
  return current;
}

/** The studio suggests audio only when the indicator stays bad this long. */
export const AUDIO_ONLY_SUGGEST_MS = 20_000;
/** Ask for a rejoin when an ICE restart has not helped within this time. */
export const REJOIN_AFTER_MS = 15_000;
/** The impolite side restarts ICE after the connection has been disconnected this long. */
export const ICE_RESTART_AFTER_MS = 5_000;
