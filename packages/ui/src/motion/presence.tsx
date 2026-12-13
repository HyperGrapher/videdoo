import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { durations, enter, exit } from './transitions';

/**
 * Animates items in and out of a list or a conditional (spec §4.3 "Presence collapse"): put
 * `PresenceItem`s with a stable `key` inside. Nothing animates on the first render.
 */
export function Presence({ children }: { children: React.ReactNode }) {
  return <AnimatePresence initial={false}>{children}</AnimatePresence>;
}

/**
 * Collapses to zero height and opacity when removed (accept or decline a request, dismiss an
 * attention item, remove a row) and opens the same way when added. Under reduced motion it only
 * fades.
 */
export function PresenceItem({
  children,
  className,
  as = 'div',
}: {
  children: React.ReactNode;
  className?: string;
  as?: 'div' | 'li';
}) {
  const reduce = useReducedMotion();
  const Component = m[as];
  const hidden = reduce ? { opacity: 0 } : { opacity: 0, height: 0 };
  return (
    <Component
      data-slot="presence-item"
      className={className}
      style={{ overflow: 'hidden' }}
      initial={hidden}
      animate={reduce ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
      exit={{ ...hidden, transition: reduce ? { duration: durations.fast } : exit }}
      transition={reduce ? { duration: durations.fast } : enter}
    >
      {children}
    </Component>
  );
}
