import type { FromRecorderWorker, RecorderConfig, ToRecorderWorker } from './recorder-protocol';

// Insertable Streams for MediaStreamTrack (Chromium): not in TypeScript's DOM library yet.
declare class MediaStreamTrackProcessor<T extends VideoFrame | AudioData> {
  constructor(init: { track: MediaStreamTrack; maxBufferSize?: number });
  readonly readable: ReadableStream<T>;
}

export interface RecorderOptions {
  /** The program feed (the compositor's canvas track). */
  video: MediaStreamTrack;
  /** The recording mix (program audio + the student's voice). */
  audio: MediaStreamTrack | null;
  config: RecorderConfig;
  /** Puts a piece of the fragmented MP4 on disk. Pieces come in order. */
  write: (bytes: Uint8Array, position: number) => Promise<void>;
  /** The wall-clock time of the first recorded frame (decision G5). */
  onFirstFrame?: (at: number) => void;
  /** The recording broke (disk full, encoder failed). The call goes on. */
  onError?: (message: string) => void;
}

export interface RecorderStarted {
  videoCodec: string;
  audioCodec: string | null;
}

export interface RecorderStopped {
  durationSec: number;
  bytes: number;
}

/**
 * Records the program feed and the recording mix to a fragmented MP4 (plan/07). The encoding runs
 * in a Worker; this class hands it the frames and puts what it makes on disk through `write`.
 */
export class Recorder {
  private readonly worker: Worker;
  private starting: {
    resolve: (value: RecorderStarted) => void;
    reject: (e: Error) => void;
  } | null = null;
  private stopping: {
    resolve: (value: RecorderStopped) => void;
    reject: (e: Error) => void;
  } | null = null;
  private writes: Promise<unknown> = Promise.resolve();
  private failed = false;
  private done = false;

  constructor(private readonly options: RecorderOptions) {
    this.worker = new Worker(new URL('./recorder.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent<FromRecorderWorker>) => this.onMessage(event.data);
    this.worker.onerror = (event) => this.fail(event.message || 'RECORDER_WORKER_FAILED');
  }

  /** Starts the encoder; resolves with the codecs it chose, rejects when none can encode. */
  start(): Promise<RecorderStarted> {
    const { video, audio, config } = this.options;
    const videoReadable = new MediaStreamTrackProcessor<VideoFrame>({ track: video }).readable;
    const audioReadable = audio
      ? new MediaStreamTrackProcessor<AudioData>({ track: audio }).readable
      : null;
    const ready = new Promise<RecorderStarted>((resolve, reject) => {
      this.starting = { resolve, reject };
    });
    const transfer: Transferable[] = [videoReadable];
    if (audioReadable) transfer.push(audioReadable);
    this.send({ type: 'start', video: videoReadable, audio: audioReadable, config }, transfer);
    return ready;
  }

  /** Stops, finishes the file's last fragment and resolves when everything is written. */
  stop(): Promise<RecorderStopped> {
    if (this.done) return Promise.resolve({ durationSec: 0, bytes: 0 });
    const finished = new Promise<RecorderStopped>((resolve, reject) => {
      this.stopping = { resolve, reject };
    });
    this.send({ type: 'stop' });
    return finished;
  }

  private send(message: ToRecorderWorker, transfer: Transferable[] = []): void {
    this.worker.postMessage(message, transfer);
  }

  private onMessage(message: FromRecorderWorker): void {
    switch (message.type) {
      case 'started':
        this.starting?.resolve({ videoCodec: message.videoCodec, audioCodec: message.audioCodec });
        this.starting = null;
        break;
      case 'first-frame':
        this.options.onFirstFrame?.(message.at);
        break;
      case 'chunk': {
        // One at a time, in order; the Worker waits for the answer before making the next.
        const { id, data, position } = message;
        this.writes = this.writes.then(async () => {
          try {
            await this.options.write(data, position);
            this.send({ type: 'ack', id, ok: true });
          } catch {
            this.send({ type: 'ack', id, ok: false });
          }
        });
        break;
      }
      case 'stopped':
        this.finish();
        void this.writes.then(() =>
          this.stopping?.resolve({ durationSec: message.durationSec, bytes: message.bytes }),
        );
        break;
      case 'error':
        this.fail(message.message);
        break;
    }
  }

  private fail(message: string): void {
    if (this.failed) return;
    this.failed = true;
    const error = new Error(message);
    this.starting?.reject(error);
    this.starting = null;
    this.stopping?.reject(error);
    this.stopping = null;
    this.options.onError?.(message);
    this.finish();
  }

  private finish(): void {
    this.done = true;
    this.worker.terminate();
  }
}
