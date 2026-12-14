import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useAction, useMutation } from 'convex/react';
import { CloudUploadIcon } from 'lucide-react';
import type { TFunction } from 'i18next';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { RECORDING_LOCK_PREFIX } from '~/lib/browser-recording/backend';
import { browserRecordingSupported, browserStores } from '~/lib/browser-recording/browser-stores';
import { runUploadPass, type UploadView } from '~/lib/browser-recording/runner';
import type { UploadApi } from '~/lib/browser-recording/uploader';
import {
  RECORDINGS_CHANGED,
  setUploadViews,
  useUploadViews,
} from '~/lib/browser-recording/upload-store';

/** How often a recording that is waiting (no network, a server hiccup) is tried again. */
const RETRY_MS = 30_000;
const RUNNER_LOCK = 'videdoo-upload-runner';

async function heldRecordingLocks(): Promise<string[]> {
  if (!navigator.locks) return [];
  const state = await navigator.locks.query();
  return (state.held ?? [])
    .map((lock) => lock.name ?? '')
    .filter((name) => name.startsWith(RECORDING_LOCK_PREFIX));
}

async function whenNotRecording(lessonId: string, work: () => Promise<void>): Promise<boolean> {
  if (!navigator.locks) return false;
  return navigator.locks.request(
    RECORDING_LOCK_PREFIX + lessonId,
    { ifAvailable: true },
    async (lock) => {
      if (!lock) return false;
      await work();
      return true;
    },
  );
}

/**
 * Looks after the recordings a browser tab made (plan/07 "Recording in a browser"): joins one
 * whose tab died, uploads the ready ones in parts (never during a recording) and tells the
 * status line what is going on. One runner works at a time across all tabs (a Web Lock).
 */
export function useBrowserUploadRunner(enabled: boolean) {
  const start = useAction(api.recordings.startUpload);
  const sign = useAction(api.recordings.signParts);
  const complete = useAction(api.recordings.completeUpload);
  const abort = useAction(api.recordings.abortUpload);
  const progress = useMutation(api.recordings.progress);

  const uploadApi = useMemo<UploadApi>(
    () => ({
      start: async (lessonId, bytesTotal) => {
        const answer = await start({ lessonId: lessonId as Id<'lessons'>, bytesTotal });
        if (
          answer.state === 'upload' &&
          answer.uploadId &&
          answer.partSizeBytes &&
          answer.partCount
        ) {
          return {
            state: 'upload' as const,
            uploadId: answer.uploadId,
            partSizeBytes: answer.partSizeBytes,
            partCount: answer.partCount,
          };
        }
        return { state: 'ready' as const };
      },
      sign: (lessonId, partNumbers) => sign({ lessonId: lessonId as Id<'lessons'>, partNumbers }),
      progress: async (lessonId, bytesUploaded) => {
        await progress({ lessonId: lessonId as Id<'lessons'>, bytesUploaded });
      },
      complete: (lessonId, parts, durationSec) =>
        complete({ lessonId: lessonId as Id<'lessons'>, parts, durationSec }),
      abort: async (lessonId) => {
        await abort({ lessonId: lessonId as Id<'lessons'> });
      },
    }),
    [start, sign, complete, abort, progress],
  );

  useEffect(() => {
    if (!enabled || !browserRecordingSupported()) return;
    const controller = new AbortController();
    let running = false;
    const pass = async () => {
      if (running || controller.signal.aborted) return;
      running = true;
      try {
        const work = () =>
          runUploadPass({
            stores: browserStores,
            api: uploadApi,
            heldLocks: heldRecordingLocks,
            whenNotRecording,
            onChange: setUploadViews,
            signal: controller.signal,
          });
        // Another tab may be the one uploading: then this tab only reads the queue.
        if (navigator.locks) {
          await navigator.locks.request(RUNNER_LOCK, { ifAvailable: true }, async (lock) => {
            if (lock) await work();
          });
        } else {
          await work();
        }
      } catch (error) {
        console.error('Recording upload pass failed:', error);
      } finally {
        running = false;
      }
    };
    void pass();
    const timer = setInterval(() => void pass(), RETRY_MS);
    const onChanged = () => void pass();
    window.addEventListener(RECORDINGS_CHANGED, onChanged);
    window.addEventListener('online', onChanged);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener(RECORDINGS_CHANGED, onChanged);
      window.removeEventListener('online', onChanged);
    };
  }, [enabled, uploadApi]);
}

function lineFor(view: UploadView, t: TFunction<'common'>): string {
  const percent =
    view.bytesTotal > 0 ? Math.floor((view.bytesUploaded / view.bytesTotal) * 100) : 0;
  switch (view.state) {
    case 'finishing':
      return t('browserUpload.finishing');
    case 'uploading':
      return t('browserUpload.uploading', { percent });
    case 'waiting':
      return t('browserUpload.waiting', { percent });
    case 'failed':
      return t('browserUpload.failed', { code: view.error ?? 'UNKNOWN' });
    default:
      return t('browserUpload.recording');
  }
}

/**
 * Runs the upload and shows where it stands, bottom left, while a recording is on this computer.
 * Mounted in the teaching shell and the browser studio (not both at once). Closing the tab while
 * a recording is not on the server asks first; what is already stored is kept either way.
 */
export function BrowserUploads() {
  const { t } = useTranslation('common');
  useBrowserUploadRunner(true);
  const views = useUploadViews();
  const pending = views.length > 0;
  useEffect(() => {
    if (!pending) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [pending]);
  // A lesson being recorded here has its own status in the studio.
  const shown = views.filter((view) => view.state !== 'recording');
  if (shown.length === 0) return null;
  return (
    <output
      data-testid="browser-upload"
      className="fixed bottom-4 left-4 z-40 flex max-w-sm items-start gap-2 rounded-xl border bg-card p-3 text-sm text-card-foreground shadow-lg"
    >
      <CloudUploadIcon
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <div className="flex flex-col gap-1">
        {shown.map((view) => (
          <p key={view.lessonId} data-state={view.state}>
            {lineFor(view, t)}
          </p>
        ))}
        {shown.some((view) => view.state === 'uploading' || view.state === 'waiting') ? (
          <p className="text-muted-foreground">{t('browserUpload.keepOpen')}</p>
        ) : null}
      </div>
    </output>
  );
}
