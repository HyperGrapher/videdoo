import type { Compositor } from '@videdoo/media';
import { useEffect, useRef } from 'react';

/** Sets up the compositor's canvas for the page (outside the component: it is an external element). */
function attachCanvas(host: HTMLElement, canvas: HTMLCanvasElement, label: string) {
  canvas.className = 'block h-auto w-full rounded-xl bg-black';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  canvas.setAttribute('data-testid', 'program-canvas');
  host.append(canvas);
}

function styleCanvas(canvas: HTMLCanvasElement, drawing: boolean) {
  canvas.style.touchAction = drawing ? 'none' : 'auto';
  canvas.style.cursor = drawing ? 'crosshair' : 'default';
}

/**
 * Shows the program feed: the compositor's own canvas goes into the page, so the teacher sees
 * what the student sees. While a slide is the main source, a pointer over it draws; positions
 * are reported in canvas pixels.
 */
export function ProgramCanvas({
  compositor,
  label,
  drawing,
  onPointer,
}: {
  compositor: Compositor;
  label: string;
  drawing: boolean;
  onPointer: (phase: 'down' | 'move' | 'up', x: number, y: number, pressure: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const handler = useRef(onPointer);
  const drawingRef = useRef(drawing);
  useEffect(() => {
    handler.current = onPointer;
    drawingRef.current = drawing;
  }, [onPointer, drawing]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const canvas = compositor.canvas;
    attachCanvas(element, canvas, label);

    const report = (phase: 'down' | 'move' | 'up') => (event: PointerEvent) => {
      if (!drawingRef.current) return;
      const box = canvas.getBoundingClientRect();
      if (box.width === 0) return;
      const x = ((event.clientX - box.left) / box.width) * compositor.width;
      const y = ((event.clientY - box.top) / box.height) * compositor.height;
      if (phase === 'down') canvas.setPointerCapture(event.pointerId);
      handler.current(phase, x, y, event.pressure > 0 ? event.pressure : 0.5);
    };
    const down = report('down');
    const move = (event: PointerEvent) => {
      if (event.buttons !== 0) report('move')(event);
    };
    const up = report('up');
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.remove();
    };
  }, [compositor, label]);

  useEffect(() => {
    styleCanvas(compositor.canvas, drawing);
  }, [compositor, drawing]);

  return <div ref={host} />;
}
