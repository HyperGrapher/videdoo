import { open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { PartHttpError, type QueueItem } from './uploader';

/** The parts of the uploader that touch the disk and the network, with nothing of Electron. */

/** Bytes `[start, start + length)` of a file. */
export async function readFilePart(
  filePath: string,
  start: number,
  length: number,
): Promise<Uint8Array> {
  const handle = await open(filePath, 'r');
  try {
    const buffer = new Uint8Array(length);
    let filled = 0;
    while (filled < length) {
      const { bytesRead } = await handle.read(buffer, filled, length - filled, start + filled);
      if (bytesRead === 0) throw new Error('file is shorter than expected');
      filled += bytesRead;
    }
    return buffer;
  } finally {
    await handle.close();
  }
}

/** PUTs a part to its presigned URL. R2 answers with the part's ETag in a header. */
export async function putPartWithFetch(
  url: string,
  body: Uint8Array,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<{ etag: string }> {
  const response = await fetchImpl(url, { method: 'PUT', body: body as BodyInit, signal });
  if (!response.ok) throw new PartHttpError(response.status);
  const etag = response.headers.get('etag');
  if (!etag)
    throw new Error('R2 did not return an ETag (check the bucket CORS: ExposeHeaders ETag)');
  return { etag };
}

export async function fileSizeOf(filePath: string): Promise<number | null> {
  try {
    return (await stat(filePath)).size;
  } catch {
    return null;
  }
}

/** The queue on disk: a JSON file written to a temporary name and renamed, so a crash cannot cut it. */
export class JsonQueueStore {
  constructor(private readonly path: string) {}

  async load(): Promise<QueueItem[]> {
    try {
      const raw: unknown = JSON.parse(await readFile(this.path, 'utf8'));
      return Array.isArray(raw) ? (raw as QueueItem[]).filter(isQueueItem) : [];
    } catch {
      return [];
    }
  }

  async save(items: QueueItem[]): Promise<void> {
    const tmp = `${this.path}.tmp`;
    await writeFile(tmp, JSON.stringify(items), 'utf8');
    await rename(tmp, this.path);
  }
}

function isQueueItem(value: unknown): value is QueueItem {
  const item = value as Partial<QueueItem> | null;
  return (
    !!item &&
    typeof item.lessonId === 'string' &&
    typeof item.filePath === 'string' &&
    typeof item.bytesTotal === 'number' &&
    Array.isArray(item.parts)
  );
}

/** Removes the lesson's folder of recordings (the file and anything left beside it). */
export async function removeLessonFolder(filePath: string): Promise<void> {
  await rm(dirname(filePath), { recursive: true, force: true });
}

export const queueFile = (userData: string): string => join(userData, 'uploads.json');
