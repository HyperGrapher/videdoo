import { drawInkLayers } from '@videdoo/media';
import type { StrokeBoard } from '@videdoo/shared';
import { useEffect, useRef } from 'react';

/**
 * A slide with its ink, drawn by the page itself so it stays sharp when the video quality drops
 * (plan/05). `version` changes whenever the board does. Pointer events report positions as 0-1
 * coordinates inside the slide; only a view with `drawing` set listens to the pointer.
 */
export function SlideView({
  bitmap,
  aspect,
  board,
  version,
  label,
  drawing,
  onPointer,
  className,
  testId,
}: {
  bitmap: ImageBitmap | null;
  aspect: number;
  board: StrokeBoard;
  version: number;
  label: string;
  drawing?: boolean;
  onPointer?: (phase: 'down' | 'move' | 'up', x: number, y: number, pressure: number) => void;
  className?: string;
  testId?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !bitmap) return;
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(bitmap, 0, 0);
    drawInkLayers(ctx, board.strokes(), { x: 0, y: 0, w: canvas.width, h: canvas.height });
  }, [bitmap, board, version]);

  const report =
    (phase: 'down' | 'move' | 'up') => (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (!drawing || !onPointer) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
      const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
      if (phase === 'down') event.currentTarget.setPointerCapture(event.pointerId);
      onPointer(phase, x, y, event.pressure > 0 ? event.pressure : 0.5);
    };

  return (
    <canvas
      ref={ref}
      // A canvas cannot be an <img>; the role and the label give it a name for screen readers.
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="img"
      aria-label={label}
      data-testid={testId}
      data-ink-version={version}
      className={className}
      style={{ aspectRatio: String(aspect), touchAction: drawing ? 'none' : 'auto' }}
      onPointerDown={report('down')}
      onPointerMove={(event) => {
        if (event.buttons > 0 || event.pressure > 0) report('move')(event);
      }}
      onPointerUp={report('up')}
      onPointerCancel={report('up')}
    />
  );
}
