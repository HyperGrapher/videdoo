import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { ConfirmDialog, StatusBadge } from '@videdoo/ui/patterns';
import { Button } from '@videdoo/ui/components/ui/button';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { errorCode } from '../lib/errors';
import { useDateTime } from '../lib/use-date-time';
import { RecordingPlayer } from './recording-player';

export type RecordingView = FunctionReturnType<typeof api.recordings.view>;

/**
 * The recording on the lesson's page (plan/07 "Playback and download"): its status in words, the
 * player and the download link while it is ready, and, for the student, the delete button.
 */
export function RecordingSection({
  lessonId,
  recording,
  videoRef,
  marks,
  bare = false,
}: {
  lessonId: Id<'lessons'>;
  recording: RecordingView | undefined;
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Chat times in the video, in seconds. */
  marks?: number[];
  /** Inside a card that has its own heading: no heading of its own. */
  bare?: boolean;
}) {
  const { t } = useTranslation('common');
  const formatDate = useDateTime();
  const me = useQuery(api.users.me);
  const requestDelete = useMutation(api.recordings.requestDelete);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const status = (() => {
    if (!recording) return t('notes.loading');
    switch (recording.state) {
      case 'uploading':
        return recording.percent === null
          ? t('record.state.uploadingUnknown')
          : t('record.state.uploading', { percent: recording.percent });
      case 'ready':
        return recording.expiresAt === null
          ? t('record.state.readyNoDate')
          : t('record.state.ready', { date: formatDate(recording.expiresAt) });
      default:
        return t(`record.state.${recording.state}`);
    }
  })();

  const onDelete = async () => {
    setError(null);
    try {
      await requestDelete({ lessonId });
    } catch (failure) {
      setError(
        t(`record.errors.${errorCode(failure)}`, { defaultValue: t('record.errors.generic') }),
      );
    }
  };

  return (
    <section
      aria-labelledby="record-video"
      className="flex flex-col gap-2"
      data-testid="recording-section"
    >
      <h2 id="record-video" className={bare ? 'sr-only' : 'text-lg font-semibold'}>
        {t('record.heading')}
      </h2>
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {recording ? <StatusBadge kind="recording" status={recording.state} /> : null}
        <span data-testid="recording-state">{status}</span>
      </p>
      {recording?.state === 'ready' && recording.url ? (
        <RecordingPlayer
          url={recording.url}
          downloadUrl={recording.downloadUrl}
          viewerName={me?.displayName ?? ''}
          durationSec={recording.durationSec}
          videoRef={videoRef}
          marks={marks}
        />
      ) : null}
      {recording?.state === 'ready' && !recording.url ? (
        <p className="text-sm text-muted-foreground" data-testid="recording-no-playback">
          {t('record.noPlayback')}
        </p>
      ) : null}
      {recording?.canDelete ? (
        <div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={() => setConfirming(true)}
            data-testid="recording-delete"
          >
            {t('record.delete.button')}
          </Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('record.delete.title')}
        description={t('record.delete.body')}
        confirmLabel={t('record.delete.confirm')}
        cancelLabel={t('record.delete.cancel')}
        confirmTestId="recording-delete-confirm"
        onConfirm={onDelete}
      />
    </section>
  );
}
