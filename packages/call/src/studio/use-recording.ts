import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { Recorder, useCallStore, type Compositor } from '@videdoo/media';
import { RECORDING, type RecordingHandle } from '@videdoo/shared/desktop-bridge';
import { useMutation } from 'convex/react';
import { useCallback, useEffect, useRef } from 'react';
import { useRecordingBackend } from '../host';

interface Running {
  recorder: Recorder;
  handle: RecordingHandle;
}

/** Why a recording failed, as a code the studio can turn into a sentence. */
function failureCode(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (message === 'NO_VIDEO_ENCODER' || message === 'NO_AUDIO_ENCODER') return message;
  if (message === 'WRITE_FAILED') return message;
  return 'UNKNOWN';
}

/**
 * Records the lesson (plan/07): in the desktop app to disk, in a browser to its storage. It starts when the call connects, keeps going
 * through reconnects (one file, never split), and stops, joins and checks the file when the
 * teacher leaves or the room closes. Where the host has no recording backend (the plain browser
 * studio of the tests) nothing is recorded. A failure never touches the call: the lesson goes on and the studio says
 * the recording stopped.
 *
 * `announce` tells the student's room whether a recording is running (the "Recording" badge).
 */
export function useRecording({
  lessonId,
  joined,
  compositor,
  recordingTrack,
  announce,
}: {
  lessonId: Id<'lessons'>;
  joined: boolean;
  compositor: Compositor | null;
  recordingTrack: () => MediaStreamTrack | null;
  announce: (recording: boolean) => void;
}) {
  const store = useCallStore;
  const link = useCallStore((s) => s.link);
  const backend = useRecordingBackend();
  const markStarted = useMutation(api.recordings.markStarted);
  const running = useRef<Running | null>(null);
  const starting = useRef(false);
  const announceRef = useRef(announce);
  useEffect(() => {
    announceRef.current = announce;
  }, [announce]);

  const stop = useCallback(async () => {
    const bridge = backend;
    const current = running.current;
    if (!bridge || !current) return;
    running.current = null;
    // A recording that broke stays reported as broken, even though what reached the disk is kept.
    const broken = store.getState().recordingStatus === 'failed';
    if (!broken) store.getState().set({ recordingStatus: 'finalizing' });
    store.getState().set({ recording: false });
    announceRef.current(false);
    try {
      await current.recorder.stop();
    } catch {
      // The recorder broke earlier and said so; what reached the disk is still joined below.
    }
    try {
      const result = await bridge.finalize(current.handle);
      store.getState().set({
        recordingSavedSec: result.durationSec,
        ...(broken ? {} : { recordingStatus: 'saved' as const }),
      });
    } catch (error) {
      store.getState().set({
        recordingStatus: 'failed',
        recordingFailure: error instanceof Error ? error.message : 'UNKNOWN',
      });
    }
  }, [backend, store]);

  // Start when the call connects (decision 19: every lesson is recorded, with a notice).
  useEffect(() => {
    const bridge = backend;
    if (!bridge || !compositor || !joined || link !== 'connected') return;
    if (running.current || starting.current) return;
    // A recording that broke does not start again by itself at the next reconnect.
    if (store.getState().recordingStatus === 'failed') return;
    const audio = recordingTrack();
    starting.current = true;
    store.getState().set({ recordingStatus: 'starting', recordingFailure: null });
    void (async () => {
      let opened: RecordingHandle | null = null;
      try {
        opened = await bridge.open(lessonId);
        const handle = opened;
        const recorder = new Recorder({
          video: compositor.track,
          audio,
          config: {
            width: RECORDING.width,
            height: RECORDING.height,
            fps: RECORDING.fps,
            videoBitrate: RECORDING.videoBitrate,
            audioBitrate: RECORDING.audioBitrate,
            keyFrameIntervalSec: RECORDING.keyFrameIntervalSec,
            fragmentSec: RECORDING.fragmentSec,
          },
          write: (bytes, position) => bridge.writeChunk(handle, bytes, position),
          onFirstFrame: (at) => {
            store.getState().set({ recordingStatus: 'recording', recordingStartedAt: at });
            store.getState().set({ recording: true });
            announceRef.current(true);
            // The server turns chat times into video positions with this (decision G5).
            void markStarted({ lessonId, startedAt: at }).catch(() => {});
          },
          onError: (message) => {
            console.error('Recording failed:', message);
            store.getState().set({
              recordingStatus: 'failed',
              recordingFailure: failureCode(new Error(message)),
              recording: false,
            });
            announceRef.current(false);
          },
        });
        running.current = { recorder, handle };
        await recorder.start();
      } catch (error) {
        running.current = null;
        store.getState().set({
          recordingStatus: 'failed',
          recordingFailure: failureCode(error),
          recording: false,
        });
        announceRef.current(false);
        // Nothing was recorded, so nothing is left to join; an empty part is removed by finalize's check.
        if (opened) void bridge.finalize(opened).catch(() => {});
      } finally {
        starting.current = false;
      }
    })();
  }, [backend, compositor, joined, link, lessonId, markStarted, recordingTrack, store]);

  // Leaving the call (or the room closing) ends the recording and joins the file.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    if (!joined && running.current) void stop();
  }, [joined, stop]);
  useEffect(
    () => () => {
      void stop();
    },
    [stop],
  );
}
