import type {
  ChunkStore,
  FileStore,
  FileWrite,
  JobStore,
  RecordingJob,
  StoredChunk,
  Stores,
} from './types';

const DB_NAME = 'videdoo-recordings';
const CHUNKS = 'chunks';
const JOBS = 'jobs';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore(CHUNKS, { keyPath: ['lessonId', 'part', 'seq'] });
      db.createObjectStore(JOBS, { keyPath: 'lessonId' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexedDB'));
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;
const db = () => (dbPromise ??= openDb());

/** Runs one transaction and resolves when it has committed to disk. */
async function transact<T>(
  store: string,
  mode: IDBTransactionMode,
  run: (objects: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(store, mode);
    const request = run(tx.objectStore(store));
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    tx.onerror = () => reject(tx.error ?? new Error('indexedDB'));
    tx.onabort = () => reject(tx.error ?? new Error('indexedDB aborted'));
  });
}

type ChunkRow = { lessonId: string } & StoredChunk;

const chunks: ChunkStore = {
  async append(lessonId, chunk) {
    const row: ChunkRow = { lessonId, ...chunk };
    await transact(CHUNKS, 'readwrite', (store) => {
      store.put(row);
    });
  },
  async load(lessonId) {
    const rows = await transact<ChunkRow[]>(CHUNKS, 'readonly', (store) =>
      store.getAll(IDBKeyRange.bound([lessonId, 0, 0], [lessonId, Infinity, Infinity])),
    );
    return (rows ?? []).map(({ part, seq, position, blob }) => ({ part, seq, position, blob }));
  },
  async clear(lessonId) {
    await transact(CHUNKS, 'readwrite', (store) => {
      store.delete(IDBKeyRange.bound([lessonId, 0, 0], [lessonId, Infinity, Infinity]));
    });
  },
};

const jobs: JobStore = {
  async get(lessonId) {
    return (
      (await transact<RecordingJob | undefined>(JOBS, 'readonly', (s) => s.get(lessonId))) ?? null
    );
  },
  async put(job) {
    await transact(JOBS, 'readwrite', (store) => {
      store.put(job);
    });
  },
  async list() {
    return (await transact<RecordingJob[]>(JOBS, 'readonly', (store) => store.getAll())) ?? [];
  },
  async delete(lessonId) {
    await transact(JOBS, 'readwrite', (store) => {
      store.delete(lessonId);
    });
  },
};

async function directoryFor(lessonId: string): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  const recordings = await root.getDirectoryHandle('recordings', { create: true });
  return recordings.getDirectoryHandle(lessonId, { create: true });
}

const files: FileStore = {
  async create(lessonId, name) {
    const directory = await directoryFor(lessonId);
    const handle = await directory.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    return writable as unknown as WritableStream<FileWrite>;
  },
  async open(lessonId, name) {
    try {
      const directory = await directoryFor(lessonId);
      return await (await directory.getFileHandle(name)).getFile();
    } catch {
      return null;
    }
  },
  async remove(lessonId, name) {
    try {
      await (await directoryFor(lessonId)).removeEntry(name);
    } catch {
      // Already gone.
    }
  },
};

/** IndexedDB for the pieces and the queue, OPFS for the joined file. */
export const browserStores: Stores = { chunks, jobs, files };

/** Whether this browser has everything the browser studio records with (the lesson must be recorded). */
export function browserRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof VideoEncoder !== 'undefined' &&
    typeof AudioEncoder !== 'undefined' &&
    typeof indexedDB !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof navigator.storage?.getDirectory === 'function' &&
    typeof FileSystemFileHandle !== 'undefined' &&
    'createWritable' in FileSystemFileHandle.prototype
  );
}
