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
export function useSlidingIndicator(
  currentKey: string | undefined,
  { inset = 4, className }: { inset?: number; className?: string } = {},
) {
  const containerRef = useRef<HTMLElement>(null);
  const [box, setBox] = useState<{ left: number; width: number; animate: boolean } | null>(null);
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = (animate: boolean) => {
      const item = container.querySelector<HTMLElement>('[data-indicator-current="true"]');
      if (!item) {
        setBox(null);
        return;
      }
      setBox((previous) => ({
        left: item.offsetLeft + inset,
        width: item.offsetWidth - inset * 2,
        animate: animate && previous !== null,
      }));
    };
    measure(true);
    if (typeof ResizeObserver === 'undefined') return;
    // Labels that appear at a breakpoint change the widths: follow without sliding.
    const observer = new ResizeObserver(() => measure(false));
    observer.observe(container);
    return () => observer.disconnect();
  }, [currentKey, inset]);

  const indicator = box ? (
    <m.span
      aria-hidden="true"
      initial={false}
      animate={{ x: box.left, width: box.width }}
      transition={box.animate ? snappy : { duration: 0 }}
      className={cn(
        'pointer-events-none absolute bottom-0 left-0 h-[3px] rounded-t-full bg-brand-emphasis',
        className,
      )}
    />
  ) : null;
  return { containerRef, indicator, measured: box !== null };
}
