import type { RecordingBackend } from '@videdoo/call';
import { joinRecording } from './join';
import { newJob, type Stores } from './types';

/** Held while a tab records a lesson: another tab (or a later visit) can tell a live recording from a dead one. */
export const RECORDING_LOCK_PREFIX = 'videdoo-recording-';

export interface Locks {
  /** Holds the lock until the returned function is called. */
  hold(name: string): Promise<() => void>;
}

/** Web Locks, or nothing where the browser has none (then a recording is never mistaken for a dead one: it is simply not recovered). */
export const webLocks: Locks = {
  hold(name) {
    if (typeof navigator === 'undefined' || !navigator.locks) return Promise.resolve(() => {});
    return new Promise((resolve) => {
      void navigator.locks.request(
        name,
        () =>
          new Promise<void>((release) => {
            resolve(() => release());
          }),
      );
    });
  },
};

interface OpenPart {
  seq: number;
  chain: Promise<void>;
  release: () => void;
}

/**
 * The studio's recording backend for a browser tab. Every piece goes to IndexedDB before the
 * recorder is told it is written, so what a crash loses is the last fragment. `finalize` joins
 * the pieces into the fast-start file the upload sends (`join.ts`).
 */
export function createBrowserRecordingBackend(
  stores: Stores,
  locks: Locks = webLocks,
  now: () => number = Date.now,
): RecordingBackend {
  const open = new Map<string, OpenPart>();
  const keyOf = (lessonId: string, id: string) => `${lessonId}/${id}`;

  return {
    async open(lessonId) {
      let job = await stores.jobs.get(lessonId);
      // A lesson whose recording already reached the server starts a fresh one (the server keeps the first).
      if (!job || job.stage === 'done') job = newJob(lessonId, now());
      const part = job.parts;
      await stores.jobs.put({
        ...job,
        stage: 'recording',
        parts: part + 1,
        error: null,
        failed: false,
        updatedAt: now(),
      });
      const release = await locks.hold(`${RECORDING_LOCK_PREFIX}${lessonId}`);
      const id = `p${part}`;
      open.set(keyOf(lessonId, id), { seq: 0, chain: Promise.resolve(), release });
      return { id, lessonId };
    },

    writeChunk(handle, bytes, position) {
      const part = open.get(keyOf(handle.lessonId, handle.id));
      if (!part) return Promise.reject(new Error('WRITE_FAILED'));
      const seq = part.seq;
      part.seq += 1;
      // One piece at a time, in order: a later piece never lands before an earlier one.
      const write = part.chain.then(() =>
        stores.chunks.append(handle.lessonId, {
          part: Number(handle.id.slice(1)),
          seq,
          position,
          blob: new Blob([bytes as BlobPart]),
        }),
      );
      part.chain = write.catch(() => undefined);
      return write.catch(() => {
        throw new Error('WRITE_FAILED');
      });
    },

    async finalize(handle) {
      const key = keyOf(handle.lessonId, handle.id);
      const part = open.get(key);
      if (part) {
        await part.chain;
        open.delete(key);
      }
      try {
        const job = await joinRecording(handle.lessonId, stores, now);
        return { durationSec: job.durationSec };
      } finally {
        part?.release();
      }
    },

    async diskSpace() {
      const estimate = await navigator.storage?.estimate?.();
      const free =
        estimate?.quota !== undefined && estimate.usage !== undefined
          ? Math.max(0, estimate.quota - estimate.usage)
          : null;
      return { freeBytes: free };
    },
  };
}
