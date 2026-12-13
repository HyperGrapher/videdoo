import { m, useReducedMotion } from 'motion/react';
import { Children, createContext, useContext, useEffect, useRef, useState } from 'react';
import { durations, enter } from './transitions';
import { ENTER_RISE } from './fade-in';

/** Only the first items stagger (spec §4.3); the rest appear at once. */
export const STAGGER_LIMIT = 8;
/** Seconds between two items. */
export const STAGGER_STEP = 0.03;

/** The delay of the item at `index`, or null when it does not animate. */
export function staggerDelay(index: number): number | null {
  return index < STAGGER_LIMIT ? index * STAGGER_STEP : null;
}

interface StaggerState {
  /** True while the list is in its first render; items added later do not animate. */
  isFirstLoad: () => boolean;
}

const StaggerContext = createContext<StaggerState | null>(null);
const IndexContext = createContext(0);

/**
 * A list whose first 8 items fade in one after another, 30 ms apart, on first load only. Wrap
 * each item in `StaggerItem`. Mount it when the data is there (after the skeleton), so the
 * stagger plays once and a refetch does not replay it.
 */
export function Stagger({
  children,
  className,
  as = 'div',
  ...rest
}: {
  children: React.ReactNode;
  className?: string;
  as?: 'div' | 'ul' | 'ol';
} & Omit<React.HTMLAttributes<HTMLElement>, 'children' | 'className'>) {
  const firstLoad = useRef(true);
  useEffect(() => {
    firstLoad.current = false;
  }, []);
  const [state] = useState<StaggerState>(() => ({ isFirstLoad: () => firstLoad.current }));
  const Component = as;
  return (
    <StaggerContext.Provider value={state}>
      <Component data-slot="stagger" className={className} {...rest}>
        {Children.map(children, (child, index) => (
          <IndexContext.Provider value={index}>{child}</IndexContext.Provider>
        ))}
      </Component>
    </StaggerContext.Provider>
  );
}

export function StaggerItem({
  children,
  className,
  as = 'div',
}: {
  children: React.ReactNode;
  className?: string;
  as?: 'div' | 'li';
}) {
  const stagger = useContext(StaggerContext);
  const index = useContext(IndexContext);
  const reduce = useReducedMotion();
  const [delay] = useState(() => (stagger?.isFirstLoad() ? staggerDelay(index) : null));
  const Component = m[as];
  return (
    <Component
      data-slot="stagger-item"
      className={className}
      initial={delay === null ? false : { opacity: 0, y: reduce ? 0 : ENTER_RISE }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduce ? { duration: durations.fast } : { ...enter, delay: delay ?? 0 }}
    >
      {children}
    </Component>
  );
}
