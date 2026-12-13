import { useSyncExternalStore } from 'react';

/**
 * The current time, updated every `stepMs` (rounded down to the step, so every component on the
 * same step agrees). On the server it is 0; pass `override` in tests and stories.
 */
export function useNow(stepMs = 1000, override?: number): number {
  const now = useSyncExternalStore(
    (onChange) => {
      const id = setInterval(onChange, stepMs);
      return () => clearInterval(id);
    },
    () => Math.floor(Date.now() / stepMs) * stepMs,
    () => 0,
  );
  return override ?? now;
}
