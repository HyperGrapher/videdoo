import { describe, expect, it } from 'vitest';
import type { R2Config } from './r2';
import {
  MAX_PARTS,
  MIN_PART_BYTES,
  PART_BYTES,
  abortMultipartUpload,
  completeMultipartUpload,
  createMultipartUpload,
  headObjectSize,
  partCount,
  partSizeFor,
  presignUploadPart,
  type FetchImpl,
} from './r2Multipart';

const config: R2Config = { accountId: 'acct', accessKeyId: 'k', secretAccessKey: 's', bucket: 'b' };
const KEY = 'recordings/2026/12/l1.mp4';

function recorder(respond: (url: URL, init: RequestInit) => Response) {
  const calls: { url: URL; init: RequestInit }[] = [];
  const impl: FetchImpl = async (url, init) => {
    const parsed = new URL(url);
    calls.push({ url: parsed, init });
    return respond(parsed, init);
  };
  return { calls, impl };
}

describe('part sizes', () => {
  it('uses 16 MiB parts, which R2 accepts (5 MiB or more)', () => {
    expect(PART_BYTES).toBeGreaterThanOrEqual(MIN_PART_BYTES);
    expect(partSizeFor(1)).toBe(PART_BYTES);
    expect(partSizeFor(100 * PART_BYTES)).toBe(PART_BYTES);
  });

  it('counts parts, with at least one part for any file', () => {
    expect(partCount(1)).toBe(1);
    expect(partCount(PART_BYTES)).toBe(1);
    expect(partCount(PART_BYTES + 1)).toBe(2);
    expect(partCount(3 * PART_BYTES - 5)).toBe(3);
  });

  it('grows the part size for a file that would need more than 10,000 parts', () => {
    const huge = (MAX_PARTS + 500) * PART_BYTES;
    const size = partSizeFor(huge);
    expect(size).toBeGreaterThan(PART_BYTES);
    expect(size % (1024 * 1024)).toBe(0);
    expect(partCount(huge, size)).toBeLessThanOrEqual(MAX_PARTS);
  });
});

describe('presignUploadPart', () => {
  it('signs the part number and the upload id into the URL, valid 6 hours', async () => {
    const url = new URL(await presignUploadPart(config, KEY, 'up 1/2', 7, Date.UTC(2026, 11, 13)));
    expect(url.pathname).toBe(`/b/${KEY}`);
    expect(url.searchParams.get('partNumber')).toBe('7');
    expect(url.searchParams.get('uploadId')).toBe('up 1/2');
    expect(url.searchParams.get('X-Amz-Expires')).toBe(String(6 * 60 * 60));
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    // Same part, another number: another signature.
    const other = new URL(
      await presignUploadPart(config, KEY, 'up 1/2', 8, Date.UTC(2026, 11, 13)),
    );
    expect(other.searchParams.get('X-Amz-Signature')).not.toBe(
      url.searchParams.get('X-Amz-Signature'),
    );
  });
});

describe('createMultipartUpload', () => {
  it('posts ?uploads and returns the upload id', async () => {
    const { calls, impl } = recorder(
      () =>
        new Response(
          '<InitiateMultipartUploadResult><UploadId>abc123</UploadId></InitiateMultipartUploadResult>',
        ),
    );
    expect(await createMultipartUpload(config, KEY, impl)).toBe('abc123');
    expect(calls[0]!.init.method).toBe('POST');
    expect(calls[0]!.url.searchParams.has('uploads')).toBe(true);
    expect(new Headers(calls[0]!.init.headers).get('authorization')).toContain('AWS4-HMAC-SHA256');
  });

  it('fails when R2 refuses or answers without an id', async () => {
    await expect(
      createMultipartUpload(config, KEY, recorder(() => new Response('', { status: 403 })).impl),
    ).rejects.toThrow('403');
    await expect(
      createMultipartUpload(config, KEY, recorder(() => new Response('<x/>')).impl),
    ).rejects.toThrow();
  });
});

describe('completeMultipartUpload', () => {
  it('sends the parts in order with their ETags', async () => {
    const { calls, impl } = recorder(() => new Response('<CompleteMultipartUploadResult/>'));
    await completeMultipartUpload(
      config,
      KEY,
      'up1',
      [
        { n: 2, etag: '"b"' },
        { n: 1, etag: '"a"' },
      ],
      impl,
    );
    expect(calls[0]!.url.searchParams.get('uploadId')).toBe('up1');
    const body = String(calls[0]!.init.body);
    expect(body.indexOf('<PartNumber>1</PartNumber>')).toBeLessThan(
      body.indexOf('<PartNumber>2</PartNumber>'),
    );
    expect(body).toContain('<ETag>"a"</ETag>');
  });

  it('treats an <Error> in a 200 answer as a failure', async () => {
    const { impl } = recorder(() => new Response('<Error><Code>InvalidPart</Code></Error>'));
    await expect(
      completeMultipartUpload(config, KEY, 'up1', [{ n: 1, etag: 'x' }], impl),
    ).rejects.toThrow();
  });
});

describe('abortMultipartUpload and headObjectSize', () => {
  it('accepts 404 for an upload that is already gone', async () => {
    const { impl } = recorder(() => new Response('', { status: 404 }));
    await abortMultipartUpload(config, KEY, 'up1', impl);
    const refused = recorder(() => new Response('', { status: 500 })).impl;
    await expect(abortMultipartUpload(config, KEY, 'up1', refused)).rejects.toThrow();
  });

  it('reads the size, or null for a missing object', async () => {
    const found = recorder(() => new Response(null, { headers: { 'content-length': '1234' } }));
    expect(await headObjectSize(config, KEY, found.impl)).toBe(1234);
    expect(found.calls[0]!.init.method).toBe('HEAD');
    expect(
      await headObjectSize(config, KEY, recorder(() => new Response(null, { status: 404 })).impl),
    ).toBeNull();
  });
});
