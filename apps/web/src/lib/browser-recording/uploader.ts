import { UPLOAD } from '@videdoo/shared/desktop-bridge';
import type { RecordingJob, Stores } from './types';

/** What the server says about an upload (the Convex actions in `recordings.ts`). */
export interface UploadApi {
  start(
    lessonId: string,
    bytesTotal: number,
  ): Promise<
    | { state: 'ready' }
    | { state: 'upload'; uploadId: string; partSizeBytes: number; partCount: number }
  >;
  sign(lessonId: string, partNumbers: number[]): Promise<{ n: number; url: string }[]>;
  progress(lessonId: string, bytesUploaded: number): Promise<void>;
  complete(
    lessonId: string,
    parts: { n: number; etag: string }[],
    durationSec: number,
  ): Promise<unknown>;
  abort(lessonId: string): Promise<void>;
}

export interface UploadDeps {
  api: UploadApi;
  stores: Stores;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Called after every part, with the bytes sent so far. */
  onProgress?: (job: RecordingJob) => void;
  signal?: AbortSignal;
}

/** Codes from the server that retrying cannot fix. */
const FATAL = new Set([
  'FORBIDDEN',
  'NOT_FOUND',
  'WRONG_STATUS',
  'R2_NOT_CONFIGURED',
  'INVALID_SIZE',
  'file-missing',
]);
/** Codes that mean the upload on the server no longer matches the file: start it again. */
const RESTART = new Set(['SIZE_MISMATCH', 'INVALID_PARTS', 'UPLOAD_NOT_STARTED']);

const SIGN_BATCH = 12;
const ATTEMPTS = 4;

class PartError extends Error {
  constructor(
    readonly status: number | null,
    message: string,
  ) {
    super(message);
  }
}

export const codeOf = (error: unknown): string => {
  const data = (error as { data?: unknown } | null)?.data;
  if (data && typeof data === 'object' && 'code' in data && typeof data.code === 'string') {
    return data.code;
  }
  if (error instanceof PartError)
    return error.status === null ? error.message : `http-${error.status}`;
  if (error instanceof Error && error.message === 'etag-hidden') return 'etag-hidden';
  return 'network';
};

/**
 * Sends a joined recording to R2 in parts (plan/07 "Upload"), resuming from the parts the job
 * already has. The job is saved after every part, so a closed tab or a lost connection costs at
 * most the parts that were in flight. Resolves with the finished job; throws with the job saved
 * (`error`, and `failed` for a refusal that retrying cannot fix).
 */
export async function uploadJob(start: RecordingJob, deps: UploadDeps): Promise<RecordingJob> {
  const { api, stores } = deps;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const send = deps.fetch ?? fetch;
  let job = start;
  const save = async (patch: Partial<RecordingJob>) => {
    job = { ...job, ...patch, updatedAt: now() };
    await stores.jobs.put(job);
    deps.onProgress?.(job);
  };

  try {
    for (let restart = 0; ; restart += 1) {
      try {
        await attempt();
        return job;
      } catch (error) {
        if (restart === 0 && RESTART.has(codeOf(error))) {
          await api.abort(job.lessonId).catch(() => undefined);
          await save({ upload: null, bytesUploaded: 0 });
          continue;
        }
        throw error;
      }
    }
  } catch (error) {
    const code = codeOf(error);
    await save({ error: code, failed: FATAL.has(code) });
    throw error;
  }

  async function attempt() {
    const file = job.fileName ? await stores.files.open(job.lessonId, job.fileName) : null;
    if (!file || file.size !== job.bytesTotal) throw new PartError(null, 'file-missing');

    const started = await api.start(job.lessonId, job.bytesTotal);
    if (started.state === 'ready') {
      await finish();
      return;
    }
    if (job.upload?.uploadId !== started.uploadId) {
      await save({
        upload: { uploadId: started.uploadId, partSizeBytes: started.partSizeBytes, done: [] },
        bytesUploaded: 0,
      });
    }
    const upload = job.upload!;
    const size = upload.partSizeBytes;
    const total = started.partCount;
    const done = new Map(upload.done.map((part) => [part.n, part.etag]));
    const todo: number[] = [];
    for (let n = 1; n <= total; n += 1) if (!done.has(n)) todo.push(n);

    const urls = new Map<number, string>();
    const urlFor = async (n: number) => {
      if (!urls.has(n)) {
        const batch = todo.filter((m) => m >= n && !done.has(m)).slice(0, SIGN_BATCH);
        for (const signed of await api.sign(job.lessonId, batch)) urls.set(signed.n, signed.url);
      }
      return urls.get(n)!;
    };
    const lengthOf = (n: number) => Math.min(size, job.bytesTotal - (n - 1) * size);
    let lastReport = 0;

    const sendPart = async (n: number) => {
      for (let tries = 1; ; tries += 1) {
        deps.signal?.throwIfAborted();
        try {
          const body = file.slice((n - 1) * size, (n - 1) * size + lengthOf(n));
          const response = await send(await urlFor(n), {
            method: 'PUT',
            body,
            ...(deps.signal ? { signal: deps.signal } : {}),
          }).catch(() => {
            throw new PartError(null, 'network');
          });
          if (!response.ok) throw new PartError(response.status, `part ${n}: ${response.status}`);
          const etag = response.headers.get('etag');
          if (!etag) throw new Error('etag-hidden');
          return etag;
        } catch (error) {
          if (error instanceof Error && error.message === 'etag-hidden') throw error;
          urls.delete(n);
          if (tries >= ATTEMPTS || deps.signal?.aborted) throw error;
          await sleep(1000 * 3 ** (tries - 1));
        }
      }
    };

    const queue = [...todo];
    const worker = async () => {
      for (let n = queue.shift(); n !== undefined; n = queue.shift()) {
        const etag = await sendPart(n);
        done.set(n, etag);
        let bytes = 0;
        for (const part of done.keys()) bytes += lengthOf(part);
        await save({
          upload: { ...upload, done: [...done].map(([m, e]) => ({ n: m, etag: e })) },
          bytesUploaded: bytes,
          error: null,
        });
        if (now() - lastReport >= UPLOAD.progressEveryMs) {
          lastReport = now();
          void api.progress(job.lessonId, bytes).catch(() => undefined);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(UPLOAD.parallel, queue.length) }, worker));

    await api.complete(
      job.lessonId,
      [...done].map(([n, etag]) => ({ n, etag })),
      job.durationSec,
    );
    await finish();
  }

  async function finish() {
    await save({ stage: 'done', error: null, failed: false, bytesUploaded: job.bytesTotal });
    if (job.fileName) await stores.files.remove(job.lessonId, job.fileName);
    await stores.chunks.clear(job.lessonId);
    await stores.jobs.delete(job.lessonId);
  }
}
