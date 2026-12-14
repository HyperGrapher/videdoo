import { joinRecording } from './join';
import { RECORDING_LOCK_PREFIX } from './backend';
import { uploadJob, type UploadApi } from './uploader';
import type { RecordingJob, Stores } from './types';

/** What the person sees of one recording that is not on the server yet. */
export interface UploadView {
  lessonId: string;
  /** finishing: joining a recording the tab did not finish; waiting: a problem, it tries again. */
  state: 'recording' | 'finishing' | 'uploading' | 'waiting' | 'failed';
  bytesTotal: number;
  bytesUploaded: number;
  error: string | null;
}

export const viewOf = (job: RecordingJob, recording: boolean): UploadView => ({
  lessonId: job.lessonId,
  state: recording
    ? 'recording'
    : job.stage === 'recording'
      ? 'finishing'
      : job.failed
        ? 'failed'
        : job.error
          ? 'waiting'
          : 'uploading',
  bytesTotal: job.bytesTotal,
  bytesUploaded: job.bytesUploaded,
  error: job.error,
});

export interface RunnerDeps {
  stores: Stores;
  api: UploadApi;
  /** Names of the recording locks that are held right now (this tab or another). */
  heldLocks: () => Promise<string[]>;
  /** Runs `work` only if no tab holds the lesson's recording lock; resolves false when one does. */
  whenNotRecording: (lessonId: string, work: () => Promise<void>) => Promise<boolean>;
  onChange: (views: UploadView[]) => void;
  signal?: AbortSignal;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * One pass over the recordings kept in this browser (plan/07): joins a recording whose tab died,
 * and uploads the ones that are ready, one at a time. Nothing is uploaded while any lesson is
 * being recorded, so the line stays free for the call. A recording that fails is left in the
 * queue with its code; the next pass tries again unless the server refused it (`failed`).
 */
export async function runUploadPass(deps: RunnerDeps): Promise<void> {
  const { stores } = deps;
  const publish = async () => {
    const held = new Set(await deps.heldLocks());
    deps.onChange(
      (await stores.jobs.list())
        .filter((job) => job.stage !== 'done')
        .map((job) => viewOf(job, held.has(RECORDING_LOCK_PREFIX + job.lessonId))),
    );
  };
  await publish();

  for (const job of await stores.jobs.list()) {
    if (deps.signal?.aborted) return;
    if (job.stage !== 'recording') continue;
    await deps.whenNotRecording(job.lessonId, async () => {
      try {
        await joinRecording(job.lessonId, stores);
      } catch (error) {
        await stores.jobs.put({
          ...job,
          error: error instanceof Error ? error.message : 'JOIN_FAILED',
          failed: true,
          updatedAt: Date.now(),
        });
      }
    });
    await publish();
  }

  if ((await deps.heldLocks()).length > 0) return;
  for (const job of await stores.jobs.list()) {
    if (deps.signal?.aborted) return;
    if (job.stage !== 'ready' || job.failed) continue;
    try {
      await uploadJob(job, {
        api: deps.api,
        stores,
        ...(deps.fetch ? { fetch: deps.fetch } : {}),
        ...(deps.sleep ? { sleep: deps.sleep } : {}),
        ...(deps.signal ? { signal: deps.signal } : {}),
        onProgress: () => void publish(),
      });
    } catch {
      // `uploadJob` saved the job with its code; the next pass tries again.
    }
    await publish();
  }
}
