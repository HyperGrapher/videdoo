/**
 * Teaching from a browser tab (plan/07 "Recording in a browser"). The recorder writes the same
 * fragmented MP4 as in the desktop app; here the pieces are kept in IndexedDB (a piece is stored
 * before the next one is asked for, so a crash loses about two seconds), joined into a fast-start
 * MP4 in the browser's file storage (OPFS) when the lesson ends, and uploaded in parts from the
 * page, the way the desktop app does from its main process.
 */

/**
 * - recording: pieces are being written (or the tab died before they were joined);
 * - ready: joined into one file, waiting to upload or uploading;
 * - done: the server has the recording and the local copies are gone.
 */
export type JobStage = 'recording' | 'ready' | 'done';

export interface RecordingJob {
  lessonId: string;
  stage: JobStage;
  /** How many parts (`open` calls) wrote pieces; the next part has this number. */
  parts: number;
  /** The joined file in OPFS, once there is one. */
  fileName: string | null;
  bytesTotal: number;
  durationSec: number;
  /** The server's multipart upload and the parts R2 has accepted, for a resume. */
  upload: { uploadId: string; partSizeBytes: number; done: { n: number; etag: string }[] } | null;
  bytesUploaded: number;
  /** A short code for the last problem (`network`, `etag-hidden`, a server code). */
  error: string | null;
  /** The problem needs help (a server refusal); the queue does not retry it by itself. */
  failed: boolean;
  updatedAt: number;
}

export interface StoredChunk {
  part: number;
  seq: number;
  position: number;
  blob: Blob;
}

/** The pieces of the fragmented MP4, in the order they were written. */
export interface ChunkStore {
  append(lessonId: string, chunk: StoredChunk): Promise<void>;
  /** Every piece of the lesson, ordered by part and sequence. */
  load(lessonId: string): Promise<StoredChunk[]>;
  clear(lessonId: string): Promise<void>;
}

export interface JobStore {
  get(lessonId: string): Promise<RecordingJob | null>;
  put(job: RecordingJob): Promise<void>;
  list(): Promise<RecordingJob[]>;
  delete(lessonId: string): Promise<void>;
}

/** What `mediabunny`'s `StreamTarget` writes: a piece at a position. */
export interface FileWrite {
  type: 'write';
  data: Uint8Array;
  position: number;
}

/** The joined files (OPFS in the browser). */
export interface FileStore {
  /** A new file to write into; closing the stream commits it. */
  create(lessonId: string, name: string): Promise<WritableStream<FileWrite>>;
  open(lessonId: string, name: string): Promise<Blob | null>;
  remove(lessonId: string, name: string): Promise<void>;
}

export interface Stores {
  chunks: ChunkStore;
  jobs: JobStore;
  files: FileStore;
}

export const newJob = (lessonId: string, now: number): RecordingJob => ({
  lessonId,
  stage: 'recording',
  parts: 0,
  fileName: null,
  bytesTotal: 0,
  durationSec: 0,
  upload: null,
  bytesUploaded: 0,
  error: null,
  failed: false,
  updatedAt: now,
});
