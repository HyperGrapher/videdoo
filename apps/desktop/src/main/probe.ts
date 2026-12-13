import { randomFillSync } from 'node:crypto';
import type { UploadProbeRequest, UploadProbeResult } from '@videdoo/shared/desktop-bridge';

/** Where the signed probe URL may point: our R2 bucket's S3 endpoint, over https. */
export function isProbeUrlAllowed(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && url.hostname.endsWith('.r2.cloudflarestorage.com');
  } catch {
    return false;
  }
}

export interface ProbeDeps {
  fetch(
    url: string,
    init: { method: 'PUT'; headers: Record<string, string>; body: Uint8Array<ArrayBuffer> },
  ): Promise<{ ok: boolean }>;
  /** Milliseconds, monotonic. */
  now(): number;
}

/**
 * Uploads `bytes` of random data to the signed URL and times it (the tech check's upload speed).
 * Runs in the main process: the page is loaded from a file, which has no web origin the bucket's
 * CORS rule could allow. The URL is checked here too, so a compromised page cannot make the main
 * process send data to any other host. Network errors give `ok: false`, not a rejection.
 */
export async function runUploadProbe(
  request: UploadProbeRequest,
  deps: ProbeDeps,
): Promise<UploadProbeResult> {
  if (!isProbeUrlAllowed(request.url)) return { ok: false, seconds: 0 };
  // Random bytes, so a compressing proxy cannot make the line look faster than it is.
  const body = new Uint8Array(request.bytes);
  randomFillSync(body);
  const started = deps.now();
  try {
    const response = await deps.fetch(request.url, {
      method: 'PUT',
      // The signed headers (Content-Type and Content-Length) must be sent unchanged.
      headers: request.headers,
      body,
    });
    return { ok: response.ok, seconds: (deps.now() - started) / 1000 };
  } catch {
    return { ok: false, seconds: (deps.now() - started) / 1000 };
  }
}
