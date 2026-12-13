import { randomUUID } from 'node:crypto';
import { mkdir, open, readdir, rename, rm, stat, statfs, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { FilePathSource, FilePathTarget } from 'mediabunny';
import {
  joinToFastStart,
  layoutOf,
  readTopLevelBoxes,
  summarizeRecording,
} from '@videdoo/media/remux';
import type { DiskSpace, RecordingHandle, RecordingResult } from '@videdoo/shared/desktop-bridge';

/** Lesson ids are Convex ids; anything else could point out of the folder. */
const LESSON_ID = /^[A-Za-z0-9_-]{1,64}$/;
const PART = /^recording\.part(?:\.(\d+))?\.mp4$/;
const FINAL = 'lesson.mp4';

const partName = (index: number): string =>
  index === 1 ? 'recording.part.mp4' : `recording.part.${index}.mp4`;

interface Writing {
  lessonId: string;
  dir: string;
  file: FileHandle;
  /** Bytes in the part so far: writes are in order and may not leave a hole. */
  size: number;
}

/**
 * The recordings on this computer (plan/07): `recordings/<lessonId>/recording.part.mp4` is written
 * piece by piece while the lesson runs, so a crash loses only the last fragment. `finalize` joins
 * the parts into `lesson.mp4`, an ordinary MP4 with its metadata at the start, and checks it
 * before removing the parts.
 */
export class RecordingFiles {
  private readonly writing = new Map<string, Writing>();

  /** `root` is the folder that holds one folder per lesson. */
  constructor(private readonly root: string) {}

  private dirOf(lessonId: string): string {
    if (!LESSON_ID.test(lessonId)) throw new Error('bad lesson id');
    return join(this.root, lessonId);
  }

  private async partsIn(dir: string): Promise<{ name: string; index: number }[]> {
    const names = await readdir(dir).catch(() => [] as string[]);
    return names
      .map((name) => ({ name, match: PART.exec(name) }))
      .filter((entry) => entry.match !== null)
      .map((entry) => ({ name: entry.name, index: Number(entry.match![1] ?? 1) }))
      .sort((a, b) => a.index - b.index);
  }

  /** Starts a new part. Earlier parts (a crash, a restart) stay and are joined at `finalize`. */
  async open(lessonId: string): Promise<RecordingHandle> {
    const dir = this.dirOf(lessonId);
    await mkdir(dir, { recursive: true });
    const parts = await this.partsIn(dir);
    const index = (parts.at(-1)?.index ?? 0) + 1;
    const file = await open(join(dir, partName(index)), 'wx');
    const id = randomUUID();
    this.writing.set(id, { lessonId, dir, file, size: 0 });
    return { id, lessonId };
  }

  async write(handle: RecordingHandle, bytes: Uint8Array, position: number): Promise<void> {
    const target = this.writing.get(handle.id);
    if (!target || target.lessonId !== handle.lessonId) throw new Error('recording is not open');
    if (position > target.size) throw new Error('write past the end of the recording');
    await target.file.write(bytes, 0, bytes.byteLength, position);
    target.size = Math.max(target.size, position + bytes.byteLength);
  }

  /** Closes the part, joins all parts into `lesson.mp4`, checks it, removes the parts. */
  async finalize(handle: RecordingHandle): Promise<RecordingResult> {
    const target = this.writing.get(handle.id);
    if (!target || target.lessonId !== handle.lessonId) throw new Error('recording is not open');
    this.writing.delete(handle.id);
    await target.file.close();
    return this.join(target.dir);
  }

  /** Lessons with parts left from a run that did not finish (a crash): for the upload queue. */
  async unfinished(): Promise<string[]> {
    const lessons = await readdir(this.root).catch(() => [] as string[]);
    const found: string[] = [];
    for (const lessonId of lessons) {
      if (!LESSON_ID.test(lessonId)) continue;
      if ((await this.partsIn(join(this.root, lessonId))).length > 0) found.push(lessonId);
    }
    return found;
  }

  /** Lessons whose finished `lesson.mp4` is on disk, for the upload queue after a restart. */
  async finalized(): Promise<{ lessonId: string; path: string; bytes: number }[]> {
    const lessons = await readdir(this.root).catch(() => [] as string[]);
    const found: { lessonId: string; path: string; bytes: number }[] = [];
    for (const lessonId of lessons) {
      if (!LESSON_ID.test(lessonId)) continue;
      const path = join(this.root, lessonId, FINAL);
      const info = await stat(path).catch(() => null);
      if (info && info.size > 0) found.push({ lessonId, path, bytes: info.size });
    }
    return found;
  }

  /** Joins what is on disk for a lesson that is not being written (crash recovery). */
  async recover(lessonId: string): Promise<RecordingResult> {
    return this.join(this.dirOf(lessonId));
  }

  private async join(dir: string): Promise<RecordingResult> {
    const parts = await this.partsIn(dir);
    const finalPath = join(dir, FINAL);
    const sources: FilePathSource[] = [];
    // A file from an earlier finalize comes first, so a studio reopened after the lesson's end
    // adds to it instead of replacing it.
    if (
      await stat(finalPath).then(
        (s) => s.size > 0,
        () => false,
      )
    ) {
      sources.push(new FilePathSource(finalPath));
    }
    for (const part of parts) {
      if ((await stat(join(dir, part.name))).size > 0) {
        sources.push(new FilePathSource(join(dir, part.name)));
      }
    }
    if (sources.length === 0) throw new Error('nothing was recorded');

    const tmp = join(dir, `${FINAL}.tmp`);
    try {
      const joined = await joinToFastStart(sources, new FilePathTarget(tmp));
      // Check what was written, not what we think we wrote.
      const size = (await stat(tmp)).size;
      const handle = await open(tmp, 'r');
      let layout;
      try {
        const boxes = await readTopLevelBoxes(async (position, length) => {
          const buffer = new Uint8Array(length);
          const { bytesRead } = await handle.read(buffer, 0, length, position);
          return buffer.subarray(0, bytesRead);
        }, size);
        layout = layoutOf(boxes);
      } finally {
        await handle.close();
      }
      const summary = await summarizeRecording(new FilePathSource(tmp));
      if (!layout.fastStart || layout.fragmented || summary.durationSec <= 0) {
        throw new Error('the joined recording failed its check');
      }
      await rename(tmp, finalPath);
      for (const part of parts) await rm(join(dir, part.name), { force: true });
      return {
        path: finalPath,
        bytes: size,
        durationSec: summary.durationSec || joined.durationSec,
      };
    } catch (error) {
      await rm(tmp, { force: true });
      throw error;
    }
  }

  async diskSpace(): Promise<DiskSpace> {
    try {
      await mkdir(this.root, { recursive: true });
      const info = await statfs(this.root);
      return { freeBytes: Math.max(0, Math.floor(Number(info.bavail) * Number(info.bsize))) };
    } catch {
      return { freeBytes: null };
    }
  }

  /** Closes every part that is open (the app is quitting). What is on disk stays readable. */
  async closeAll(): Promise<void> {
    const open = [...this.writing.values()];
    this.writing.clear();
    await Promise.allSettled(open.map((entry) => entry.file.close()));
  }
}
