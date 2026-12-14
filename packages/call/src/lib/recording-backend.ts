import type { DiskSpace, RecordingHandle } from '@videdoo/shared/desktop-bridge';
import { desktopBridge } from './desktop';

/**
 * Where the studio puts a lesson's recording (plan/07). The desktop app writes to disk through its
 * bridge; the web app keeps the pieces in the browser and uploads them afterwards. The recorder
 * itself (`packages/media`) is the same for both: it hands every piece of the fragmented MP4 to
 * `writeChunk`, in order.
 */
export interface RecordingBackend {
  /** Starts a part of the lesson's recording. */
  open(lessonId: string): Promise<RecordingHandle>;
  /** Appends a piece of the fragmented MP4. Resolves when it is stored. */
  writeChunk(handle: RecordingHandle, bytes: Uint8Array, position: number): Promise<void>;
  /** Closes the part and makes the lesson's recording ready to upload. */
  finalize(handle: RecordingHandle): Promise<{ durationSec: number }>;
  /** Free space where the recording is kept, when the host can say. */
  diskSpace?(): Promise<DiskSpace>;
}

/** The desktop app's recording, through `window.desktopBridge`; nothing in a plain browser. */
export function desktopRecordingBackend(): RecordingBackend | undefined {
  const bridge = desktopBridge()?.recording;
  if (!bridge) return undefined;
  return {
    open: (lessonId) => bridge.open(lessonId),
    writeChunk: (handle, bytes, position) => bridge.writeChunk(handle, bytes, position),
    finalize: async (handle) => {
      const result = await bridge.finalize(handle);
      return { durationSec: result.durationSec };
    },
    diskSpace: () => bridge.diskSpace(),
  };
}
