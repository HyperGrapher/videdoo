import type { DataChannelMessage } from '@videdoo/shared';
import type {
  FromWorker,
  SourceSettings,
  ToWorker,
  VideoSourceName,
  WorkerStats,
} from './compositor-protocol';
import type { LayoutPreset, PipCorner } from './layouts';

// Insertable Streams for MediaStreamTrack (Chromium): not in TypeScript's DOM library yet. Declared
// here, in the module, so every package that compiles this file sees it.
declare class MediaStreamTrackProcessor {
  constructor(init: { track: MediaStreamTrack; maxBufferSize?: number });
  readonly readable: ReadableStream<VideoFrame>;
}

export interface CompositorOptions {
  width?: number;
  height?: number;
  fps?: number;
}

/**
 * The program feed (plan/05): one canvas that is both sent to the student and, in M10, recorded.
 * The drawing happens in a Worker on an OffscreenCanvas; this class owns the canvas element, hands
 * the camera and screen frames to the worker, and exposes the canvas as a video track.
 */
export class Compositor {
  readonly canvas: HTMLCanvasElement;
  readonly track: MediaStreamTrack;
  readonly width: number;
  readonly height: number;
  private readonly worker: Worker;
  private readonly waiting = new Map<number, (stats: WorkerStats) => void>();
  private nextId = 1;
  private disposed = false;

  constructor(options: CompositorOptions = {}) {
    this.width = options.width ?? 1280;
    this.height = options.height ?? 720;
    const fps = options.fps ?? 30;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    // The page keeps the element (it shows the preview); the worker draws on its offscreen half.
    const offscreen = this.canvas.transferControlToOffscreen();
    this.track = this.canvas.captureStream(fps).getVideoTracks()[0]!;
    this.worker = new Worker(new URL('./compositor.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (event: MessageEvent<FromWorker>) => {
      const reply = event.data;
      if (reply.type === 'stats') {
        this.waiting.get(reply.id)?.(reply.stats);
        this.waiting.delete(reply.id);
      }
    };
    this.post({ type: 'init', canvas: offscreen, width: this.width, height: this.height, fps }, [
      offscreen,
    ]);
  }

  private post(message: ToWorker, transfer: Transferable[] = []): void {
    if (!this.disposed) this.worker.postMessage(message, transfer);
  }

  /** A camera or screen track (null removes it). The frames go straight to the worker. */
  setSource(name: VideoSourceName, track: MediaStreamTrack | null): void {
    if (!track) {
      this.post({ type: 'source', name, readable: null });
      return;
    }
    const { readable } = new MediaStreamTrackProcessor({ track });
    this.post({ type: 'source', name, readable }, [readable]);
  }

  setSourceSettings(name: VideoSourceName, settings: SourceSettings): void {
    this.post({ type: 'settings', name, settings });
  }

  setSlide(bitmap: ImageBitmap | null): void {
    this.post({ type: 'slide', bitmap }, bitmap ? [bitmap] : []);
  }

  setPlaceholder(name: string, photo: ImageBitmap | null): void {
    this.post({ type: 'placeholder', name, photo }, photo ? [photo] : []);
  }

  setLayout(preset: LayoutPreset, pip: PipCorner = 'bottom-right'): void {
    this.post({ type: 'layout', preset, pip });
  }

  /** `slide.open`, `slide.page` and `stroke.*`: what the program feed draws as ink. */
  applyMessage(message: DataChannelMessage): void {
    this.post({ type: 'message', message });
  }

  stats(): Promise<WorkerStats> {
    return new Promise((resolve) => {
      const id = this.nextId++;
      this.waiting.set(id, resolve);
      this.post({ type: 'stats', id });
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.post({ type: 'stop' });
    this.disposed = true;
    this.track.stop();
    this.worker.terminate();
  }
}
