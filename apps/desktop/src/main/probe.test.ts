import { describe, expect, it, vi } from 'vitest';
import { isProbeUrlAllowed, runUploadProbe } from './probe';

const URL_OK = 'https://acct.r2.cloudflarestorage.com/bucket/techcheck/u/x.bin?X-Amz-Signature=abc';

describe('isProbeUrlAllowed', () => {
  it('allows only https links to the R2 endpoint', () => {
    expect(isProbeUrlAllowed(URL_OK)).toBe(true);
    expect(isProbeUrlAllowed('http://acct.r2.cloudflarestorage.com/x')).toBe(false);
    expect(isProbeUrlAllowed('https://evil.example/x')).toBe(false);
    expect(isProbeUrlAllowed('https://r2.cloudflarestorage.com.evil.example/x')).toBe(false);
    expect(isProbeUrlAllowed('file:///C:/x')).toBe(false);
    expect(isProbeUrlAllowed('nonsense')).toBe(false);
  });
});

describe('runUploadProbe', () => {
  const request = {
    url: URL_OK,
    headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': '1000' },
    bytes: 1000,
  };

  it('sends the bytes and the signed headers, and reports the time', async () => {
    let clock = 10_000;
    const fetch = vi.fn(async () => {
      clock += 2_500;
      return { ok: true };
    });
    const result = await runUploadProbe(request, { fetch, now: () => clock });
    expect(result).toEqual({ ok: true, seconds: 2.5 });
    const [url, init] = fetch.mock.calls[0] as unknown as [
      string,
      { method: string; headers: Record<string, string>; body: Uint8Array },
    ];
    expect(url).toBe(URL_OK);
    expect(init.method).toBe('PUT');
    expect(init.headers).toEqual(request.headers);
    expect(init.body.byteLength).toBe(1000);
    // Random, not zeros.
    expect(init.body.some((byte) => byte !== 0)).toBe(true);
  });

  it('reports a refused upload and a network error as not ok', async () => {
    const refused = await runUploadProbe(request, {
      fetch: async () => ({ ok: false }),
      now: () => 0,
    });
    expect(refused.ok).toBe(false);
    const failed = await runUploadProbe(request, {
      fetch: async () => {
        throw new Error('offline');
      },
      now: () => 0,
    });
    expect(failed.ok).toBe(false);
  });

  it('never calls out to another host', async () => {
    const fetch = vi.fn();
    const result = await runUploadProbe(
      { ...request, url: 'https://evil.example/x' },
      {
        fetch,
        now: () => 0,
      },
    );
    expect(result).toEqual({ ok: false, seconds: 0 });
    expect(fetch).not.toHaveBeenCalled();
  });
});
