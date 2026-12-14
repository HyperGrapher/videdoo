import type { StoredChunk } from './types';

/**
 * The bytes of one part, from its pieces in the order they were written. A piece normally starts
 * where the one before ended; one that starts earlier replaces what follows that point (a muxer
 * going back to fix a header). A hole (a lost piece) ends the part there: what came before still
 * plays.
 */
export function assemblePart(chunks: Pick<StoredChunk, 'position' | 'blob'>[]): Blob {
  let pieces: Blob[] = [];
  let length = 0;
  for (const chunk of chunks) {
    if (chunk.position > length) break;
    if (chunk.position < length) {
      pieces = cut(pieces, chunk.position);
      length = chunk.position;
    }
    pieces.push(chunk.blob);
    length += chunk.blob.size;
  }
  return new Blob(pieces);
}

/** The first `size` bytes of a list of blobs. */
function cut(pieces: Blob[], size: number): Blob[] {
  const out: Blob[] = [];
  let have = 0;
  for (const piece of pieces) {
    if (have >= size) break;
    const take = Math.min(piece.size, size - have);
    out.push(take === piece.size ? piece : piece.slice(0, take));
    have += take;
  }
  return out;
}

/** The parts of a lesson, each as one blob, in part order. Empty parts are left out. */
export function assembleParts(chunks: StoredChunk[]): Blob[] {
  const byPart = new Map<number, StoredChunk[]>();
  for (const chunk of chunks) {
    const list = byPart.get(chunk.part) ?? [];
    list.push(chunk);
    byPart.set(chunk.part, list);
  }
  return [...byPart.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, list]) => assemblePart(list.sort((a, b) => a.seq - b.seq)))
    .filter((blob) => blob.size > 0);
}
