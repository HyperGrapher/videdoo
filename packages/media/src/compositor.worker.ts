import { StrokeBoard } from '@videdoo/shared';
import type { FromWorker, SourceSettings, ToWorker, VideoSourceName } from './compositor-protocol';
import {
  fitRect,
  planLayout,
  type Availability,
  type LayoutPreset,
  type PipCorner,
  type Placement,
  type Rect,
} from './layouts';
import { drawInkLayers } from './stroke-render';

// Drawing runs here, off the page's thread, driven by a timer: a hidden or minimised studio
// window stops requestAnimationFrame but not a Worker timer (plan/05 "Rendering loop").

interface WorkerScope {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker): void;
}
// Typed by hand: the "webworker" lib would redefine browser globals for the whole package.
const scope = self as unknown as WorkerScope;

let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
let size = { w: 1280, h: 720 };
let timer: ReturnType<typeof setInterval> | null = null;
let preset: LayoutPreset = 'face_only';
let pip: PipCorner = 'bottom-right';
let framesDrawn = 0;
const framesIn: Record<VideoSourceName, number> = { camera: 0, camera2: 0, screen: 0 };
const frames: Partial<Record<VideoSourceName, VideoFrame>> = {};
const readers: Partial<Record<VideoSourceName, ReadableStreamDefaultReader<VideoFrame>>> = {};
const settings: Partial<Record<VideoSourceName, SourceSettings>> = {};
let slide: ImageBitmap | null = null;
let placeholder: { name: string; photo: ImageBitmap | null } = { name: '', photo: null };
const board = new StrokeBoard();
let lastPlan: { main: string; overlay: boolean } = { main: 'placeholder', overlay: false };

function available(): Availability {
  return {
    slide: slide !== null,
    camera: frames.camera !== undefined,
    camera2: frames.camera2 !== undefined,
    screen: frames.screen !== undefined,
  };
}

async function pump(name: VideoSourceName, reader: ReadableStreamDefaultReader<VideoFrame>) {
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (readers[name] !== reader) {
        value.close();
        break;
      }
      frames[name]?.close();
      frames[name] = value;
      framesIn[name] += 1;
    }
  } catch {
    // The track ended or the stream was cancelled: the source simply disappears.
  }
}

function setSource(name: VideoSourceName, readable: ReadableStream<VideoFrame> | null) {
  const old = readers[name];
  delete readers[name];
  void old?.cancel().catch(() => undefined);
  frames[name]?.close();
  delete frames[name];
  if (!readable) return;
  const reader = readable.getReader();
  readers[name] = reader;
  void pump(name, reader);
}

function drawContent(
  context: OffscreenCanvasRenderingContext2D,
  image: VideoFrame | ImageBitmap,
  width: number,
  height: number,
  box: Rect,
  options: SourceSettings = {},
): Rect {
  const crop = options.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = crop.x * width;
  const sy = crop.y * height;
  const sw = Math.max(1, crop.w * width);
  const sh = Math.max(1, crop.h * height);
  const turns = options.rotate === 90 || options.rotate === 270;
  const content = turns ? { w: sh, h: sw } : { w: sw, h: sh };
  const fitted = fitRect(content, box);
  context.save();
  context.beginPath();
  context.rect(box.x, box.y, box.w, box.h);
  context.clip();
  if (options.contrast && options.contrast !== 1) context.filter = `contrast(${options.contrast})`;
  context.translate(fitted.x + fitted.w / 2, fitted.y + fitted.h / 2);
  if (options.rotate) context.rotate((options.rotate * Math.PI) / 180);
  const dw = turns ? fitted.h : fitted.w;
  const dh = turns ? fitted.w : fitted.h;
  context.drawImage(image, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  context.restore();
  return fitted;
}

function drawPlaceholder(context: OffscreenCanvasRenderingContext2D, box: Rect) {
  context.save();
  context.fillStyle = '#0f172a';
  context.fillRect(box.x, box.y, box.w, box.h);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const radius = Math.min(box.w, box.h) * 0.18;
  if (placeholder.photo) {
    context.save();
    context.beginPath();
    context.arc(cx, cy - radius * 0.3, radius, 0, Math.PI * 2);
    context.clip();
    context.drawImage(placeholder.photo, cx - radius, cy - radius * 1.3, radius * 2, radius * 2);
    context.restore();
  }
  context.fillStyle = '#f8fafc';
  context.textAlign = 'center';
  context.font = `600 ${Math.round(box.h * 0.07)}px sans-serif`;
  context.fillText(placeholder.name, cx, cy + radius * 1.2);
  context.restore();
}

function drawPlacement(
  context: OffscreenCanvasRenderingContext2D,
  placement: Placement,
): Rect | null {
  const { source, rect } = placement;
  if (source === 'slide' && slide) {
    return drawContent(context, slide, slide.width, slide.height, rect);
  }
  if (source === 'placeholder' || source === 'slide') {
    drawPlaceholder(context, rect);
    return null;
  }
  const frame = frames[source];
  if (!frame) {
    drawPlaceholder(context, rect);
    return null;
  }
  drawContent(context, frame, frame.displayWidth, frame.displayHeight, rect, settings[source]);
  return null;
}

function drawFrame() {
  if (!ctx || !canvas) return;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size.w, size.h);
  const plan = planLayout(preset, size, available(), pip);
  lastPlan = { main: plan.main.source, overlay: plan.overlay !== null };
  const slideRect = drawPlacement(ctx, plan.main);
  // Ink sits on the slide, under the face overlay.
  if (slideRect) drawInkLayers(ctx, board.strokes(), slideRect);
  if (plan.overlay) drawPlacement(ctx, plan.overlay);
  framesDrawn += 1;
}

function inkCount(): number {
  return board.strokes().length;
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  for (const name of ['camera', 'camera2', 'screen'] as const) setSource(name, null);
  slide?.close();
  slide = null;
}

scope.onmessage = (event) => {
  const message = event.data;
  switch (message.type) {
    case 'init': {
      canvas = message.canvas;
      ctx = canvas.getContext('2d');
      size = { w: message.width, h: message.height };
      if (timer) clearInterval(timer);
      timer = setInterval(drawFrame, Math.round(1000 / message.fps));
      drawFrame();
      break;
    }
    case 'source':
      setSource(message.name, message.readable);
      break;
    case 'settings':
      settings[message.name] = message.settings;
      break;
    case 'slide':
      slide?.close();
      slide = message.bitmap;
      break;
    case 'placeholder':
      placeholder = { name: message.name, photo: message.photo };
      break;
    case 'layout':
      preset = message.preset;
      pip = message.pip;
      break;
    case 'message': {
      const m = message.message;
      if (m.type === 'slide.open') board.openDeck(m.deckId, m.page);
      else if (m.type === 'slide.page') board.setPage(m.page);
      else board.apply(m);
      break;
    }
    case 'stats': {
      const reply: FromWorker = {
        type: 'stats',
        id: message.id,
        stats: {
          framesDrawn,
          framesIn: { ...framesIn },
          main: lastPlan.main,
          hasOverlay: lastPlan.overlay,
          inkStrokes: inkCount(),
        },
      };
      scope.postMessage(reply);
      break;
    }
    case 'stop':
      stop();
      break;
  }
};
