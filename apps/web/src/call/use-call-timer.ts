import type { ServerClock } from '@videdoo/media';
import { callPhase, timeLeft, timerNotice, type CallPhase } from '@videdoo/shared';
import { useEffect, useRef, useState } from 'react';

interface RoomTiming {
  window: { opensAt: number; endsAt: number; closesAt: number; signalsUntil: number };
  endsAt: number;
  timerNoticeMin: number[];
}

/** A short soft tone for the 5 and 1 minute notices. Timers, not requestAnimationFrame. */
export function playChime(): void {
  const Context =
    globalThis.AudioContext ??
    (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) return;
  try {
    const context = new Context();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 660;
    gain.gain.value = 0.05;
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.25);
    oscillator.onended = () => void context.close();
  } catch {
    // No sound is not a problem.
  }
}

/**
 * The lesson clock for the room (decision G1): time left or over-time from the server-synced
 * clock, the 5 and 1 minute notices, and the phase of the room.
 */
export function useCallTimer(
  room: RoomTiming | undefined,
  clock: ServerClock | null,
  soundOn: boolean,
) {
  const [, setTick] = useState(0);
  const lastNotice = useRef<number | null>(null);
  const [notice, setNotice] = useState<number | null>(null);

  // Re-render every second; the time itself is read from the server-synced clock.
  useEffect(() => {
    if (!clock) return;
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => clearInterval(timer);
  }, [clock]);
  const now = clock ? clock.now() : null;

  const left = room && now !== null ? timeLeft(now, room.endsAt) : null;
  const phase: CallPhase | null = room && now !== null ? callPhase(now, room.window) : null;
  const due = room && left && !left.overtime ? timerNotice(left.ms, room.timerNoticeMin) : null;

  useEffect(() => {
    if (due === lastNotice.current) return;
    lastNotice.current = due;
    setNotice(due);
    if (due !== null && soundOn) playChime();
  }, [due, soundOn]);

  return { now, left, phase, notice };
}
