import type { Transition } from 'motion/react';

/**
 * Motion presets (spec §4.2). Pages use these names, never raw numbers. The CSS side
 * (--duration-*, ease-*-soft) lives in globals.css with the same values.
 */
export const durations = {
  instant: 0.08,
  fast: 0.15,
  base: 0.22,
  slow: 0.32,
} as const;

export const easings = {
  outSoft: [0.22, 1, 0.36, 1],
  inSoft: [0.55, 0, 1, 0.45],
  inOutSoft: [0.65, 0, 0.35, 1],
} as const satisfies Record<string, [number, number, number, number]>;

/** Tab indicator, toggles, chips. */
export const snappy: Transition = { type: 'spring', stiffness: 500, damping: 38, mass: 0.8 };

/** Cards entering, layout shifts. */
export const gentle: Transition = { type: 'spring', stiffness: 260, damping: 30 };

/** Things entering: base duration, soft ease-out. */
export const enter: Transition = { duration: durations.base, ease: easings.outSoft };

/** Things leaving: shorter, soft ease-in. */
export const exit: Transition = { duration: durations.fast, ease: easings.inSoft };
