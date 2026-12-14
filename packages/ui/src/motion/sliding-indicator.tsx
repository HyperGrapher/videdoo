import { m } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@videdoo/ui/lib/utils';
import { snappy } from './transitions';

/**
 * The bar under the current tab of a tab row, sliding between tabs. It is placed from the current
 * item's offset inside `containerRef` (a positioned element), so page scrolling and sticky bars do
 * not move it. A shared layout animation (`layoutId`) measures against the page instead, and after
 * a scroll or a page change the bar slid in from elsewhere.
 *
 * Mark the current item with `data-indicator-current="true"`, give the container `relative`, and
 * render `indicator` inside it. Until the first measure (server HTML, first paint) `measured` is
 * false: draw a static bar in the current item then.
 */
type Placed = { left: number; width: number };
/**
 * Where each remembered indicator was drawn, for rows that remount when the page changes. The old
 * row often re-renders with the new path just before it is replaced and moves its own bar, so the
 * place before that latest move is kept too.
 */
const lastPlaced = new Map<string, { current: Placed; before?: Placed; at: number }>();
const FRESH_MOVE_MS = 600;

function rememberedStart(key: string | undefined): Placed | undefined {
  const entry = key ? lastPlaced.get(key) : undefined;
  if (!entry) return undefined;
  return entry.before && Date.now() - entry.at < FRESH_MOVE_MS ? entry.before : entry.current;
}

function remember(key: string, placed: Placed) {
  const entry = lastPlaced.get(key);
  if (entry && entry.current.left === placed.left && entry.current.width === placed.width) return;
  lastPlaced.set(key, { current: placed, before: entry?.current, at: Date.now() });
}

/**
 * `memoryKey`: for a row that is rebuilt when the route changes (the shell of Find teachers is not
 * the shell of /app), the new row starts its bar where the old one ended and slides from there.
 */
export function useSlidingIndicator(
  currentKey: string | undefined,
  {
    inset = 4,
    className,
    memoryKey,
  }: { inset?: number; className?: string; memoryKey?: string } = {},
) {
  const containerRef = useRef<HTMLElement>(null);
  const [box, setBox] = useState<(Placed & { animate: boolean; from?: Placed }) | null>(null);
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = (animate: boolean) => {
      const item = container.querySelector<HTMLElement>('[data-indicator-current="true"]');
      if (!item) {
        setBox(null);
        return;
      }
      const placed = { left: item.offsetLeft + inset, width: item.offsetWidth - inset * 2 };
      const remembered = rememberedStart(memoryKey);
      if (memoryKey) remember(memoryKey, placed);
      setBox((previous) => {
        // The observer's first callback re-measures an unchanged bar: keep the slide running.
        if (previous && previous.left === placed.left && previous.width === placed.width) {
          return previous;
        }
        return {
          ...placed,
          animate: animate && previous !== null,
          // Only the first bar of a new row has somewhere to come from.
          from: previous === null ? remembered : undefined,
        };
      });
    };
    measure(true);
    if (typeof ResizeObserver === 'undefined') return;
    // Labels that appear at a breakpoint change the widths: follow without sliding.
    const observer = new ResizeObserver(() => measure(false));
    observer.observe(container);
    return () => observer.disconnect();
  }, [currentKey, inset, memoryKey]);

  const indicator = box ? (
    <m.span
      aria-hidden="true"
      initial={box.from ? { x: box.from.left, width: box.from.width } : false}
      animate={{ x: box.left, width: box.width }}
      transition={box.animate || box.from ? snappy : { duration: 0 }}
      className={cn(
        'pointer-events-none absolute bottom-0 left-0 h-[3px] rounded-t-full bg-brand-emphasis',
        className,
      )}
    />
  ) : null;
  return { containerRef, indicator, measured: box !== null };
}
