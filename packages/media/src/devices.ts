/**
 * Browser devices for a call (plan/05 "Screen-share-only mode", "Mic defaults"). Nothing here
 * blocks the lesson: every request can fail, and the caller carries on without that device.
 */

/** Every microphone request asks for echo cancellation, noise suppression and gain control. */
export const MIC_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

export const CAMERA_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 30, max: 30 },
};

export type DeviceKind = 'audio' | 'video';
export type DeviceFailure = 'denied' | 'not_found' | 'in_use' | 'unsupported' | 'unknown';

export interface DeviceResult {
  stream: MediaStream | null;
  failure: DeviceFailure | null;
}

export function classifyDeviceError(error: unknown): DeviceFailure {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'not_found';
  if (name === 'NotReadableError' || name === 'AbortError') return 'in_use';
  if (name === 'TypeError') return 'unsupported';
  return 'unknown';
}

export async function openDevice(kind: DeviceKind, deviceId?: string): Promise<DeviceResult> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return { stream: null, failure: 'unsupported' };
  }
  const base = kind === 'audio' ? MIC_CONSTRAINTS : CAMERA_CONSTRAINTS;
  const constraints: MediaStreamConstraints =
    kind === 'audio'
      ? { audio: deviceId ? { ...base, deviceId: { exact: deviceId } } : base }
      : { video: deviceId ? { ...base, deviceId: { exact: deviceId } } : base };
  try {
    return { stream: await navigator.mediaDevices.getUserMedia(constraints), failure: null };
  } catch (error) {
    return { stream: null, failure: classifyDeviceError(error) };
  }
}

export interface DeviceList {
  microphones: MediaDeviceInfo[];
  cameras: MediaDeviceInfo[];
}

export async function listDevices(): Promise<DeviceList> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return { microphones: [], cameras: [] };
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  return {
    microphones: devices.filter((device) => device.kind === 'audioinput'),
    cameras: devices.filter((device) => device.kind === 'videoinput'),
  };
}

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((track) => track.stop());
}

/** The root-mean-square level of a block of samples, 0 (silence) to 1. */
export function rmsLevel(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i] ?? 0;
    sum += sample * sample;
  }
  return Math.min(1, Math.sqrt(sum / samples.length));
}

/**
 * A microphone level meter for the device check. It reads an analyser on a timer (not
 * requestAnimationFrame, which stops when the window is hidden).
 */
export function startLevelMeter(
  stream: MediaStream,
  onLevel: (level: number) => void,
  intervalMs = 100,
): { stop: () => void } {
  const Context =
    globalThis.AudioContext ??
    (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context || stream.getAudioTracks().length === 0) return { stop: () => {} };
  const context = new Context();
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const buffer = new Float32Array(analyser.fftSize);
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(buffer);
    onLevel(rmsLevel(buffer));
  }, intervalMs);
  return {
    stop: () => {
      clearInterval(timer);
      source.disconnect();
      void context.close();
    },
  };
}

/** An audio track that carries silence, so a recording or a call has audio with no microphone. */
export function createSilentAudioTrack(): MediaStreamTrack | null {
  const Context =
    globalThis.AudioContext ??
    (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) return null;
  const context = new Context();
  const destination = context.createMediaStreamDestination();
  return destination.stream.getAudioTracks()[0] ?? null;
}
