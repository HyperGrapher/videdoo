import { LazyMotion, MotionConfig } from 'motion/react';

// Loaded after the first paint, so the animation code stays out of the initial bundle.
// domMax (not domAnimation): the segmented control and the booking slots use layoutId (shared layout animation).
const loadFeatures = () => import('./features').then((module) => module.default);

/**
 * Wraps an app once: lazy-loads Motion's features (use the `m` component, not `motion`) and turns
 * transform animations off for people who ask for reduced motion (spec §4.1).
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={loadFeatures}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
