import { useEffect, useState } from 'react';

/** Spec §11: skeletons wait 150 ms, so a fast load never flashes one. */
export const SKELETON_DELAY_MS = 150;

/**
 * True once `loading` has stayed true for `delayMs`. Render nothing (or keep the space) before
 * that, the skeleton after, and the content as soon as it is there.
 */
export function useDelayedLoading(loading: boolean, delayMs = SKELETON_DELAY_MS): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const id = setTimeout(() => setLate(true), delayMs);
    return () => {
      clearTimeout(id);
      setLate(false);
    };
  }, [loading, delayMs]);
  return loading && late;
}
