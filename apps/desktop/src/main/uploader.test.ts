import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile, stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UploadItem } from '@videdoo/shared/desktop-bridge';
import {
  ApiError,
  Uploader,
  type QueueItem,
  type UploaderApi,
  type UploaderDeps,
} from './uploader';
import { JsonQueueStore, fileSizeOf, putPartWithFetch, readFilePart } from './uploader-io';

const PART = 64 * 1024;
const LESSON = 'lesson1';

/**
 * A small S3-compatible server and the "Convex" side in one: it stores parts like R2's
 * UploadPart, remembers their ETags and joins them like CompleteMultipartUpload. Behaviour is
 * switched per test (fail a part, expire a URL, stop after some parts).
 */
class FakeBackend {
  server!: Server;
  base = '';
  uploadId = 'up-1';
  uploads = 0;
  parts = new Map<number, Buffer>();
  /** Every PUT that reached the server, by part number. */
  puts: number[] = [];
  signCalls: number[][] = [];
  completed: Buffer | null = null;
  late = false;
  dueAt = 1_000_000;
  /** What the next PUT of a part answers, taken from the front. */
  failures: Record<number, number[]> = {};
  apiError: string | null = null;
  onPut: (n: number) => void = () => {};

  async listen() {
    this.server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://x');
      const n = Number(url.searchParams.get('partNumber'));
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        if (req.method !== 'PUT' || url.searchParams.get('uploadId') !== this.uploadId) {
          res.writeHead(404).end();
          return;
        }
        this.puts.push(n);
        const failure = this.failures[n]?.shift();
        if (failure) {
          res.writeHead(failure).end();
          return;
        }
        const body = Buffer.concat(chunks);
        this.parts.set(n, body);
        res.writeHead(200, { ETag: `"${createHash('md5').update(body).digest('hex')}"` }).end();
        this.onPut(n);
      });
    });
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async close() {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  api(): UploaderApi {
    const refuse = () => {
      if (this.apiError) throw new ApiError(this.apiError);
    };
    return {
      start: async (_lessonId, bytesTotal) => {
        refuse();
        this.uploads += 1;
        return {
          state: 'upload',
          dueAt: this.dueAt,
          uploadId: this.uploadId,
          partSizeBytes: PART,
          partCount: Math.max(1, Math.ceil(bytesTotal / PART)),
        };
      },
      sign: async (_lessonId, numbers) => {
        refuse();
        this.signCalls.push(numbers);
        return numbers.map((n) => ({
          n,
          url: `${this.base}/object?partNumber=${n}&uploadId=${this.uploadId}`,
        }));
      },
      progress: async () => {},
      complete: async (_lessonId, parts) => {
        refuse();
        const sorted = [...parts].sort((a, b) => a.n - b.n);
        for (const part of sorted) {
          const stored = this.parts.get(part.n);
          if (!stored) throw new ApiError('INVALID_PARTS');
          if (`"${createHash('md5').update(stored).digest('hex')}"` !== part.etag) {
            throw new ApiError('INVALID_PARTS');
          }
        }
        this.completed = Buffer.concat(sorted.map((part) => this.parts.get(part.n)!));
        return { late: this.late };
      },
      abort: async () => {},
    };
  }
}

let dir: string;
let backend: FakeBackend;
let content: Buffer;
let filePath: string;
let inLesson: boolean;
let changes: UploadItem[][];
let now: number;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'uploader-'));
  backend = new FakeBackend();
  await backend.listen();
  content = randomBytes(PART * 5 + 1234); // 6 parts, the last one short
  filePath = join(dir, 'lesson.mp4');
  await writeFile(filePath, content);
  inLesson = false;
  changes = [];
  now = 2_000_000;
});

afterEach(async () => {
  await backend.close();
  await rm(dir, { recursive: true, force: true });
});

function makeUploader(overrides: Partial<UploaderDeps> = {}) {
  const store = new JsonQueueStore(join(dir, 'uploads.json'));
  const awake = { starts: 0, stops: 0 };
  const uploader = new Uploader({
    api: backend.api(),
    readPart: readFilePart,
    putPart: putPartWithFetch,
    fileSize: fileSizeOf,
    removeLocal: async (_id, path) => {
      await rm(path, { force: true });
    },
    store,
    now: () => now,
    inLesson: () => inLesson,
    onChange: (items) => changes.push(items),
    keepAwake: {
      start: () => void (awake.starts += 1),
      stop: () => void (awake.stops += 1),
    },
    backoffMs: 1,
    ...overrides,
  });
  return { uploader, store, awake };
}

const enqueue = (uploader: Uploader) =>
  uploader.enqueue({ lessonId: LESSON, filePath, bytesTotal: content.length, durationSec: 12 });

async function until(check: () => boolean, ms = 8000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('timed out waiting');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const stateOf = (uploader: Uploader) => uploader.list()[0]?.state;

describe('Uploader against a local S3-compatible server', () => {
  it('uploads every part, joins them and ends up done with the exact bytes', async () => {
    const { uploader, awake } = makeUploader();
    await uploader.load();
    enqueue(uploader);
    await until(() => stateOf(uploader) === 'done');

    expect(backend.completed?.equals(content)).toBe(true);
    expect([...backend.puts].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(uploader.list()[0]).toMatchObject({
      lessonId: LESSON,
      state: 'done',
      bytesTotal: content.length,
      bytesUploaded: content.length,
      dueAt: 1_000_000,
      late: false,
      error: null,
    });
    // The sleep blocker is released once the queue is idle.
    await until(() => awake.stops === awake.starts);
    expect(awake.starts).toBeGreaterThan(0);
    // The renderer saw it move: 0 bytes first, all bytes last.
    expect(changes[0]![0]?.bytesUploaded ?? 0).toBe(0);
    expect(changes.at(-1)![0]!.bytesUploaded).toBe(content.length);
  });

  it('sends at most three parts at the same time', async () => {
    let active = 0;
    let peak = 0;
    const { uploader } = makeUploader({
      putPart: async (url, body, signal) => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 20));
        try {
          return await putPartWithFetch(url, body, signal);
        } finally {
          active -= 1;
        }
      },
    });
    await uploader.load();
    enqueue(uploader);
    await until(() => stateOf(uploader) === 'done');
    expect(peak).toBe(3);
  });

  it('retries a part that fails and signs a new URL after a 403', async () => {
    backend.failures = { 2: [500, 503], 4: [403] };
    const { uploader } = makeUploader();
    await uploader.load();
    enqueue(uploader);
    await until(() => stateOf(uploader) === 'done');
    expect(backend.completed?.equals(content)).toBe(true);
    expect(backend.puts.filter((n) => n === 2)).toHaveLength(3);
    // Part 4 asked for a fresh URL after the 403.
    expect(backend.signCalls.some((numbers) => numbers.length === 1 && numbers[0] === 4)).toBe(
      true,
    );
  });

  it('survives a kill: a new uploader sends only the parts that are missing', async () => {
    const first = makeUploader();
    await first.uploader.load();
    // Stop after the third part reaches the server, as if the app were killed.
    backend.onPut = () => {
      if (backend.parts.size === 3) void first.uploader.shutdown();
    };
    enqueue(first.uploader);
    await until(() => backend.parts.size >= 3);
    await first.uploader.shutdown();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const saved = await first.store.load();
    expect(saved[0]!.parts.length).toBeGreaterThanOrEqual(1);
    expect(saved[0]!.parts.length).toBeLessThan(6);
    expect(backend.completed).toBeNull();
    const sentBefore = backend.puts.length;
    const alreadyStored = new Set(saved[0]!.parts.map((part) => part.n));

    // A new process: it loads the queue from disk and carries on.
    backend.onPut = () => {};
    const second = makeUploader();
    await second.uploader.load();
    expect(stateOf(second.uploader)).toBe('queued');
    second.uploader.kick();
    await until(() => stateOf(second.uploader) === 'done');

    expect(backend.completed?.equals(content)).toBe(true);
    const resent = backend.puts.slice(sentBefore);
    for (const n of alreadyStored) expect(resent).not.toContain(n);
    expect(resent.length).toBe(6 - alreadyStored.size);
  });

  it('leaves the line free while a lesson runs and goes on after it', async () => {
    inLesson = true;
    const { uploader } = makeUploader();
    await uploader.load();
    enqueue(uploader);
    await until(() => stateOf(uploader) === 'paused');
    expect(backend.puts).toEqual([]);

    inLesson = false;
    uploader.kick();
    await until(() => stateOf(uploader) === 'done');
    expect(backend.completed?.equals(content)).toBe(true);
  });

  it('stops a running upload when a lesson starts, and keeps the parts it has', async () => {
    const slow = makeUploader({
      putPart: async (url, body, signal) => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        return await putPartWithFetch(url, body, signal);
      },
    });
    await slow.uploader.load();
    enqueue(slow.uploader);
    await until(() => backend.parts.size >= 2);
    inLesson = true;
    slow.uploader.pause();
    await until(() => stateOf(slow.uploader) === 'paused');
    const stored = backend.parts.size;
    expect(stored).toBeLessThan(6);

    inLesson = false;
    slow.uploader.kick();
    await until(() => stateOf(slow.uploader) === 'done');
    expect(backend.completed?.equals(content)).toBe(true);
    // Parts that were saved are not sent again.
    expect(new Set(backend.puts).size).toBe(6);
  });

  it('waits and tries again when the network or the server is down', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { uploader } = makeUploader({
        api: {
          ...backend.api(),
          start: async () => {
            throw new Error('fetch failed');
          },
        },
      });
      await uploader.load();
      enqueue(uploader);
      await vi.waitFor(() => expect(stateOf(uploader)).toBe('waiting'));
      expect(uploader.list()[0]!.error).toBe('network');
      uploader.shutdown();
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits for the person to sign in again, and fails with a code for a server refusal', async () => {
    backend.apiError = 'UNAUTHENTICATED';
    const signedOut = makeUploader();
    await signedOut.uploader.load();
    enqueue(signedOut.uploader);
    await until(() => stateOf(signedOut.uploader) === 'waiting');
    expect(signedOut.uploader.list()[0]!.error).toBe('signed-out');
    await signedOut.uploader.shutdown();

    backend.apiError = 'FORBIDDEN';
    const refused = makeUploader();
    await refused.store.save([]);
    await refused.uploader.load();
    enqueue(refused.uploader);
    await until(() => stateOf(refused.uploader) === 'failed');
    expect(refused.uploader.list()[0]!.error).toBe('FORBIDDEN');
    await refused.uploader.shutdown();
  });

  it('fails with file-missing when the recording is gone', async () => {
    const { uploader } = makeUploader();
    await uploader.load();
    await rm(filePath);
    enqueue(uploader);
    await until(() => stateOf(uploader) === 'failed');
    expect(uploader.list()[0]!.error).toBe('file-missing');
  });

  it('starts the upload over when R2 has lost it', async () => {
    backend.failures = { 3: [404] };
    const { uploader } = makeUploader();
    await uploader.load();
    enqueue(uploader);
    await until(() => stateOf(uploader) === 'done');
    expect(backend.uploads).toBeGreaterThanOrEqual(2);
    expect(backend.completed?.equals(content)).toBe(true);
  });

  it('marks a recording that became ready after the deadline as late', async () => {
    backend.late = true;
    const { uploader } = makeUploader();
    await uploader.load();
    enqueue(uploader);
    await until(() => stateOf(uploader) === 'done');
    expect(uploader.list()[0]!.late).toBe(true);
  });

  it('treats a recording the server already has as done without sending anything', async () => {
    const { uploader } = makeUploader({
      api: { ...backend.api(), start: async () => ({ state: 'ready', dueAt: 5 }) },
    });
    await uploader.load();
    enqueue(uploader);
    await until(() => stateOf(uploader) === 'done');
    expect(backend.puts).toEqual([]);
  });

  it('keeps the file a week after the upload and then deletes it', async () => {
    const { uploader } = makeUploader();
    await uploader.load();
    enqueue(uploader);
    await until(() => stateOf(uploader) === 'done');
    await uploader.sweepLocal();
    expect(await fileSizeOf(filePath)).toBe(content.length);
    now += 6 * 24 * 3_600_000;
    await uploader.sweepLocal();
    expect(await fileSizeOf(filePath)).toBe(content.length);
    now += 2 * 24 * 3_600_000;
    await uploader.sweepLocal();
    expect(await fileSizeOf(filePath)).toBeNull();
    expect(uploader.list()).toEqual([]);
  });

  it('lists failed uploads first, then the soonest deadline, and pending() leaves done and failed out', async () => {
    const { uploader, store } = makeUploader();
    const base: QueueItem = {
      lessonId: 'a',
      filePath,
      bytesTotal: 10,
      durationSec: 1,
      upload: null,
      parts: [],
      dueAt: 300,
      state: 'queued',
      error: null,
      late: false,
      doneAt: null,
      restarts: 0,
    };
    await store.save([
      base,
      { ...base, lessonId: 'b', dueAt: 100 },
      { ...base, lessonId: 'c', state: 'failed', error: 'x' },
      { ...base, lessonId: 'd', state: 'done', doneAt: 5 },
    ]);
    await uploader.load();
    expect(uploader.list().map((item) => item.lessonId)).toEqual(['c', 'b', 'a', 'd']);
    expect(uploader.pending().map((item) => item.lessonId)).toEqual(['b', 'a']);
  });
});

describe('putPartWithFetch and readFilePart', () => {
  it('reads exact slices and reports a short file', async () => {
    expect(Buffer.from(await readFilePart(filePath, 10, 20)).equals(content.subarray(10, 30))).toBe(
      true,
    );
    await expect(readFilePart(filePath, content.length - 5, 50)).rejects.toThrow('shorter');
    expect((await stat(filePath)).size).toBe(content.length);
  });

  it('needs the ETag header', async () => {
    const noEtag = vi.fn(async () => new Response(null, { status: 200 }));
    await expect(
      putPartWithFetch('http://x', new Uint8Array(1), new AbortController().signal, noEtag),
    ).rejects.toThrow('ETag');
  });
});
