import { Data, Effect, Schedule } from 'effect';
import { UPLOAD, type UploadItem, type UploadState } from '@videdoo/shared/desktop-bridge';

/**
 * The upload of finished recordings (plan/07 "Client side"), in the main process.
 *
 * A queue, kept on disk, of recordings to send to R2 in parts. The parts, their retries and the
 * stop when a lesson starts are Effect programs; the queue around them is plain code. Everything
 * that touches the outside (the server, the network, the disk, Electron) comes in through
 * `UploaderDeps`, so the whole thing can be tested against a local server and a real file.
 */

/** What the server says about an upload (the Convex actions in `recordings.ts`). */
export interface UploadStartResult {
  state: 'upload' | 'ready';
  dueAt?: number;
  uploadId?: string;
  partSizeBytes?: number;
  partCount?: number;
}

export interface UploaderApi {
  start(lessonId: string, bytesTotal: number): Promise<UploadStartResult>;
  sign(lessonId: string, partNumbers: number[]): Promise<{ n: number; url: string }[]>;
  progress(lessonId: string, bytesUploaded: number): Promise<void>;
  complete(
    lessonId: string,
    parts: { n: number; etag: string }[],
    durationSec: number,
  ): Promise<{ late: boolean }>;
  abort(lessonId: string): Promise<void>;
}

/** An answer from the server with a code (`FORBIDDEN`, `SIZE_MISMATCH`, ...). */
export class ApiError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** R2 answered a part with this HTTP status. */
export class PartHttpError extends Error {
  constructor(readonly status: number) {
    super(`part upload answered ${status}`);
  }
}

export interface QueueItem {
  lessonId: string;
  filePath: string;
  bytesTotal: number;
  durationSec: number;
  upload: { uploadId: string; partSizeBytes: number; partCount: number } | null;
  parts: { n: number; etag: string }[];
  dueAt: number | null;
  state: UploadState;
  error: string | null;
  late: boolean;
  doneAt: number | null;
  /** Restarts of the multipart upload after R2 lost it or the size check failed. */
  restarts: number;
}

export interface UploaderDeps {
  api: UploaderApi;
  /** Bytes `[start, start + length)` of the file. */
  readPart(filePath: string, start: number, length: number): Promise<Uint8Array>;
  /** PUTs one part; returns its ETag. Throws `PartHttpError` for an HTTP answer. */
  putPart(url: string, body: Uint8Array, signal: AbortSignal): Promise<{ etag: string }>;
  /** The file's size, or null when it is gone. */
  fileSize(filePath: string): Promise<number | null>;
  removeLocal(lessonId: string, filePath: string): Promise<void>;
  store: { load(): Promise<QueueItem[]>; save(items: QueueItem[]): Promise<void> };
  now(): number;
  /** True while a lesson runs: the line is left free for the call. */
  inLesson(): boolean;
  onChange(items: UploadItem[]): void;
  keepAwake: { start(): void; stop(): void };
  /** First wait of the retry backoff; tests make it tiny. */
  backoffMs?: number;
  /** Parts tried again this many times before the whole item waits for the next round. */
  partRetries?: number;
}

class Retriable extends Data.TaggedError('Retriable')<{ cause: unknown; status?: number }> {}
class Fatal extends Data.TaggedError('Fatal')<{ code: string }> {}
class UploadLost extends Data.TaggedError('UploadLost')<{ reason: string }> {}

const SIGN_BATCH = 64;
/** A multipart upload that R2 or the server lost is restarted at most this many times. */
const MAX_RESTARTS = 2;
/** Server codes that no retry can fix. */
const PERMANENT = new Set(['FORBIDDEN', 'WRONG_STATUS', 'INVALID_SIZE']);
/** The person is signed out; the queue goes on once they are back. */
const SIGNED_OUT = new Set(['UNAUTHENTICATED', 'NO_ACCOUNT', 'SUSPENDED']);

function codeOf(error: unknown): string | null {
  if (error instanceof ApiError) return error.code;
  const data = (error as { data?: { code?: unknown } } | null)?.data;
  return typeof data?.code === 'string' ? data.code : null;
}

export class Uploader {
  private items = new Map<string, QueueItem>();
  private running = false;
  private again = false;
  private current: AbortController | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  constructor(private readonly deps: UploaderDeps) {}

  async load(): Promise<void> {
    for (const item of await this.deps.store.load()) {
      // What was running when the app stopped starts again from its saved parts.
      const state = item.state === 'uploading' || item.state === 'paused' ? 'queued' : item.state;
      this.items.set(item.lessonId, { ...item, state });
    }
    this.emit();
  }

  /** The queue for the renderer and the tray: failed first, then soonest due. */
  list(): UploadItem[] {
    const rank = (item: QueueItem) => (item.state === 'failed' ? 0 : item.state === 'done' ? 2 : 1);
    return [...this.items.values()]
      .sort(
        (a, b) =>
          rank(a) - rank(b) ||
          (a.dueAt ?? Number.MAX_SAFE_INTEGER) - (b.dueAt ?? Number.MAX_SAFE_INTEGER) ||
          a.lessonId.localeCompare(b.lessonId),
      )
      .map((item) => ({
        lessonId: item.lessonId,
        state: item.state,
        bytesTotal: item.bytesTotal,
        bytesUploaded: item.state === 'done' ? item.bytesTotal : this.uploadedBytes(item),
        dueAt: item.dueAt,
        late: item.late,
        error: item.error,
        doneAt: item.doneAt,
      }));
  }

  /** Uploads that are not finished: what a quit would interrupt. */
  pending(): UploadItem[] {
    return this.list().filter((item) => item.state !== 'done' && item.state !== 'failed');
  }

  enqueue(input: {
    lessonId: string;
    filePath: string;
    bytesTotal: number;
    durationSec: number;
  }): void {
    const existing = this.items.get(input.lessonId);
    const sameFile =
      existing && existing.filePath === input.filePath && existing.bytesTotal === input.bytesTotal;
    this.items.set(input.lessonId, {
      lessonId: input.lessonId,
      filePath: input.filePath,
      bytesTotal: input.bytesTotal,
      durationSec: input.durationSec,
      // The same file keeps its saved parts; a file that grew (the studio was reopened) starts over.
      upload: sameFile ? existing.upload : null,
      parts: sameFile ? existing.parts : [],
      dueAt: existing?.dueAt ?? null,
      state: sameFile && existing.state === 'done' ? 'done' : 'queued',
      error: null,
      late: sameFile ? existing.late : false,
      doneAt: sameFile ? existing.doneAt : null,
      restarts: 0,
    });
    this.emit();
    void this.persist();
    this.kick();
  }

  has(lessonId: string): boolean {
    return this.items.has(lessonId);
  }

  /** The person signed in or the app started: items that were waiting are tried now. */
  retryNow(): void {
    for (const item of this.items.values()) {
      if (item.state === 'waiting') this.retryDue.add(item.lessonId);
    }
    this.kick();
  }

  /** A lesson started: stop sending and leave the line to the call. */
  pause(): void {
    this.current?.abort();
  }

  /** Starts (or continues) the queue. Safe to call from anywhere, any number of times. */
  kick(): void {
    if (this.stopped) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    void this.loop().finally(() => {
      this.running = false;
    });
  }

  /** The app is quitting: stop what is running. What is saved resumes at the next start. */
  async shutdown(): Promise<void> {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.current?.abort();
    await this.persist();
  }

  /** Deletes local files of uploads that finished more than `keepLocalDays` ago. */
  async sweepLocal(): Promise<void> {
    const limit = this.deps.now() - UPLOAD.keepLocalDays * 24 * 3_600_000;
    let changed = false;
    for (const item of this.items.values()) {
      if (item.state !== 'done' || item.doneAt === null || item.doneAt > limit) continue;
      await this.deps.removeLocal(item.lessonId, item.filePath).catch(() => undefined);
      this.items.delete(item.lessonId);
      changed = true;
    }
    if (changed) {
      this.emit();
      await this.persist();
    }
  }

  // --- the loop -------------------------------------------------------------------------------

  private async loop(): Promise<void> {
    this.deps.keepAwake.start();
    try {
      do {
        this.again = false;
        for (;;) {
          if (this.stopped) return;
          const next = this.nextItem();
          if (!next) break;
          if (this.deps.inLesson()) {
            this.markPaused();
            return;
          }
          await this.process(next);
        }
      } while (this.again);
    } finally {
      this.deps.keepAwake.stop();
      this.scheduleRetry();
    }
  }

  private nextItem(): QueueItem | null {
    const waiting = [...this.items.values()].filter(
      (item) => item.state === 'queued' || item.state === 'paused' || item.state === 'waiting',
    );
    // A `waiting` item is tried again by the retry timer, not in a tight loop.
    const ready = waiting.filter(
      (item) => item.state !== 'waiting' || this.retryDue.has(item.lessonId),
    );
    ready.sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));
    return ready[0] ?? null;
  }

  private retryDue = new Set<string>();

  private scheduleRetry(): void {
    if (this.stopped || this.retryTimer) return;
    const hasWaiting = [...this.items.values()].some((item) => item.state === 'waiting');
    if (!hasWaiting) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      for (const item of this.items.values()) {
        if (item.state === 'waiting') this.retryDue.add(item.lessonId);
      }
      this.kick();
    }, UPLOAD.retryEveryMs);
    this.retryTimer.unref?.();
  }

  private markPaused(): void {
    let changed = false;
    for (const item of this.items.values()) {
      if (item.state === 'queued' || item.state === 'waiting') {
        item.state = 'paused';
        changed = true;
      }
    }
    if (changed) this.emit();
  }

  private set(item: QueueItem, patch: Partial<QueueItem>): void {
    Object.assign(item, patch);
    this.emit();
  }

  private uploadedBytes(item: QueueItem): number {
    const upload = item.upload;
    if (!upload) return 0;
    let sum = 0;
    for (const part of item.parts) sum += this.partLength(item, upload.partSizeBytes, part.n);
    return sum;
  }

  private partLength(item: QueueItem, partSize: number, n: number): number {
    return Math.max(0, Math.min(item.bytesTotal, n * partSize) - (n - 1) * partSize);
  }

  private emit(): void {
    this.deps.onChange(this.list());
  }

  /** Saves are one after the other, each with the queue as it is when its turn comes. */
  private saving: Promise<void> = Promise.resolve();

  private persist(): Promise<void> {
    this.saving = this.saving.then(() =>
      this.deps.store.save([...this.items.values()]).catch(() => undefined),
    );
    return this.saving;
  }

  // --- one recording --------------------------------------------------------------------------

  private async process(item: QueueItem): Promise<void> {
    this.retryDue.delete(item.lessonId);
    const controller = new AbortController();
    this.current = controller;
    this.set(item, { state: 'uploading', error: null });
    try {
      await this.send(item, controller.signal);
    } catch (error) {
      if (controller.signal.aborted) {
        // A lesson started or the app is quitting: not an error, the saved parts stay.
        this.set(item, { state: this.stopped ? 'queued' : 'paused' });
      } else if (error instanceof UploadLost) {
        item.upload = null;
        item.parts = [];
        item.restarts += 1;
        if (item.restarts > MAX_RESTARTS) this.set(item, { state: 'failed', error: error.reason });
        else this.set(item, { state: 'queued' });
      } else {
        this.fail(item, error);
      }
    } finally {
      this.current = null;
      await this.persist();
    }
  }

  private fail(item: QueueItem, error: unknown): void {
    const code = error instanceof Fatal ? error.code : codeOf(error);
    if (code && SIGNED_OUT.has(code))
      return this.set(item, { state: 'waiting', error: 'signed-out' });
    if (code && PERMANENT.has(code)) return this.set(item, { state: 'failed', error: code });
    if (code) return this.set(item, { state: 'failed', error: code });
    // No code: the network or the server being unreachable. Try again later.
    this.set(item, { state: 'waiting', error: 'network' });
  }

  private async send(item: QueueItem, signal: AbortSignal): Promise<void> {
    const size = await this.deps.fileSize(item.filePath);
    if (size === null) throw new Fatal({ code: 'file-missing' });
    if (size !== item.bytesTotal) {
      // The file is not the one the saved parts came from.
      item.bytesTotal = size;
      item.upload = null;
      item.parts = [];
    }
    if (size === 0) throw new Fatal({ code: 'file-missing' });

    const started = await this.deps.api.start(item.lessonId, item.bytesTotal);
    if (started.dueAt !== undefined) item.dueAt = started.dueAt;
    if (started.state === 'ready') {
      return this.set(item, { state: 'done', doneAt: this.deps.now(), error: null });
    }
    if (!started.uploadId || !started.partSizeBytes || !started.partCount) {
      throw new ApiError('UPLOAD_NOT_STARTED');
    }
    if (item.upload && item.upload.uploadId !== started.uploadId) {
      // The server began a new upload (the old one was lost): the saved parts belong to the old.
      item.parts = [];
    }
    item.upload = {
      uploadId: started.uploadId,
      partSizeBytes: started.partSizeBytes,
      partCount: started.partCount,
    };
    this.emit();

    const upload = item.upload;
    const done = new Set(item.parts.map((part) => part.n));
    const missing: number[] = [];
    for (let n = 1; n <= upload.partCount; n++) if (!done.has(n)) missing.push(n);

    if (missing.length > 0) {
      await Effect.runPromise(this.partsProgram(item, upload, missing), { signal }).catch(
        (error: unknown) => {
          // Effect wraps failures; hand the original error on.
          throw unwrap(error);
        },
      );
    }
    if (signal.aborted) throw new Error('aborted');

    try {
      const result = await this.deps.api.complete(item.lessonId, item.parts, item.durationSec);
      await this.deps.api.progress(item.lessonId, item.bytesTotal).catch(() => undefined);
      this.set(item, { state: 'done', late: result.late, doneAt: this.deps.now(), error: null });
    } catch (error) {
      const code = codeOf(error);
      // The server found the stored file different from ours, or lost track of the parts.
      if (code === 'SIZE_MISMATCH' || code === 'INVALID_PARTS' || code === 'UPLOAD_NOT_STARTED') {
        await this.deps.api.abort(item.lessonId).catch(() => undefined);
        throw new UploadLost({ reason: code.toLowerCase().replace(/_/g, '-') });
      }
      throw error;
    }
  }

  /** All missing parts: sign in batches, send three at a time, retry each with a backoff. */
  private partsProgram(
    item: QueueItem,
    upload: NonNullable<QueueItem['upload']>,
    missing: number[],
  ) {
    const deps = this.deps;
    // Arrow functions keep `this`, so the generators below do not need it.
    const partLength = (n: number) => this.partLength(item, upload.partSizeBytes, n);
    const changed = () => this.set(item, {});
    const save = () => this.persist();
    const uploaded = () => this.uploadedBytes(item);
    const urls = new Map<number, string>();
    let lastReport = deps.now();

    const sign = (numbers: number[]) =>
      Effect.tryPromise({
        try: () => deps.api.sign(item.lessonId, numbers),
        catch: (cause) => {
          const code = codeOf(cause);
          return code ? new Fatal({ code }) : new Retriable({ cause });
        },
      }).pipe(
        Effect.tap((signed) =>
          Effect.sync(() => {
            for (const entry of signed) urls.set(entry.n, entry.url);
          }),
        ),
      );

    const sendPart = (n: number) =>
      Effect.gen(function* () {
        let url = urls.get(n);
        if (!url) {
          yield* sign([n]);
          url = urls.get(n)!;
        }
        const start = (n - 1) * upload.partSizeBytes;
        const length = partLength(n);
        const body = yield* Effect.tryPromise({
          try: () => deps.readPart(item.filePath, start, length),
          catch: () => new Fatal({ code: 'file-missing' }),
        });
        const put = url;
        const { etag } = yield* Effect.tryPromise({
          try: (abort) => deps.putPart(put, body, abort),
          catch: (cause) => {
            if (cause instanceof PartHttpError) {
              // 403: the URL ran out or was refused; 404/400: the upload is gone.
              if (cause.status === 404 || cause.status === 400) {
                return new UploadLost({ reason: 'upload-lost' });
              }
              if (
                cause.status >= 500 ||
                cause.status === 403 ||
                cause.status === 408 ||
                cause.status === 429
              ) {
                return new Retriable({ cause, status: cause.status });
              }
              return new Fatal({ code: `http-${cause.status}` });
            }
            return new Retriable({ cause });
          },
        });
        item.parts.push({ n, etag });
        changed();
        yield* Effect.promise(save);
        if (deps.now() - lastReport >= UPLOAD.progressEveryMs) {
          lastReport = deps.now();
          yield* Effect.promise(() =>
            deps.api.progress(item.lessonId, uploaded()).catch(() => undefined),
          );
        }
      }).pipe(
        // An expired or refused URL is signed again before the next try.
        Effect.tapError((error) =>
          Effect.sync(() => {
            if (error._tag === 'Retriable' && error.status === 403) urls.delete(n);
          }),
        ),
        Effect.retry({
          schedule: Schedule.exponential(`${deps.backoffMs ?? 1000} millis`).pipe(
            Schedule.jittered,
          ),
          times: deps.partRetries ?? 6,
          while: (error) => error._tag === 'Retriable',
        }),
      );

    return Effect.gen(function* () {
      for (let at = 0; at < missing.length; at += SIGN_BATCH) {
        const batch = missing.slice(at, at + SIGN_BATCH);
        yield* sign(batch);
        yield* Effect.forEach(batch, sendPart, { concurrency: UPLOAD.parallel, discard: true });
      }
    });
  }
}

/** A part that ran out of retries is a network problem to the queue: try the item again later. */
function unwrap(error: unknown): unknown {
  return (error as { _tag?: string } | null)?._tag === 'Retriable'
    ? (error as Retriable).cause
    : error;
}
