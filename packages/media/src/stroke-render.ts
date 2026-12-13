import { getStroke } from 'perfect-freehand';
import { HIGHLIGHTER_ALPHA, type Stroke } from '@videdoo/shared';
import type { Rect } from './layouts';

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** The outline of a freehand stroke as a smooth closed path (the recipe from perfect-freehand). */
export function outlinePath(outline: number[][]): string {
  if (outline.length < 4) return '';
  const first = outline[0]!;
  const parts: string[] = [`M ${first[0]!.toFixed(2)} ${first[1]!.toFixed(2)} Q`];
  for (let i = 0; i < outline.length; i += 1) {
    const [x0, y0] = outline[i]!;
    const [x1, y1] = outline[(i + 1) % outline.length]!;
    parts.push(
      `${x0!.toFixed(2)} ${y0!.toFixed(2)} ${((x0! + x1!) / 2).toFixed(2)} ${((y0! + y1!) / 2).toFixed(2)}`,
    );
  }
  parts.push('Z');
  return parts.join(' ');
}

/** Draws strokes into `rect` (the slide's place on the canvas). Points are 0-1 in the slide. */
export function drawStrokes(ctx: Ctx2D, strokes: readonly Stroke[], rect: Rect): void {
  for (const stroke of strokes) {
    if (stroke.points.length === 0) continue;
    const size = Math.max(1, stroke.width * rect.w);
    const outline = getStroke(
      stroke.points.map(([x, y, pressure]) => [rect.x + x * rect.w, rect.y + y * rect.h, pressure]),
      {
        size,
        thinning: stroke.tool === 'highlighter' ? 0 : 0.5,
        smoothing: 0.5,
        streamline: 0.5,
        simulatePressure: false,
        last: stroke.done,
      },
    );
    const d = outlinePath(outline);
    if (!d) {
      // A dot: one point, or points too close together for an outline.
      const [x, y] = stroke.points[0]!;
      ctx.save();
      ctx.fillStyle = stroke.color;
      ctx.globalAlpha = stroke.tool === 'highlighter' ? HIGHLIGHTER_ALPHA : 1;
      ctx.beginPath();
      ctx.arc(rect.x + x * rect.w, rect.y + y * rect.h, size / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }
    ctx.save();
    ctx.fillStyle = stroke.color;
    ctx.globalAlpha = stroke.tool === 'highlighter' ? HIGHLIGHTER_ALPHA : 1;
    ctx.fill(new Path2D(d));
    ctx.restore();
  }
}

/** Student ink goes under the teacher's, as in the program feed (plan/05 "Student pen"). */
export function drawInkLayers(ctx: Ctx2D, strokes: readonly Stroke[], rect: Rect): void {
  drawStrokes(
    ctx,
    strokes.filter((stroke) => stroke.author === 'student'),
    rect,
  );
  drawStrokes(
    ctx,
    strokes.filter((stroke) => stroke.author === 'teacher'),
    rect,
  );
}
