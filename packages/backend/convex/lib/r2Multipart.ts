import { AwsClient } from 'aws4fetch';
import { objectUrl, presign, type R2Config } from './r2';

/**
 * R2's multipart upload through the S3 API (plan/07 "Upload"): the teacher's desktop app uploads
 * the parts straight to R2 with presigned URLs, and only these calls, made from Convex actions,
 * start, finish or abort the upload. `fetchImpl` is the network, replaceable in tests.
 */

export type FetchImpl = (url: string, init: RequestInit) => Promise<Response>;

/** R2: every part but the last is the same size, at least 5 MiB, and there are at most 10,000. */
export const MIN_PART_BYTES = 5 * 1024 * 1024;
export const MAX_PARTS = 10_000;
/** The upload part size we ask for (plan/07: 16 MiB). */
export const PART_BYTES = 16 * 1024 * 1024;

const defaultFetch: FetchImpl = (url, init) => fetch(url, init);

function client(config: R2Config): AwsClient {
  return new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: 's3',
    region: 'auto',
  });
}

async function call(
  config: R2Config,
  key: string,
  method: 'POST' | 'DELETE' | 'HEAD' | 'GET',
  query: Record<string, string>,
  body: string | undefined,
  fetchImpl: FetchImpl,
): Promise<Response> {
  const url = objectUrl(config, key);
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
  const signed = await client(config).sign(url, {
    method,
    ...(body === undefined
      ? {}
      : { body, headers: { 'Content-Type': 'application/xml; charset=utf-8' } }),
  });
  return await fetchImpl(signed.url, {
    method,
    headers: signed.headers,
    ...(body === undefined ? {} : { body }),
  });
}

/** How many parts a file of `bytes` has at `partBytes` per part. */
export function partCount(bytes: number, partBytes = PART_BYTES): number {
  return Math.max(1, Math.ceil(bytes / partBytes));
}

/** The part size for a file: 16 MiB, larger only when 10,000 parts would not be enough. */
export function partSizeFor(bytes: number): number {
  if (bytes / PART_BYTES <= MAX_PARTS) return PART_BYTES;
  return Math.ceil(bytes / MAX_PARTS / (1024 * 1024)) * 1024 * 1024;
}

export async function createMultipartUpload(
  config: R2Config,
  key: string,
  fetchImpl: FetchImpl = defaultFetch,
): Promise<string> {
  const response = await call(config, key, 'POST', { uploads: '' }, undefined, fetchImpl);
  const text = await response.text();
  const id = /<UploadId>([^<]+)<\/UploadId>/.exec(text)?.[1];
  if (!response.ok || !id) throw new Error(`R2 refused to start the upload (${response.status})`);
  return id;
}

/** A URL the desktop app PUTs one part to; the ETag header of the answer goes to `complete`. */
export async function presignUploadPart(
  config: R2Config,
  key: string,
  uploadId: string,
  partNumber: number,
  now?: number,
): Promise<string> {
  return await presign(config, key, {
    method: 'PUT',
    expiresSeconds: 6 * 60 * 60,
    query: { partNumber: String(partNumber), uploadId },
    ...(now === undefined ? {} : { now }),
  });
}

export interface UploadedPart {
  n: number;
  etag: string;
}

export async function completeMultipartUpload(
  config: R2Config,
  key: string,
  uploadId: string,
  parts: UploadedPart[],
  fetchImpl: FetchImpl = defaultFetch,
): Promise<void> {
  const sorted = [...parts].sort((a, b) => a.n - b.n);
  const body =
    '<CompleteMultipartUpload>' +
    sorted
      .map(
        (part) =>
          `<Part><PartNumber>${part.n}</PartNumber><ETag>${escapeXml(part.etag)}</ETag></Part>`,
      )
      .join('') +
    '</CompleteMultipartUpload>';
  const response = await call(config, key, 'POST', { uploadId }, body, fetchImpl);
  const text = await response.text();
  // S3 can answer 200 with an <Error> in the body.
  if (!response.ok || text.includes('<Error>')) {
    throw new Error(`R2 refused to finish the upload (${response.status})`);
  }
}

export async function abortMultipartUpload(
  config: R2Config,
  key: string,
  uploadId: string,
  fetchImpl: FetchImpl = defaultFetch,
): Promise<void> {
  const response = await call(config, key, 'DELETE', { uploadId }, undefined, fetchImpl);
  // 404: already finished or aborted, which is what the caller wants.
  if (!response.ok && response.status !== 404) {
    throw new Error(`R2 refused to abort the upload (${response.status})`);
  }
}

/** The size of a stored object, or null when it does not exist. */
export async function headObjectSize(
  config: R2Config,
  key: string,
  fetchImpl: FetchImpl = defaultFetch,
): Promise<number | null> {
  const response = await call(config, key, 'HEAD', {}, undefined, fetchImpl);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`R2 refused the size check (${response.status})`);
  const length = Number(response.headers.get('content-length'));
  return Number.isFinite(length) ? length : null;
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
