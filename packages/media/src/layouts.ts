/**
 * The program feed's layout presets (plan/05 "Program feed"). Pure geometry: given the preset and
 * which sources exist, which source goes where on the canvas.
 */
export const LAYOUT_PRESETS = [
  'slides_face',
  'screen_face',
  'notebook_face',
  'face_only',
  'side_by_side',
  'screen_only',
] as const;
export type LayoutPreset = (typeof LAYOUT_PRESETS)[number];

/** Hotkeys 1-6, in the order of the table in the plan. */
export const LAYOUT_HOTKEYS: Record<string, LayoutPreset> = Object.fromEntries(
  LAYOUT_PRESETS.map((preset, index) => [String(index + 1), preset]),
);

export type SourceName = 'slide' | 'camera' | 'camera2' | 'screen' | 'placeholder';
export type Availability = Record<Exclude<SourceName, 'placeholder'>, boolean>;
export type PipCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Placement {
  source: SourceName;
  rect: Rect;
}
export interface LayoutPlan {
  main: Placement;
  overlay: Placement | null;
}

export const PIP_WIDTH_SHARE = 0.24;
export const PIP_MARGIN_SHARE = 0.02;

export function pipRect(size: { w: number; h: number }, corner: PipCorner): Rect {
  const w = Math.round(size.w * PIP_WIDTH_SHARE);
  const h = Math.round((w * 9) / 16);
  const margin = Math.round(size.w * PIP_MARGIN_SHARE);
  const x = corner.endsWith('left') ? margin : size.w - w - margin;
  const y = corner.startsWith('top') ? margin : size.h - h - margin;
  return { x, y, w, h };
}

/** Which source fills the main area of a preset; a missing one becomes the placeholder card. */
function mainSourceFor(preset: LayoutPreset, have: Availability): SourceName {
  const wanted: Exclude<SourceName, 'placeholder'> =
    preset === 'slides_face'
      ? 'slide'
      : preset === 'screen_face' || preset === 'screen_only'
        ? 'screen'
        : preset === 'notebook_face'
          ? 'camera2'
          : preset === 'face_only'
            ? 'camera'
            : have.slide
              ? 'slide'
              : 'screen'; // side_by_side: the slide, or the screen when no deck is open
  return have[wanted] ? wanted : 'placeholder';
}

export function planLayout(
  preset: LayoutPreset,
  size: { w: number; h: number },
  have: Availability,
  pip: PipCorner = 'bottom-right',
): LayoutPlan {
  const full: Rect = { x: 0, y: 0, w: size.w, h: size.h };
  if (preset === 'side_by_side') {
    const half = Math.round(size.w / 2);
    return {
      main: { source: mainSourceFor(preset, have), rect: { x: 0, y: 0, w: half, h: size.h } },
      overlay: have.camera
        ? { source: 'camera', rect: { x: half, y: 0, w: size.w - half, h: size.h } }
        : null,
    };
  }
  const withFace =
    preset === 'slides_face' || preset === 'screen_face' || preset === 'notebook_face';
  return {
    main: { source: mainSourceFor(preset, have), rect: full },
    overlay: withFace && have.camera ? { source: 'camera', rect: pipRect(size, pip) } : null,
  };
}

/** The largest rectangle of the content's aspect ratio that fits in the box, centred. */
export function fitRect(content: { w: number; h: number }, box: Rect): Rect {
  if (content.w <= 0 || content.h <= 0) return box;
  const scale = Math.min(box.w / content.w, box.h / content.h);
  const w = content.w * scale;
  const h = content.h * scale;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** A pointer position inside the slide as 0-1 coordinates, or null when it is outside the slide. */
export function toSlidePoint(
  point: { x: number; y: number },
  slide: Rect,
): { x: number; y: number } | null {
  if (slide.w <= 0 || slide.h <= 0) return null;
  const x = (point.x - slide.x) / slide.w;
  const y = (point.y - slide.y) / slide.h;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x, y };
}

/** The student can draw only while a slide, board page or image is the main source. */
export function isDrawingSurface(plan: LayoutPlan): boolean {
  return plan.main.source === 'slide';
}
