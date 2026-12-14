import type {
  ChunkStore,
  FileStore,
  FileWrite,
  JobStore,
  RecordingJob,
  StoredChunk,
  Stores,
} from './types';

/** Stores that live in memory: the tests, and a fallback where nothing better exists. */
export function memoryStores(): Stores & { fileBytes: Map<string, Uint8Array> } {
  const chunkRows = new Map<string, StoredChunk[]>();
  const jobRows = new Map<string, RecordingJob>();
  const fileBytes = new Map<string, Uint8Array>();

  const chunks: ChunkStore = {
    async append(lessonId, chunk) {
      const list = chunkRows.get(lessonId) ?? [];
      list.push(chunk);
      chunkRows.set(lessonId, list);
    },
    async load(lessonId) {
      return [...(chunkRows.get(lessonId) ?? [])].sort((a, b) => a.part - b.part || a.seq - b.seq);
    },
    async clear(lessonId) {
      chunkRows.delete(lessonId);
    },
  };
  const jobs: JobStore = {
    async get(lessonId) {
      const job = jobRows.get(lessonId);
      return job ? structuredClone(job) : null;
    },
    async put(job) {
      jobRows.set(job.lessonId, structuredClone(job));
    },
    async list() {
      return [...jobRows.values()].map((job) => structuredClone(job));
    },
    async delete(lessonId) {
      jobRows.delete(lessonId);
    },
  };
  const key = (lessonId: string, name: string) => `${lessonId}/${name}`;
  const files: FileStore = {
    async create(lessonId, name) {
      const id = key(lessonId, name);
      let bytes = new Uint8Array(0);
      return new WritableStream<FileWrite>({
        write(chunk) {
          const end = chunk.position + chunk.data.byteLength;
          if (end > bytes.byteLength) {
            const grown = new Uint8Array(end);
            grown.set(bytes);
            bytes = grown;
          }
          bytes.set(chunk.data, chunk.position);
        },
        close() {
          fileBytes.set(id, bytes);
        },
      });
    },
    async open(lessonId, name) {
      const bytes = fileBytes.get(key(lessonId, name));
      return bytes ? new Blob([bytes as BlobPart]) : null;
    },
    async remove(lessonId, name) {
      fileBytes.delete(key(lessonId, name));
    },
  };
  return { chunks, jobs, files, fileBytes };
}
