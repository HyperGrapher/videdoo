import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fragmentedOpus } from '@videdoo/media/test-fixtures';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RecordingFiles } from './recordings';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'videdoo-rec-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** Writes a recording the way the studio does: a few pieces, in order. */
async function record(files: RecordingFiles, lessonId: string, bytes: Uint8Array) {
  const handle = await files.open(lessonId);
  const piece = Math.ceil(bytes.byteLength / 5);
  for (let at = 0; at < bytes.byteLength; at += piece) {
    await files.write(handle, bytes.subarray(at, at + piece), at);
  }
  return handle;
}

describe('RecordingFiles', () => {
  it('writes the parts, then finalizes into a checked fast-start MP4 and removes the parts', async () => {
    const files = new RecordingFiles(root);
    const handle = await record(files, 'lesson1', await fragmentedOpus(8));
    expect(await readdir(join(root, 'lesson1'))).toEqual(['recording.part.mp4']);

    const result = await files.finalize(handle);
    expect(result.path).toBe(join(root, 'lesson1', 'lesson.mp4'));
    expect(result.durationSec).toBeCloseTo(8, 1);
    expect(result.bytes).toBe((await stat(result.path)).size);
    expect(await readdir(join(root, 'lesson1'))).toEqual(['lesson.mp4']);
  });

  it('joins an earlier part and a new one (a restart in the lesson) in order', async () => {
    const files = new RecordingFiles(root);
    await record(files, 'lesson2', await fragmentedOpus(5)); // never finalized: the app crashed
    expect(await files.unfinished()).toEqual(['lesson2']);

    const second = await record(files, 'lesson2', await fragmentedOpus(4));
    expect(await readdir(join(root, 'lesson2'))).toEqual([
      'recording.part.2.mp4',
      'recording.part.mp4',
    ]);
    const result = await files.finalize(second);
    expect(result.durationSec).toBeCloseTo(9, 1);
    expect(await files.unfinished()).toEqual([]);
  });

  it('adds to a file that was finalized before when the studio is opened again', async () => {
    const files = new RecordingFiles(root);
    await files.finalize(await record(files, 'lesson3', await fragmentedOpus(3)));
    const again = await files.finalize(await record(files, 'lesson3', await fragmentedOpus(2)));
    expect(again.durationSec).toBeCloseTo(5, 1);
  });

  it('recovers a part left by a crash, even when its last fragment is cut off', async () => {
    const files = new RecordingFiles(root);
    const whole = await fragmentedOpus(8);
    await record(files, 'lesson4', whole.slice(0, Math.floor(whole.byteLength * 0.8)));
    await files.closeAll();
    const result = await files.recover('lesson4');
    expect(result.durationSec).toBeGreaterThan(3);
    expect(result.durationSec).toBeLessThan(8);
  });

  it('refuses a hole, an unknown handle, a bad lesson id and an empty recording', async () => {
    const files = new RecordingFiles(root);
    const handle = await files.open('lesson5');
    await expect(files.write(handle, new Uint8Array(4), 10)).rejects.toThrow('past the end');
    await expect(
      files.write({ id: 'nope', lessonId: 'lesson5' }, new Uint8Array(1), 0),
    ).rejects.toThrow('not open');
    await expect(files.open('../escape')).rejects.toThrow('bad lesson id');
    await expect(files.finalize(handle)).rejects.toThrow('nothing was recorded');
  });

  it('keeps the parts when the joined file is not valid', async () => {
    const files = new RecordingFiles(root);
    const handle = await files.open('lesson6');
    await files.write(handle, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), 0);
    await expect(files.finalize(handle)).rejects.toThrow();
    expect(await readdir(join(root, 'lesson6'))).toEqual(['recording.part.mp4']);
  });

  it('reports free space, and ignores folders it did not make', async () => {
    const files = new RecordingFiles(root);
    const space = await files.diskSpace();
    expect(space.freeBytes === null || space.freeBytes > 0).toBe(true);
    await writeFile(join(root, 'stray.txt'), 'x');
    expect(await files.unfinished()).toEqual([]);
  });
});
