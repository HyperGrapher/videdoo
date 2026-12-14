import { BlobSource, StreamTarget } from 'mediabunny';
import { joinToFastStart } from '@videdoo/media/remux';
import { assembleParts } from './assemble';
import { newJob, type RecordingJob, type Stores } from './types';

/**
 * Joins everything recorded for a lesson into one fast-start MP4 (plan/07 "Stop"): an earlier
 * joined file (the teacher left and came back) first, then the new parts in order. The packets
 * are copied, not decoded. The pieces are removed only after the file is written and checked, so
 * a failure leaves them for the next try.
 */
export async function joinRecording(
  lessonId: string,
  stores: Stores,
  now: () => number = Date.now,
): Promise<RecordingJob> {
  const job = (await stores.jobs.get(lessonId)) ?? newJob(lessonId, now());
  const sources: Blob[] = [];
  if (job.fileName) {
    const earlier = await stores.files.open(lessonId, job.fileName);
    if (earlier && earlier.size > 0) sources.push(earlier);
  }
  sources.push(...assembleParts(await stores.chunks.load(lessonId)));
  if (sources.length === 0) throw new Error('NOTHING_RECORDED');

  const name = `lesson-${now()}.mp4`;
  const sink = await stores.files.create(lessonId, name);
  let result;
  try {
    result = await joinToFastStart(
      sources.map((blob) => new BlobSource(blob)),
      new StreamTarget(sink),
    );
  } catch (error) {
    await stores.files.remove(lessonId, name);
    throw error;
  }
  const file = await stores.files.open(lessonId, name);
  if (!file || file.size === 0 || result.durationSec <= 0) {
    await stores.files.remove(lessonId, name);
    throw new Error('EMPTY_RECORDING');
  }

  const joined: RecordingJob = {
    ...job,
    stage: 'ready',
    fileName: name,
    bytesTotal: file.size,
    durationSec: result.durationSec,
    // A new file is a new upload: the server aborts the old one when the size differs.
    upload: null,
    bytesUploaded: 0,
    error: null,
    failed: false,
    updatedAt: now(),
  };
  await stores.jobs.put(joined);
  await stores.chunks.clear(lessonId);
  if (job.fileName) await stores.files.remove(lessonId, job.fileName);
  return joined;
}
