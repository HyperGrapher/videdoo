import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SecureStore, type SafeStorageLike } from './secure-store';

// A stand-in cipher: reversible and visibly not plain text.
const fakeSafe = (available = true): SafeStorageLike => ({
  isEncryptionAvailable: () => available,
  encryptString: (plain) => Buffer.from(`enc:${Buffer.from(plain).toString('base64')}`),
  decryptString: (data) => {
    const text = data.toString();
    if (!text.startsWith('enc:')) throw new Error('cannot decrypt');
    return Buffer.from(text.slice(4), 'base64').toString();
  },
});

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'videdoo-store-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('SecureStore', () => {
  it('saves encrypted, loads, and clears', async () => {
    const store = new SecureStore(join(dir, 'nested', 'session.bin'), fakeSafe());
    expect(await store.load()).toBeNull();
    expect(await store.save('refresh-token')).toBe(true);
    expect((await readFile(join(dir, 'nested', 'session.bin'))).toString()).not.toContain(
      'refresh-token',
    );
    expect(await store.load()).toBe('refresh-token');
    await store.clear();
    expect(await store.load()).toBeNull();
    await store.clear(); // twice is fine
  });

  it('writes nothing where the system has no encryption', async () => {
    const store = new SecureStore(join(dir, 'session.bin'), fakeSafe(false));
    expect(await store.save('refresh-token')).toBe(false);
    expect(await store.load()).toBeNull();
    await expect(readFile(join(dir, 'session.bin'))).rejects.toThrow();
  });

  it('treats a file it cannot decrypt as signed out', async () => {
    await writeFile(join(dir, 'session.bin'), 'garbage');
    expect(await new SecureStore(join(dir, 'session.bin'), fakeSafe()).load()).toBeNull();
  });
});
