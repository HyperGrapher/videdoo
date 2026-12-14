import { useSyncExternalStore } from 'react';
import type { UploadView } from './runner';

/** What the teacher's tab knows about recordings still on this computer (not a copy of server data). */
let views: UploadView[] = [];
const listeners = new Set<() => void>();

export function setUploadViews(next: UploadView[]) {
  views = next;
  for (const listener of listeners) listener();
}

export function useUploadViews(): UploadView[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => views,
    () => [],
  );
}

/** Tells the runner of this tab that a recording was finished or changed, so it looks at once. */
export const RECORDINGS_CHANGED = 'videdoo:recordings-changed';
export const notifyRecordingsChanged = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(RECORDINGS_CHANGED));
};
