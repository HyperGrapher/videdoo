import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@videdoo/ui/components/ui/alert-dialog';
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
}: {
  lessonId: Id<'lessons'>;
  recording: RecordingView | undefined;
  videoRef: RefObject<HTMLVideoElement | null>;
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
    setConfirming(false);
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
      <h2 id="record-video" className="text-lg font-semibold">
        {t('record.heading')}
      </h2>
      <p className="text-sm text-muted-foreground" data-testid="recording-status">
        {status}
      </p>
      {recording?.state === 'ready' && recording.url ? (
        <RecordingPlayer
          url={recording.url}
          downloadUrl={recording.downloadUrl}
          viewerName={me?.displayName ?? ''}
          durationSec={recording.durationSec}
          videoRef={videoRef}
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
            variant="outline"
            size="sm"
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
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('record.delete.title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('record.delete.body')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('record.delete.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              data-testid="recording-delete-confirm"
              onClick={() => void onDelete()}
            >
              {t('record.delete.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
