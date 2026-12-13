import type { DataChannelMessage } from '@videdoo/shared';
import type { LayoutPreset, PipCorner } from './layouts';

/** Per-camera picture settings (plan/05 "Second camera"): crop in 0-1 of the source, rotate, contrast. */
export interface SourceSettings {
  crop?: { x: number; y: number; w: number; h: number };
  rotate?: 0 | 90 | 180 | 270;
  /** 1 = unchanged. */
  contrast?: number;
}

export type VideoSourceName = 'camera' | 'camera2' | 'screen';

export type ToWorker =
  | { type: 'init'; canvas: OffscreenCanvas; width: number; height: number; fps: number }
  | { type: 'source'; name: VideoSourceName; readable: ReadableStream<VideoFrame> | null }
  | { type: 'settings'; name: VideoSourceName; settings: SourceSettings }
  | { type: 'slide'; bitmap: ImageBitmap | null }
  | { type: 'placeholder'; name: string; photo: ImageBitmap | null }
  | { type: 'layout'; preset: LayoutPreset; pip: PipCorner }
  /** slide.open, slide.page and stroke.* messages: the worker keeps its own StrokeBoard. */
  | { type: 'message'; message: DataChannelMessage }
  | { type: 'stats'; id: number }
  | { type: 'stop' };

export interface WorkerStats {
  /** Frames drawn on the program canvas. */
  framesDrawn: number;
  /** Frames received per video source. */
  framesIn: Record<VideoSourceName, number>;
  /** Which source fills the main area right now. */
  main: string;
  hasOverlay: boolean;
  inkStrokes: number;
}

export type FromWorker = { type: 'stats'; id: number; stats: WorkerStats };
