import { fragmentedOpus } from '@videdoo/media/test-fixtures';
import { describe, expect, it } from 'vitest';
import { assembleParts, assemblePart } from './assemble';
import { createBrowserRecordingBackend, RECORDING_LOCK_PREFIX } from './backend';
import { joinRecording } from './join';
import { memoryStores } from './memory-stores';
import { runUploadPass, type UploadView } from './runner';
import { newJob } from './types';
import { uploadJob, type UploadApi } from './uploader';

const bytes = (...values: number[]) => new Blob([new Uint8Array(values)]);
const text = async (blob: Blob) => [...new Uint8Array(await blob.arrayBuffer())];

describe('assemble', () => {
  it('puts pieces end to end and lets a piece that starts earlier replace what follows', async () => {
    const part = assemblePart([
      { position: 0, blob: bytes(1, 2, 3, 4) },
      { position: 4, blob: bytes(5, 6) },
      { position: 2, blob: bytes(9, 9, 9) },
    ]);
    expect(await text(part)).toEqual([1, 2, 9, 9, 9]);
  });

  it('stops at a hole and orders parts', async () => {
    expect(
      await text(
        assemblePart([
          { position: 0, blob: bytes(1, 2) },
          { position: 5, blob: bytes(7) },
        ]),
      ),
    ).toEqual([1, 2]);
    const parts = assembleParts([
      { part: 1, seq: 0, position: 0, blob: bytes(3) },
      { part: 0, seq: 1, position: 1, blob: bytes(2) },
      { part: 0, seq: 0, position: 0, blob: bytes(1) },
      { part: 2, seq: 0, position: 0, blob: new Blob([]) },
    ]);
    expect(await Promise.all(parts.map(text))).toEqual([[1, 2], [3]]);
  });
});

async function recordedLesson(stores = memoryStores(), seconds = 4) {
  const backend = createBrowserRecordingBackend(stores, { hold: async () => () => {} });
  const handle = await backend.open('lesson1');
  const whole = await fragmentedOpus(seconds);
  // The recorder hands the file over in pieces.
  let position = 0;
  for (let at = 0; at < whole.byteLength; at += 500) {
    const piece = whole.slice(at, at + 500);
    await backend.writeChunk(handle, piece, position);
    position += piece.byteLength;
  }
  return { stores, backend, handle };
}

describe('browser recording backend', () => {
  it('keeps the pieces, then joins them into one fast-start file', async () => {
    const { stores, backend, handle } = await recordedLesson();
    expect((await stores.jobs.get('lesson1'))?.stage).toBe('recording');
    expect((await stores.chunks.load('lesson1')).length).toBeGreaterThan(1);

    const result = await backend.finalize(handle);
    expect(result.durationSec).toBeCloseTo(4, 0);
    const job = await stores.jobs.get('lesson1');
    expect(job).toMatchObject({ stage: 'ready', parts: 1 });
    expect(job!.bytesTotal).toBeGreaterThan(0);
    expect(stores.fileBytes.get(`lesson1/${job!.fileName}`)?.byteLength).toBe(job!.bytesTotal);
    expect(await stores.chunks.load('lesson1')).toEqual([]);
  });

  it('adds a second visit to the first file instead of replacing it', async () => {
    const { stores, backend, handle } = await recordedLesson(undefined, 3);
    await backend.finalize(handle);
    const first = (await stores.jobs.get('lesson1'))!;

    const again = await backend.open('lesson1');
    const more = await fragmentedOpus(2);
    await backend.writeChunk(again, more, 0);
    const result = await backend.finalize(again);
    expect(result.durationSec).toBeCloseTo(5, 0);
    const job = (await stores.jobs.get('lesson1'))!;
    expect(job.fileName).not.toBe(first.fileName);
    expect(stores.fileBytes.has(`lesson1/${first.fileName}`)).toBe(false);
  });

  it('refuses a piece for a part that is not open, and joins nothing from an empty lesson', async () => {
    const stores = memoryStores();
    const backend = createBrowserRecordingBackend(stores, { hold: async () => () => {} });
    await expect(
      backend.writeChunk({ id: 'p9', lessonId: 'x' }, new Uint8Array(1), 0),
    ).rejects.toThrow('WRITE_FAILED');
    await expect(joinRecording('x', stores)).rejects.toThrow('NOTHING_RECORDED');
  });
});

/** A fake of the server and R2 that checks what the upload sends. */
function fakeUpload(options: { failPartOnce?: number; hideEtag?: boolean } = {}) {
  const calls: string[] = [];
  const stored = new Map<number, number>();
  let failed = false;
  const api: UploadApi = {
    async start(_lessonId, bytesTotal) {
      calls.push('start');
      return {
        state: 'upload',
        uploadId: 'u1',
        partSizeBytes: 1000,
        partCount: Math.ceil(bytesTotal / 1000),
      };
    },
    async sign(_lessonId, numbers) {
      calls.push(`sign:${numbers.join(',')}`);
      return numbers.map((n) => ({ n, url: `https://r2.test/part/${n}` }));
    },
    async progress() {
      calls.push('progress');
    },
    async complete(_lessonId, parts) {
      calls.push(`complete:${parts.length}`);
      return { late: false };
    },
    async abort() {
      calls.push('abort');
    },
  };
  const fetchPart = (async (url: string, init: RequestInit) => {
    const n = Number(url.split('/').pop());
    if (options.failPartOnce === n && !failed) {
      failed = true;
      return new Response(null, { status: 500 });
    }
    stored.set(n, (init.body as Blob).size);
    return new Response(null, {
      status: 200,
      headers: options.hideEtag ? {} : { etag: `"e${n}"` },
    });
  }) as unknown as typeof fetch;
  return { api, fetchPart, calls, stored };
}

async function readyJob(size = 2500) {
  const stores = memoryStores();
  const writer = await stores.files.create('l1', 'lesson-1.mp4');
  const w = writer.getWriter();
  await w.write({ type: 'write', data: new Uint8Array(size).fill(7), position: 0 });
  await w.close();
  const job = {
    ...newJob('l1', 1),
    stage: 'ready' as const,
    fileName: 'lesson-1.mp4',
    bytesTotal: size,
    durationSec: 60,
  };
  await stores.jobs.put(job);
  return { stores, job };
}

describe('upload', () => {
  const sleep = async () => {};

  it('sends every part, retries one that failed, and tidies up when the server has it', async () => {
    const { stores, job } = await readyJob();
    const fake = fakeUpload({ failPartOnce: 2 });
    const done = await uploadJob(job, { api: fake.api, stores, fetch: fake.fetchPart, sleep });
    expect(done.stage).toBe('done');
    expect([...fake.stored].sort()).toEqual([
      [1, 1000],
      [2, 1000],
      [3, 500],
    ]);
    expect(fake.calls).toContain('complete:3');
    expect(await stores.jobs.get('l1')).toBeNull();
    expect(stores.fileBytes.size).toBe(0);
  });

  it('resumes: parts the job already has are not sent again', async () => {
    const { stores, job } = await readyJob();
    const first = fakeUpload();
    await stores.jobs.put({
      ...job,
      upload: { uploadId: 'u1', partSizeBytes: 1000, done: [{ n: 1, etag: '"e1"' }] },
      bytesUploaded: 1000,
    });
    const resumed = (await stores.jobs.get('l1'))!;
    await uploadJob(resumed, { api: first.api, stores, fetch: first.fetchPart, sleep });
    expect([...first.stored.keys()].sort()).toEqual([2, 3]);
    expect(first.calls).toContain('complete:3');
  });

  it('keeps the job with a code when R2 hides the ETag, and does not retry it by itself', async () => {
    const { stores, job } = await readyJob();
    const fake = fakeUpload({ hideEtag: true });
    await expect(
      uploadJob(job, { api: fake.api, stores, fetch: fake.fetchPart, sleep }),
    ).rejects.toThrow('etag-hidden');
    const kept = (await stores.jobs.get('l1'))!;
    expect(kept).toMatchObject({ stage: 'ready', error: 'etag-hidden', failed: false });
  });

  it('a pass joins a recording whose tab died and uploads it, but not while a lesson is recorded', async () => {
    const { stores } = await recordedLesson(undefined, 3);
    expect((await stores.jobs.get('lesson1'))?.stage).toBe('recording');
    const fake = fakeUpload();
    const seen: UploadView[][] = [];
    const deps = {
      stores,
      api: fake.api,
      fetch: fake.fetchPart,
      sleep,
      onChange: (views: UploadView[]) => seen.push(views),
      whenNotRecording: async (_id: string, work: () => Promise<void>) => {
        await work();
        return true;
      },
    };
    // Another lesson is being recorded in some tab: the dead one is joined, nothing is uploaded.
    await runUploadPass({ ...deps, heldLocks: async () => [`${RECORDING_LOCK_PREFIX}other`] });
    expect((await stores.jobs.get('lesson1'))?.stage).toBe('ready');
    expect(fake.calls).toEqual([]);

    await runUploadPass({ ...deps, heldLocks: async () => [] });
    expect(fake.calls).toContain('start');
    expect(await stores.jobs.get('lesson1')).toBeNull();
    expect(seen.flat().some((view) => view.state === 'finishing')).toBe(true);
  });
});
