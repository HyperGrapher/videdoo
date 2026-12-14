import { useSyncExternalStore } from 'react';

export type Density = 'comfortable' | 'compact';
const KEY = 'videdoo-admin-density';
const listeners = new Set<() => void>();

function read(): Density {
  try {
    return localStorage.getItem(KEY) === 'compact' ? 'compact' : 'comfortable';
  } catch {
    return 'comfortable';
  }
}

/** Row density of the admin tables, remembered on this device (client-only state). */
export function useDensity(): [Density, (next: Density) => void] {
  const density = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    (): Density => 'comfortable',
  );
  const set = (next: Density) => {
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Not remembered, still applied for this visit through the listeners below.
    }
    for (const listener of listeners) listener();
  };
  return [density, set];
}
