/** How the desktop app's tech check for teacher applications turns measurements into a verdict. */

export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface TechCheckInput {
  cameraOk: boolean;
  microphoneOk: boolean;
  /** Median round trip to the server, in ms; null when it could not be measured. */
  rttMs: number | null;
  /** A relay (TURN) candidate was found, so a strict firewall cannot block the call. */
  turnOk: boolean;
  /** Upload speed to our storage in megabits per second; null when it could not be measured. */
  uploadMbps: number | null;
}

export const TECH_CHECK_LIMITS = {
  /** Recordings are uploaded after each lesson; below this the deadline would be at risk. */
  minUploadMbps: 2,
  /** Speeds below this still pass, with a warning. */
  goodUploadMbps: 5,
  maxRttMs: 400,
  goodRttMs: 150,
} as const;

export interface TechCheckResult {
  camera: CheckStatus;
  microphone: CheckStatus;
  network: CheckStatus;
  turn: CheckStatus;
  upload: CheckStatus;
  /** Camera, microphone, network and upload all pass or warn. TURN alone never blocks. */
  passed: boolean;
}

export function evaluateTechCheck(input: TechCheckInput): TechCheckResult {
  const camera: CheckStatus = input.cameraOk ? 'pass' : 'fail';
  const microphone: CheckStatus = input.microphoneOk ? 'pass' : 'fail';
  const network: CheckStatus =
    input.rttMs === null || input.rttMs > TECH_CHECK_LIMITS.maxRttMs
      ? 'fail'
      : input.rttMs > TECH_CHECK_LIMITS.goodRttMs
        ? 'warn'
        : 'pass';
  const upload: CheckStatus =
    input.uploadMbps === null || input.uploadMbps < TECH_CHECK_LIMITS.minUploadMbps
      ? 'fail'
      : input.uploadMbps < TECH_CHECK_LIMITS.goodUploadMbps
        ? 'warn'
        : 'pass';
  // Without a relay, a student behind a strict firewall may not connect: worth a warning.
  const turn: CheckStatus = input.turnOk ? 'pass' : 'warn';
  const passed = [camera, microphone, network, upload].every((status) => status !== 'fail');
  return { camera, microphone, network, turn, upload, passed };
}

/** Megabits per second for `bytes` sent in `seconds`; null for a zero or negative duration. */
export function megabitsPerSecond(bytes: number, seconds: number): number | null {
  if (!(seconds > 0) || bytes < 0) return null;
  return (bytes * 8) / seconds / 1_000_000;
}
