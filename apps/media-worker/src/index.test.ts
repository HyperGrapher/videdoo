import { signMediaToken } from '@videdoo/shared';
import { describe, expect, it } from 'vitest';
import { handle, keyFromPath, parseRange, type Env, type R2BucketLike } from './index';

const SECRET = 'a-secret-of-at-least-32-bytes-for-tests';
const KEY = 'recordings/2026/12/lesson-1.mp4';
const NOW = Date.UTC(2026, 11, 14, 10, 0, 0);
const BYTES = new Uint8Array(1000).map((_, i) => i % 251);

function bucket(files: Record<string, Uint8Array>): R2BucketLike & { reads: number } {
  const fake = {
    reads: 0,
    async head(key: string) {
      const file = files[key];
      return file ? { size: file.length, httpEtag: '"etag-1"' } : null;
    },
    async get(key: string, options?: { range: { offset: number; length: number } }) {
      const file = files[key];
      if (!file) return null;
      fake.reads++;
      const slice = options
        ? file.slice(options.range.offset, options.range.offset + options.range.length)
        : file;
      return {
        size: file.length,
        httpEtag: '"etag-1"',
        body: new Blob([slice as BlobPart]).stream() as ReadableStream<Uint8Array>,
      };
    },
  };
  return fake;
}

const env = (files: Record<string, Uint8Array> = { [KEY]: BYTES }): Env & { reads: number } => {
  const fake = bucket(files);
  return {
    BUCKET: fake,
    MEDIA_TOKEN_SECRET: SECRET,
    get reads() {
      return fake.reads;
    },
  };
};

async function link(key = KEY, expiresAt = NOW + 60_000, extra = ''): Promise<string> {
  const sig = await signMediaToken(SECRET, { key, expiresAt });
  return `https://media.example.com/${key}?exp=${expiresAt}&sig=${sig}${extra}`;
}

const get = (url: string, headers: Record<string, string> = {}, method = 'GET') =>
  new Request(url, { method, headers });

describe('keyFromPath', () => {
  it('only gives keys under recordings/', () => {
    expect(keyFromPath('/recordings/a/b.mp4')).toBe('recordings/a/b.mp4');
    expect(keyFromPath('/recordings/a%20b/c.mp4')).toBe('recordings/a b/c.mp4');
    for (const bad of [
      '/',
      '/recordings/',
      '/other/a.mp4',
      '/recordings/../secret',
      '/recordings//a',
      '/recordings/%2e%2e/x',
      '/recordings/%E0%A4%A',
    ]) {
      expect(keyFromPath(bad)).toBeNull();
    }
  });
});

describe('parseRange', () => {
  it('reads one range and clamps it to the file', () => {
    expect(parseRange(null, 1000)).toBeNull();
    expect(parseRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 });
    expect(parseRange('bytes=900-', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange('bytes=900-5000', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange('bytes=-5000', 1000)).toEqual({ start: 0, end: 999 });
  });
  it('is unsatisfiable past the end, and ignores forms it does not support', () => {
    expect(parseRange('bytes=1000-', 1000)).toBe('unsatisfiable');
    expect(parseRange('bytes=-0', 1000)).toBe('unsatisfiable');
    expect(parseRange('bytes=0-1,5-6', 1000)).toBeNull();
    expect(parseRange('items=0-1', 1000)).toBeNull();
    expect(parseRange('bytes=5-2', 1000)).toBeNull();
    expect(parseRange('bytes=-', 1000)).toBeNull();
  });
});

describe('media Worker', () => {
  it('serves the whole file with a valid link', async () => {
    const res = await handle(get(await link()), env(), NOW);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('video/mp4');
    expect(res.headers.get('accept-ranges')).toBe('bytes');
    expect(res.headers.get('content-length')).toBe('1000');
    expect(res.headers.get('content-disposition')).toBeNull();
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES);
  });

  it('serves a byte range as 206 with Content-Range', async () => {
    const res = await handle(get(await link(), { range: 'bytes=100-199' }), env(), NOW);
    expect(res.status).toBe(206);
    expect(res.headers.get('content-range')).toBe('bytes 100-199/1000');
    expect(res.headers.get('content-length')).toBe('100');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES.slice(100, 200));
    const tail = await handle(get(await link(), { range: 'bytes=-10' }), env(), NOW);
    expect(new Uint8Array(await tail.arrayBuffer())).toEqual(BYTES.slice(990));
  });

  it('answers 416 for a range past the end, without reading the file', async () => {
    const e = env();
    const res = await handle(get(await link(), { range: 'bytes=5000-' }), e, NOW);
    expect(res.status).toBe(416);
    expect(res.headers.get('content-range')).toBe('bytes */1000');
    expect(e.reads).toBe(0);
  });

  it('asks the browser to save the file for ?download=1, and the signature still holds', async () => {
    const res = await handle(get(await link(KEY, NOW + 60_000, '&download=1')), env(), NOW);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('attachment');
  });

  it('answers HEAD without a body', async () => {
    const e = env();
    const res = await handle(get(await link(), {}, 'HEAD'), e, NOW);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-length')).toBe('1000');
    expect(e.reads).toBe(0);
  });

  it('refuses bad links before it reads the bucket', async () => {
    const e = env();
    const good = await link();
    expect((await handle(get(good.replace('sig=', 'sig=0')), e, NOW)).status).toBe(403);
    expect(
      (await handle(get(good.replace(/exp=\d+/, `exp=${NOW + 999_999}`)), e, NOW)).status,
    ).toBe(403);
    expect((await handle(get(good.replace(/&sig=.*/, '')), e, NOW)).status).toBe(403);
    expect((await handle(get(await link(KEY, NOW - 1)), e, NOW)).status).toBe(410);
    expect(e.reads).toBe(0);
  });

  it('does not let a link for one recording open another', async () => {
    const other = 'recordings/2026/12/lesson-2.mp4';
    const e = env({ [KEY]: BYTES, [other]: new Uint8Array(10) });
    const forged = (await link()).replace('lesson-1', 'lesson-2');
    expect((await handle(get(forged), e, NOW)).status).toBe(403);
  });

  it('answers 404 for a file that is not there, a path outside recordings/, and 405 for POST', async () => {
    expect((await handle(get(await link(KEY)), env({}), NOW)).status).toBe(404);
    const secret = 'notes/private.txt';
    const e = env({ [secret]: new Uint8Array(3) });
    expect((await handle(get(await link(secret)), e, NOW)).status).toBe(404);
    expect((await handle(get(await link(), {}, 'POST'), env(), NOW)).status).toBe(405);
  });
});
