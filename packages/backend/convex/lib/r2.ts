import { AwsClient } from 'aws4fetch';

/**
 * Presigned URLs for the private R2 bucket (S3 API). Signing is local crypto, so it works in
 * queries and mutations; nothing here calls the network. The bucket has no public access: reads
 * and writes go through these short-lived signed URLs (plan/01, "R2_PUBLIC_MEDIA_BASE").
 */

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

/** The R2 settings of this deployment, or null when they are not all set. */
export function r2Config(env: Record<string, string | undefined> = process.env): R2Config | null {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) return null;
  return {
    accountId: R2_ACCOUNT_ID,
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
    bucket: R2_BUCKET,
  };
}

export function objectUrl(config: R2Config, key: string): URL {
  // `new URL` resolves `..` and `.` segments before signing, which would sign another object.
  if (key.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new Error('Invalid R2 key');
  }
  const path = key.split('/').map(encodeURIComponent).join('/');
  return new URL(`https://${config.accountId}.r2.cloudflarestorage.com/${config.bucket}/${path}`);
}

/** `20261212T093000Z`. */
export function amzDate(ms: number): string {
  return new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

export interface PresignOptions {
  method: 'GET' | 'PUT' | 'DELETE' | 'POST' | 'HEAD';
  /** Seconds the URL stays valid (at most 7 days). */
  expiresSeconds: number;
  /**
   * Signs as if the request were made at the start of this many seconds (for example a day), so
   * everyone who asks within that window gets the same URL and the browser can cache the file.
   * The URL then stays valid for `expiresSeconds` counted from the start of the window.
   */
  bucketSeconds?: number;
  /** Headers the caller must send unchanged (Content-Type, Content-Length for uploads). */
  headers?: Record<string, string>;
  /** Query parameters that are signed with the URL (multipart: `uploadId`, `partNumber`). */
  query?: Record<string, string>;
  now?: number;
}

export async function presign(
  config: R2Config,
  key: string,
  options: PresignOptions,
): Promise<string> {
  const now = options.now ?? Date.now();
  const bucketMs = (options.bucketSeconds ?? 0) * 1000;
  const signedAt = bucketMs > 0 ? Math.floor(now / bucketMs) * bucketMs : now;

  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: 's3',
    region: 'auto',
  });
  const url = objectUrl(config, key);
  for (const [name, value] of Object.entries(options.query ?? {}))
    url.searchParams.set(name, value);
  url.searchParams.set('X-Amz-Expires', String(options.expiresSeconds));
  const signed = await client.sign(url, {
    method: options.method,
    headers: options.headers,
    aws: { signQuery: true, allHeaders: true, datetime: amzDate(signedAt) },
  });
  return signed.url;
}

const DAY = 24 * 60 * 60;

/** A read URL for something public (profile photo and intro video): same URL all day, valid 6+ days. */
export async function publicReadUrl(config: R2Config | null, key: string): Promise<string | null> {
  if (!config) return null;
  return await presign(config, key, {
    method: 'GET',
    expiresSeconds: 7 * DAY,
    bucketSeconds: DAY,
  });
}

/** A read URL for private files (credentials): valid for 10 to 20 minutes. */
export async function privateReadUrl(config: R2Config | null, key: string): Promise<string | null> {
  if (!config) return null;
  return await presign(config, key, {
    method: 'GET',
    expiresSeconds: 20 * 60,
    bucketSeconds: 10 * 60,
  });
}

/** An upload URL; the caller must send exactly this Content-Type and Content-Length. */
export async function uploadUrl(
  config: R2Config,
  key: string,
  contentType: string,
  size: number,
): Promise<{ url: string; headers: Record<string, string> }> {
  const headers = { 'Content-Type': contentType, 'Content-Length': String(size) };
  const url = await presign(config, key, { method: 'PUT', expiresSeconds: 15 * 60, headers });
  return { url, headers };
}
