import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/** The part of Electron's `safeStorage` the store uses. */
export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plain: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

/**
 * Keeps one secret (the refresh token) in a file under the user's data folder, encrypted by the
 * operating system (DPAPI on Windows) through `safeStorage`. Where the system offers no
 * encryption (a Linux box without a keyring) nothing is written: the secret lives in memory and
 * the person signs in again next start. A plain-text file would defeat the point.
 */
export class SecureStore {
  constructor(
    private readonly file: string,
    private readonly safe: SafeStorageLike,
  ) {}

  get persistent(): boolean {
    return this.safe.isEncryptionAvailable();
  }

  async save(secret: string): Promise<boolean> {
    if (!this.persistent) return false;
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(this.file, this.safe.encryptString(secret));
    return true;
  }

  async load(): Promise<string | null> {
    if (!this.persistent) return null;
    try {
      return this.safe.decryptString(await readFile(this.file));
    } catch {
      // A missing file, or one that cannot be decrypted (another user or computer): signed out.
      return null;
    }
  }

  async clear(): Promise<void> {
    await rm(this.file, { force: true });
  }
}
