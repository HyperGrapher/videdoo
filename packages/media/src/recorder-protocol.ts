/** What the recorder's Worker and the page say to each other (plan/07). */

export interface RecorderConfig {
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
  audioBitrate: number;
  keyFrameIntervalSec: number;
  fragmentSec: number;
}

export type ToRecorderWorker =
  | {
      type: 'start';
      video: ReadableStream<VideoFrame>;
      /** Null records a silent file with no audio track (the mix always exists in the studio). */
      audio: ReadableStream<AudioData> | null;
      config: RecorderConfig;
    }
  /** The page has written chunk `id`; `ok` false means it could not (disk full, closed). */
  | { type: 'ack'; id: number; ok: boolean }
  | { type: 'stop' };

export type FromRecorderWorker =
  | { type: 'started'; videoCodec: string; audioCodec: string | null }
  /** The wall-clock time (ms since the epoch) of the first recorded frame: `recordings.startedAt`. */
  | { type: 'first-frame'; at: number }
  /** A piece of the fragmented MP4; `data` is transferred. */
  | { type: 'chunk'; id: number; data: Uint8Array<ArrayBuffer>; position: number }
  | { type: 'stopped'; durationSec: number; bytes: number }
  | { type: 'error'; message: string };
