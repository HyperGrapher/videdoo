/**
 * Signed links to a recording (plan/07 "Playback and download"). Convex signs them and the media
 * Worker checks them with the same secret (`MEDIA_TOKEN_SECRET`). Only Web Crypto is used, so the
 * same code runs in Convex, in a Cloudflare Worker and in tests.
 */

/** A link is signed for a recording's R2 key and an expiry time. The key never leaves the server side. */
export interface MediaTokenInput {
  /** The R2 object key, for example `recordings/2026/12/<lessonId>.mp4`. */
  key: string;
  /** When the link stops working (UTC ms). */
  expiresAt: number;
}

/**
 * The few Web Crypto members used here. This package has no DOM or Node types, and Convex, Workers,
 * browsers and Node 22 all provide these globals, so the shapes are declared locally.
 */
interface HmacKey {
  readonly type: string;
}
interface SubtleLike {
  importKey(
    format: 'raw',
    data: Uint8Array,
    algorithm: { name: 'HMAC'; hash: 'SHA-256' },
    extractable: boolean,
    usages: string[],
  ): Promise<HmacKey>;
  sign(algorithm: 'HMAC', key: HmacKey, data: Uint8Array): Promise<ArrayBuffer>;
  verify(
    algorithm: 'HMAC',
    key: HmacKey,
    signature: Uint8Array,
    data: Uint8Array,
  ): Promise<boolean>;
}
const { crypto, TextEncoder: Encoder } = globalThis as unknown as {
  crypto: { subtle: SubtleLike };
  TextEncoder: new () => { encode(text: string): Uint8Array };
};

const encoder = new Encoder();

async function hmacKey(secret: string): Promise<HmacKey> {
  return await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

function toHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]+$/.test(hex) || hex.length % 2 !== 0) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++)
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

const payload = (input: MediaTokenInput): string => `${input.key}\n${input.expiresAt}`;

/** The signature (64 hex characters) for a key and an expiry. */
export async function signMediaToken(secret: string, input: MediaTokenInput): Promise<string> {
  const key = await hmacKey(secret);
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(payload(input))));
}

export type MediaTokenCheck = 'ok' | 'expired' | 'invalid';

/** Checks a signature in constant time (`verify` compares the HMACs without leaking where they differ). */
export async function checkMediaToken(
  secret: string,
  input: MediaTokenInput,
  signature: string,
  now: number,
): Promise<MediaTokenCheck> {
  const bytes = fromHex(signature);
  if (!bytes || bytes.length !== 32 || !Number.isSafeInteger(input.expiresAt)) return 'invalid';
  const key = await hmacKey(secret);
  const valid = await crypto.subtle.verify('HMAC', key, bytes, encoder.encode(payload(input)));
  if (!valid) return 'invalid';
  return now >= input.expiresAt ? 'expired' : 'ok';
}

/**
 * How long a playback link lives and how it is grouped: links made within the same bucket end at
 * the same time, so the Convex query result does not change on every call (plan/07: 2 hours).
 */
export const MEDIA_LINK_TTL_MS = 2 * 60 * 60 * 1000;
export const MEDIA_LINK_BUCKET_MS = 10 * 60 * 1000;

/** The expiry for a link made at `now`: the end of the current bucket plus the lifetime. */
export function mediaLinkExpiry(now: number): number {
  return Math.floor(now / MEDIA_LINK_BUCKET_MS) * MEDIA_LINK_BUCKET_MS + MEDIA_LINK_TTL_MS;
}

/** Builds `<base>/<key>?exp=…&sig=…` (the Worker's address, no trailing slash in `base`). */
export async function mediaUrl(
  base: string,
  secret: string,
  key: string,
  expiresAt: number,
): Promise<string> {
  const signature = await signMediaToken(secret, { key, expiresAt });
  const path = key.split('/').map(encodeURIComponent).join('/');
  return `${base.replace(/\/$/, '')}/${path}?exp=${expiresAt}&sig=${signature}`;
}
