import { describe, expect, it } from 'vitest';
import {
  LAYOUT_HOTKEYS,
  LAYOUT_PRESETS,
  fitRect,
  isDrawingSurface,
  pipRect,
  planLayout,
  toSlidePoint,
  type Availability,
} from './layouts';

const size = { w: 1280, h: 720 };
const all: Availability = { slide: true, camera: true, camera2: true, screen: true };
const none: Availability = { slide: false, camera: false, camera2: false, screen: false };

describe('hotkeys', () => {
  it('maps 1 to 6 to the six presets, in the plan’s order', () => {
    expect(Object.keys(LAYOUT_HOTKEYS)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(LAYOUT_HOTKEYS['1']).toBe('slides_face');
    expect(LAYOUT_HOTKEYS['6']).toBe('screen_only');
    expect(new Set(Object.values(LAYOUT_HOTKEYS)).size).toBe(LAYOUT_PRESETS.length);
  });
});

describe('planLayout', () => {
  it('slides + face: the slide fills the feed and the camera is a corner overlay', () => {
    const plan = planLayout('slides_face', size, all);
    expect(plan.main).toEqual({ source: 'slide', rect: { x: 0, y: 0, w: 1280, h: 720 } });
    expect(plan.overlay?.source).toBe('camera');
    expect(plan.overlay!.rect.x + plan.overlay!.rect.w).toBeLessThan(1280);
    expect(plan.overlay!.rect.y + plan.overlay!.rect.h).toBeLessThan(720);
  });

  it('screen + face and notebook + face use the right main source', () => {
    expect(planLayout('screen_face', size, all).main.source).toBe('screen');
    expect(planLayout('notebook_face', size, all).main.source).toBe('camera2');
    expect(planLayout('notebook_face', size, all).overlay?.source).toBe('camera');
  });

  it('face only and screen only have no overlay', () => {
    expect(planLayout('face_only', size, all)).toMatchObject({
      main: { source: 'camera' },
      overlay: null,
    });
    expect(planLayout('screen_only', size, all)).toMatchObject({
      main: { source: 'screen' },
      overlay: null,
    });
  });

  it('side by side: slide (or screen) on the left half, camera on the right half', () => {
    const plan = planLayout('side_by_side', size, all);
    expect(plan.main).toEqual({ source: 'slide', rect: { x: 0, y: 0, w: 640, h: 720 } });
    expect(plan.overlay).toEqual({ source: 'camera', rect: { x: 640, y: 0, w: 640, h: 720 } });
    expect(planLayout('side_by_side', size, { ...all, slide: false }).main.source).toBe('screen');
  });

  it('shows the placeholder card when the main source is missing', () => {
    for (const preset of LAYOUT_PRESETS) {
      expect(planLayout(preset, size, none).main.source).toBe('placeholder');
      expect(planLayout(preset, size, none).overlay).toBeNull();
    }
  });

  it('drops the face overlay when there is no camera', () => {
    expect(planLayout('slides_face', size, { ...all, camera: false }).overlay).toBeNull();
  });

  it('moves the overlay to the chosen corner', () => {
    const corners = (['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const).map(
      (corner) => pipRect(size, corner),
    );
    expect(corners[0]!.x).toBeLessThan(corners[1]!.x);
    expect(corners[0]!.y).toBeLessThan(corners[2]!.y);
    expect(corners[3]).toEqual({ ...corners[3]!, x: corners[1]!.x, y: corners[2]!.y });
    expect(planLayout('slides_face', size, all, 'top-left').overlay!.rect).toEqual(corners[0]);
  });

  it('only a slide, board or image main source can be drawn on', () => {
    expect(isDrawingSurface(planLayout('slides_face', size, all))).toBe(true);
    expect(isDrawingSurface(planLayout('side_by_side', size, all))).toBe(true);
    expect(isDrawingSurface(planLayout('screen_face', size, all))).toBe(false);
    expect(isDrawingSurface(planLayout('face_only', size, all))).toBe(false);
    expect(isDrawingSurface(planLayout('slides_face', size, { ...all, slide: false }))).toBe(false);
  });
});

describe('fitRect', () => {
  const box = { x: 0, y: 0, w: 1280, h: 720 };
  it('centres a taller page with bars on the sides', () => {
    const rect = fitRect({ w: 595, h: 842 }, box);
    expect(rect.h).toBe(720);
    expect(rect.x).toBeGreaterThan(0);
    expect(rect.x * 2 + rect.w).toBeCloseTo(1280);
  });
  it('fills the box for the same aspect', () => {
    expect(fitRect({ w: 1920, h: 1080 }, box)).toEqual(box);
  });
  it('returns the box for an empty content size', () => {
    expect(fitRect({ w: 0, h: 0 }, box)).toEqual(box);
  });
});

describe('toSlidePoint', () => {
  const slide = { x: 100, y: 50, w: 400, h: 300 };
  it('normalises a point inside the slide to 0-1', () => {
    expect(toSlidePoint({ x: 300, y: 200 }, slide)).toEqual({ x: 0.5, y: 0.5 });
    expect(toSlidePoint({ x: 100, y: 50 }, slide)).toEqual({ x: 0, y: 0 });
  });
  it('is null outside the slide', () => {
    expect(toSlidePoint({ x: 99, y: 200 }, slide)).toBeNull();
    expect(toSlidePoint({ x: 300, y: 351 }, slide)).toBeNull();
  });
});
