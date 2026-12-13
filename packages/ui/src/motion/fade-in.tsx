import { m, useReducedMotion } from 'motion/react';
import { durations, enter } from './transitions';

/** How far content rises as it fades in (spec §4.3 "Card enter"). */
export const ENTER_RISE = 6;

/**
 * Fades its content in with a 6 px rise when it mounts (220 ms). Mounting is the trigger, so a
 * Convex refetch that only changes the data does not replay it. Under reduced motion it only
 * fades, quickly.
 */
export function FadeIn({
  children,
  delay = 0,
  className,
  as = 'div',
}: {
  children: React.ReactNode;
  /** Seconds. */
  delay?: number;
  className?: string;
  as?: 'div' | 'section' | 'li' | 'span';
}) {
  const reduce = useReducedMotion();
  const Component = m[as];
  return (
    <Component
      data-slot="fade-in"
      className={className}
      initial={{ opacity: 0, y: reduce ? 0 : ENTER_RISE }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduce ? { duration: durations.fast } : { ...enter, delay }}
    >
      {children}
    </Component>
  );
}
