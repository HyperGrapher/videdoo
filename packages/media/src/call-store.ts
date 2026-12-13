import { create } from 'zustand';
import type { QualityLevel } from '@videdoo/shared';
import type { LinkState } from './peer';
import type { DeviceFailure } from './devices';

/**
 * Client-only call state, one store for the call feature (server data stays in Convex queries).
 * The student room and the studio both read it; `reset()` clears it when the room is left.
 */
export interface CallState {
  link: LinkState;
  quality: QualityLevel;
  rttMs: number | null;
  lossRatio: number | null;
  videoTier: number;
  /** My own Audio only switch. */
  audioOnly: boolean;
  /** The other side's switch (the connection runs without video either way). */
  remoteAudioOnly: boolean;
  suggestAudioOnly: boolean;
  micOn: boolean;
  cameraOn: boolean;
  micFailure: DeviceFailure | null;
  cameraFailure: DeviceFailure | null;
  /** Data channel round trip, from ping and reply. */
  channelRttMs: number | null;
  messagesReceived: number;
  /** How many times the data channel has opened; a new value means a (re)joined connection. */
  channelOpens: number;
  videoFramesDecoded: number;
  audioPacketsReceived: number;
  joined: boolean;
  /** The studio says it is recording (shown to the student). */
  recording: boolean;
  /** The teacher's own recorder (desktop app only): where it is and what went wrong. */
  recordingStatus: 'off' | 'starting' | 'recording' | 'finalizing' | 'saved' | 'failed';
  /** An error code (`NO_VIDEO_ENCODER`, `WRITE_FAILED`, ...) when `recordingStatus` is `failed`. */
  recordingFailure: string | null;
  /** UTC ms of the first recorded frame, and the length of what was saved. */
  recordingStartedAt: number | null;
  recordingSavedSec: number | null;
  /** What the studio's `state` message says: the layout preset, screen share and the student pen. */
  layout: string;
  screenShare: boolean;
  studentPen: boolean;
  /** The studio's own program feed: frames drawn and ink strokes in it (shown in the details). */
  programFrames: number;
  programInk: number;
  set: (patch: Partial<Omit<CallState, 'set' | 'reset'>>) => void;
  reset: () => void;
}

const initial: Omit<CallState, 'set' | 'reset'> = {
  link: 'idle',
  quality: 'good',
  rttMs: null,
  lossRatio: null,
  videoTier: 0,
  audioOnly: false,
  remoteAudioOnly: false,
  suggestAudioOnly: false,
  micOn: true,
  cameraOn: true,
  micFailure: null,
  cameraFailure: null,
  channelRttMs: null,
  messagesReceived: 0,
  channelOpens: 0,
  videoFramesDecoded: 0,
  audioPacketsReceived: 0,
  joined: false,
  recording: false,
  recordingStatus: 'off',
  recordingFailure: null,
  recordingStartedAt: null,
  recordingSavedSec: null,
  layout: 'face_only',
  screenShare: false,
  studentPen: false,
  programFrames: 0,
  programInk: 0,
};

export const useCallStore = create<CallState>((set) => ({
  ...initial,
  set: (patch) => set(patch),
  reset: () => set({ ...initial }),
}));
