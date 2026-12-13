import type { BoardKind } from '@videdoo/shared';

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** The pixel size of a board page (16:9, like the program feed). */
export const BOARD_ASPECT = 16 / 9;

/** Draws a blank, lined or squared board page (decision L4). The page is white so ink always reads. */
export function drawBoardPage(ctx: Ctx2D, kind: BoardKind, width: number, height: number): void {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = Math.max(1, width / 1280);
  if (kind === 'lined') {
    const gap = height / 14;
    for (let y = gap * 2; y < height; y += gap) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (kind === 'squared') {
    const gap = width / 40;
    for (let x = gap; x < width; x += gap) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = gap; y < height; y += gap) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }
  ctx.restore();
}
