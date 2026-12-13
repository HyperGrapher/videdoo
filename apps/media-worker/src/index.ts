/**
 * Serves lesson recordings from R2 (plan/07 "Playback and download").
 *
 * A request is `GET <base>/recordings/…/<lesson>.mp4?exp=<ms>&sig=<hex>`. Convex signs the link
 * with `MEDIA_TOKEN_SECRET` (packages/shared/src/media-token.ts) and this Worker checks it before
 * it reads the bucket. `Range` requests are served so the player can seek; `?download=1` makes the
 * browser save the file (it is not part of the signature: it only changes a header).
 */
import { checkMediaToken } from '@videdoo/shared';

/** The few R2 members used here, so no Workers types package is needed. */
export interface R2ObjectLike {
  size: number;
  httpEtag: string;
}
export interface R2ObjectBodyLike extends R2ObjectLike {
  body: ReadableStream<Uint8Array>;
}
export interface R2BucketLike {
  head(key: string): Promise<R2ObjectLike | null>;
  get(
    key: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<R2ObjectBodyLike | null>;
}
export interface Env {
  BUCKET: R2BucketLike;
  MEDIA_TOKEN_SECRET: string;
}

/** Only recordings are ever served, whatever else is in the bucket. */
const KEY_PREFIX = 'recordings/';

const text = (status: number, message: string, headers: Record<string, string> = {}): Response =>
  new Response(message, {
    status,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  });

/** `/recordings/a/b.mp4` → `recordings/a/b.mp4`, or null for anything that could leave the prefix. */
export function keyFromPath(pathname: string): string | null {
  let key: string;
  try {
    key = pathname.slice(1).split('/').map(decodeURIComponent).join('/');
  } catch {
    return null;
  }
  if (!key.startsWith(KEY_PREFIX) || key.length === KEY_PREFIX.length) return null;
  const parts = key.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..' || part.includes('\\'))) {
    return null;
  }
  return key;
}

export type ByteRange = { start: number; end: number } | 'unsatisfiable' | null;

/**
 * One byte range of a file of `size` bytes. `null` means "serve the whole file" (no header, or a
 * form that is not supported, such as several ranges); `end` is inclusive.
 */
export function parseRange(header: string | null, size: number): ByteRange {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, from = '', to = ''] = match;
  if (from === '' && to === '') return null;
  if (from === '') {
    // The last N bytes.
    const count = Number(to);
    if (count === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - count), end: size - 1 };
  }
  const start = Number(from);
  if (start >= size) return 'unsatisfiable';
  const end = to === '' ? size - 1 : Math.min(Number(to), size - 1);
  if (end < start) return null;
  return { start, end };
}

export async function handle(
  request: Request,
  env: Env,
  now: number = Date.now(),
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return text(405, 'Method not allowed', { allow: 'GET, HEAD' });
  }
  const url = new URL(request.url);
  const key = keyFromPath(url.pathname);
  if (!key) return text(404, 'Not found');

  const expiresAt = Number(url.searchParams.get('exp'));
  const check = await checkMediaToken(
    env.MEDIA_TOKEN_SECRET,
    { key, expiresAt },
    url.searchParams.get('sig') ?? '',
    now,
  );
  if (check === 'invalid') return text(403, 'Forbidden');
  if (check === 'expired') return text(410, 'This link has expired');

  const head = await env.BUCKET.head(key);
  if (!head) return text(404, 'Not found');
  const size = head.size;

  const headers: Record<string, string> = {
    'content-type': 'video/mp4',
    'accept-ranges': 'bytes',
    etag: head.httpEtag,
    // Browsers may keep a part of the file for a while, but no shared cache may.
    'cache-control': 'private, max-age=600',
    'x-content-type-options': 'nosniff',
  };
  if (url.searchParams.get('download') === '1') {
    headers['content-disposition'] = 'attachment; filename="videdoo-lesson.mp4"';
  }

  const range = parseRange(request.headers.get('range'), size);
  if (range === 'unsatisfiable') {
    return new Response(null, {
      status: 416,
      headers: { ...headers, 'content-range': `bytes */${size}` },
    });
  }
  const start = range ? range.start : 0;
  const length = range ? range.end - range.start + 1 : size;
  headers['content-length'] = String(length);
  if (range) headers['content-range'] = `bytes ${range.start}-${range.end}/${size}`;
  const status = range ? 206 : 200;

  if (request.method === 'HEAD' || size === 0) return new Response(null, { status, headers });

  const object = await env.BUCKET.get(key, { range: { offset: start, length } });
  if (!object) return text(404, 'Not found');
  return new Response(object.body, { status, headers });
}

export default {
  fetch: (request: Request, env: Env): Promise<Response> => handle(request, env),
};
