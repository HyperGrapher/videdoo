import { useSyncExternalStore } from 'react';

const QUERY = '(min-width: 768px)';

/** The student pen is hidden on phones (decision S1): under 768 px wide there is no drawing. */
export function useWideScreen(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(QUERY);
      list.addEventListener('change', notify);
      return () => list.removeEventListener('change', notify);
    },
    () => window.matchMedia(QUERY).matches,
    () => true,
  );
}
