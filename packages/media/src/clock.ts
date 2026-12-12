/**
 * A clock that follows the server's. Both sides of a lesson read the offset once, when the room
 * loads, so the timer agrees on both screens even if a computer's clock is off (decision G1).
 */
export interface ServerClock {
  now(): number;
  /** Server time minus local time, in ms. */
  offsetMs: number;
}

export function createServerClock(
  serverNow: number,
  localNow: () => number = Date.now,
  receivedAt: number = localNow(),
): ServerClock {
  const offsetMs = serverNow - receivedAt;
  return { offsetMs, now: () => localNow() + offsetMs };
}
