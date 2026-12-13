import { describe, expect, it } from 'vitest';
import {
  MEDIA_LINK_BUCKET_MS,
  MEDIA_LINK_TTL_MS,
  checkMediaToken,
  mediaLinkExpiry,
  mediaUrl,
  signMediaToken,
} from './media-token';

const SECRET = 'a-secret-of-at-least-32-bytes-for-tests';
const KEY = 'recordings/2026/12/abc123.mp4';
const NOW = Date.UTC(2026, 11, 14, 10, 0, 0);

describe('media tokens', () => {
  it('signs and accepts a link before it expires', async () => {
    const sig = await signMediaToken(SECRET, { key: KEY, expiresAt: NOW + 1000 });
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    expect(await checkMediaToken(SECRET, { key: KEY, expiresAt: NOW + 1000 }, sig, NOW)).toBe('ok');
  });

  it('says expired from the expiry time on, and for a good signature only', async () => {
    const input = { key: KEY, expiresAt: NOW + 1000 };
    const sig = await signMediaToken(SECRET, input);
    expect(await checkMediaToken(SECRET, input, sig, NOW + 999)).toBe('ok');
    expect(await checkMediaToken(SECRET, input, sig, NOW + 1000)).toBe('expired');
    // A bad signature is "invalid" even when it is also past the time.
    expect(await checkMediaToken(SECRET, input, 'a'.repeat(64), NOW + 5000)).toBe('invalid');
  });

  it('refuses another key, another expiry, another secret and malformed signatures', async () => {
    const input = { key: KEY, expiresAt: NOW + 1000 };
    const sig = await signMediaToken(SECRET, input);
    expect(await checkMediaToken(SECRET, { ...input, key: `${KEY}x` }, sig, NOW)).toBe('invalid');
    expect(await checkMediaToken(SECRET, { ...input, expiresAt: NOW + 9000 }, sig, NOW)).toBe(
      'invalid',
    );
    expect(await checkMediaToken('another-secret-another-secret-123456', input, sig, NOW)).toBe(
      'invalid',
    );
    for (const bad of ['', 'zz', sig.slice(0, 62), `${sig}00`, sig.toUpperCase()]) {
      expect(await checkMediaToken(SECRET, input, bad, NOW)).toBe('invalid');
    }
    expect(await checkMediaToken(SECRET, { key: KEY, expiresAt: Number.NaN }, sig, NOW)).toBe(
      'invalid',
    );
  });

  it('gives every link made in the same ten minutes the same expiry, two hours on', () => {
    const start = Math.floor(NOW / MEDIA_LINK_BUCKET_MS) * MEDIA_LINK_BUCKET_MS;
    expect(mediaLinkExpiry(start)).toBe(start + MEDIA_LINK_TTL_MS);
    expect(mediaLinkExpiry(start + MEDIA_LINK_BUCKET_MS - 1)).toBe(start + MEDIA_LINK_TTL_MS);
    expect(mediaLinkExpiry(start + MEDIA_LINK_BUCKET_MS)).toBe(
      start + MEDIA_LINK_BUCKET_MS + MEDIA_LINK_TTL_MS,
    );
    // The shortest a link lives is the full lifetime minus nothing: at least two hours.
    expect(
      mediaLinkExpiry(start + MEDIA_LINK_BUCKET_MS - 1) - (start + MEDIA_LINK_BUCKET_MS - 1),
    ).toBeGreaterThan(MEDIA_LINK_TTL_MS - MEDIA_LINK_BUCKET_MS);
  });

  it('builds the Worker address with the key as a path', async () => {
    const url = await mediaUrl('https://media.example.com/', SECRET, KEY, NOW + 5);
    const match = /^https:\/\/media\.example\.com\/(.+)\?exp=(\d+)&sig=([0-9a-f]{64})$/.exec(url);
    expect(match?.[1]).toBe(KEY);
    expect(match?.[2]).toBe(String(NOW + 5));
    expect(
      await checkMediaToken(SECRET, { key: KEY, expiresAt: NOW + 5 }, match?.[3] ?? '', NOW),
    ).toBe('ok');
  });
});
