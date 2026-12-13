import type { Id } from '@videdoo/backend/dataModel';
import { useCallStore } from '@videdoo/media';
import { endNeedsConfirm, formatClock, formatCountdown } from '@videdoo/shared';
import { Link } from '@tanstack/react-router';
import {
  Mic,
  MicOff,
  Monitor,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import { Badge } from '@videdoo/ui/components/ui/badge';
import { Button } from '@videdoo/ui/components/ui/button';
import { errorCode } from '~/lib/errors';
import { ConnectionDetails } from './connection-details';
import { DeviceCheck } from './device-check';
import { useCallTimer } from './use-call-timer';
import { useLessonCall, type LocalDevices } from './use-lesson-call';
import { VideoTile } from './video-tile';

const ENDED_STATUSES = new Set([
  'awaiting_confirmation',
  'completed',
  'no_show_student',
  'no_show_teacher',
  'in_issue',
  'resolved',
]);

/**
 * The call page for one lesson: `student` is the room (`/lesson/:id`), `teacher` the studio
 * running in a browser tab (`/studio/:id`). The studio's program feed is the camera or a screen
 * share for now; the compositor, slides and recording come in later milestones.
 */
export function CallRoom({
  lessonId,
  side: role,
}: {
  lessonId: Id<'lessons'>;
  side: 'student' | 'teacher';
}) {
  const { t, i18n } = useTranslation('common');
  const call = useLessonCall(lessonId);
  const { room, clock } = call;
  const [soundOn, setSoundOn] = useState(true);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const timer = useCallTimer(room, clock, soundOn);
  const store = useCallStore();

  const status = room?.status;
  const ended =
    status !== undefined &&
    (ENDED_STATUSES.has(status) ||
      (timer.phase === 'closed' && status !== 'confirmed' && status !== 'live'));
  const closedForJoin = status !== undefined && !ended && timer.phase === 'closed';

  // The room closes on both sides when the lesson leaves `live` (the end plus the grace passed).
  const leave = call.leave;
  useEffect(() => {
    if (call.joined && (ended || timer.phase === 'closed')) leave();
  }, [call.joined, ended, timer.phase, leave]);

  if (!room || !clock || !timer.phase) {
    return <output className="m-auto p-8 text-muted-foreground">{t('auth.loading')}</output>;
  }

  const money = new Intl.DateTimeFormat(i18n.language, { timeStyle: 'short', dateStyle: 'medium' });
  const title = t(role === 'teacher' ? 'call.studioTitle' : 'call.roomTitle', {
    name: room.otherName,
  });
  const opensIn = room.window.opensAt - (timer.now ?? 0);
  const canJoin = !ended && !closedForJoin && opensIn <= 0;

  const onJoin = async (devices: LocalDevices) => {
    setJoining(true);
    setJoinError(null);
    const result = await call.join(devices);
    setJoining(false);
    if (!result.ok) {
      setJoinError(t(`call.errors.${result.code}`, { defaultValue: t('call.errors.UNKNOWN') }));
    }
  };

  const back = role === 'teacher' ? '/teach/lessons' : '/app/lessons';

  if (ended) {
    return (
      <main
        className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 p-6"
        data-testid="call-ended"
      >
        <h1 className="text-2xl font-semibold">{t('call.ended')}</h1>
        <p className="text-muted-foreground">{t('call.endedBody')}</p>
        <Link to={back} className="text-primary underline underline-offset-4">
          {t('call.backToLessons')}
        </Link>
      </main>
    );
  }

  if (closedForJoin && !call.joined) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 p-6">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-muted-foreground" data-testid="room-closed">
          {t('call.roomClosed')}
        </p>
        <Link to={back} className="text-primary underline underline-offset-4">
          {t('call.backToLessons')}
        </Link>
      </main>
    );
  }

  const header = (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        {role === 'teacher' ? (
          <p className="text-sm text-muted-foreground">{t('call.studioNote')}</p>
        ) : null}
        <p className="text-sm text-muted-foreground">{money.format(room.startsAt)}</p>
      </div>
      {call.joined ? (
        <div className="flex flex-wrap items-center gap-2">
          {store.recording ? <Badge variant="destructive">{t('call.recording')}</Badge> : null}
          <Badge
            variant={store.quality === 'good' ? 'secondary' : 'outline'}
            data-testid="quality-badge"
            data-level={store.quality}
          >
            {t('call.quality.label', { level: t(`call.quality.${store.quality}`) })}
          </Badge>
          {timer.left ? (
            <Badge variant="outline" data-testid="lesson-timer">
              {timer.left.overtime
                ? t('call.timer.over', { clock: formatClock(timer.left.ms) })
                : t('call.timer.left', { clock: formatClock(timer.left.ms) })}
            </Badge>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-pressed={soundOn}
            aria-label={t(soundOn ? 'call.timer.soundOn' : 'call.timer.soundOff')}
            onClick={() => setSoundOn((value) => !value)}
          >
            {soundOn ? <Volume2 /> : <VolumeX />}
          </Button>
        </div>
      ) : null}
    </header>
  );

  if (!call.joined) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-6 p-4 md:p-6">
        {header}
        {opensIn > 0 ? (
          <div className="rounded-lg border p-4" data-testid="countdown">
            <p className="text-lg font-medium">
              {t('call.startsIn', { time: formatCountdown(room.startsAt - (timer.now ?? 0)) })}
            </p>
            <p className="text-sm text-muted-foreground">
              {t('call.roomOpens', {
                minutes: Math.round((room.startsAt - room.window.opensAt) / 60_000),
              })}
            </p>
          </div>
        ) : null}
        <DeviceCheck
          canJoin={canJoin}
          joining={joining}
          joinNote={
            opensIn > 0
              ? t('call.joinFrom', { time: money.format(room.window.opensAt) })
              : undefined
          }
          onJoin={(devices) => void onJoin(devices)}
        />
        {joinError ? (
          <p role="alert" className="text-sm text-destructive">
            {joinError}
          </p>
        ) : null}
      </main>
    );
  }

  const waiting = store.link === 'connecting';
  const audioOnly = store.audioOnly || store.remoteAudioOnly;
  const endDirect = async (confirmed: boolean) => {
    try {
      await call.endLesson({ lessonId, confirmed });
    } catch (error) {
      if (errorCode(error) === 'CONFIRM_REQUIRED') setConfirmEnd(true);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-4 p-4 md:p-6">
      {header}

      {timer.notice !== null ? (
        <output
          className="block rounded-lg bg-muted px-3 py-2 text-sm font-medium"
          data-testid="timer-notice"
        >
          {t(`call.timer.notice${timer.notice}`)}
        </output>
      ) : null}
      {store.link === 'reconnecting' ? (
        <output className="block rounded-lg bg-muted px-3 py-2 text-sm" data-testid="reconnecting">
          {t('call.reconnecting')}
        </output>
      ) : null}
      {store.link === 'failed' ? (
        <p
          role="alert"
          className="rounded-lg bg-muted px-3 py-2 text-sm"
          data-testid="connection-failed"
        >
          {t('call.connectionLost')}
        </p>
      ) : null}
      {store.suggestAudioOnly && !store.audioOnly ? (
        <output className="block rounded-lg bg-muted px-3 py-2 text-sm">
          {t('call.quality.suggest')} {t('call.quality.tip')}
        </output>
      ) : null}
      {audioOnly ? (
        <output
          className="block rounded-lg bg-muted px-3 py-2 text-sm"
          data-testid="audio-only-note"
        >
          {t('call.audioOnlyActive')}
        </output>
      ) : null}

      <div className="relative">
        <VideoTile
          stream={call.remoteStream}
          label={t('call.remoteVideo', { name: room.otherName })}
          testId="remote-video"
          className="aspect-video w-full"
        >
          {waiting ? (
            <p
              className="absolute inset-0 grid place-items-center text-sm text-muted-foreground"
              data-testid="waiting"
            >
              {t('call.waitingForOther', { name: room.otherName })}
            </p>
          ) : null}
          {role === 'student' ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3 bottom-3 rounded bg-background/50 px-2 py-0.5 text-xs text-foreground select-none"
            >
              {room.selfName}
            </span>
          ) : null}
        </VideoTile>
        <VideoTile
          stream={call.localStream}
          label={role === 'teacher' ? t('call.studioFeed') : t('call.selfView')}
          muted
          mirrored={role === 'student' && !call.sharing}
          testId="self-video"
          className="absolute right-3 bottom-3 aspect-video w-32 border shadow-sm md:w-48"
        />
      </div>

      <div
        role="toolbar"
        aria-label={t('call.controls.label')}
        className="flex flex-wrap items-center gap-2"
      >
        <Button
          type="button"
          variant={store.micOn ? 'outline' : 'secondary'}
          aria-pressed={!store.micOn}
          onClick={() => call.setMic(!store.micOn)}
        >
          {store.micOn ? <Mic /> : <MicOff />}
          {t(store.micOn ? 'call.controls.mute' : 'call.controls.unmute')}
        </Button>
        <Button
          type="button"
          variant={store.cameraOn ? 'outline' : 'secondary'}
          aria-pressed={!store.cameraOn}
          onClick={() => call.setCamera(!store.cameraOn)}
        >
          {store.cameraOn ? <Video /> : <VideoOff />}
          {t(store.cameraOn ? 'call.controls.cameraOff' : 'call.controls.cameraOn')}
        </Button>
        <Button
          type="button"
          variant={store.audioOnly ? 'secondary' : 'outline'}
          aria-pressed={store.audioOnly}
          data-testid="audio-only"
          onClick={() => call.setAudioOnly(!store.audioOnly)}
        >
          {store.audioOnly ? t('call.controls.audioOnlyOff') : t('call.controls.audioOnly')}
        </Button>
        <Button
          type="button"
          variant="outline"
          data-testid="rejoin"
          onClick={() => void call.rejoin()}
        >
          <RefreshCw />
          {t('call.controls.rejoin')}
        </Button>
        {role === 'teacher' ? (
          <Button
            type="button"
            variant="outline"
            aria-pressed={call.sharing}
            onClick={() => void (call.sharing ? call.stopShare() : call.shareScreen())}
          >
            <Monitor />
            {t(call.sharing ? 'call.controls.stopShare' : 'call.controls.shareScreen')}
          </Button>
        ) : null}
        {role === 'teacher' ? (
          <Button
            type="button"
            variant="destructive"
            data-testid="end-lesson"
            onClick={() =>
              timer.now !== null && endNeedsConfirm(timer.now, room.endsAt)
                ? setConfirmEnd(true)
                : void endDirect(true)
            }
          >
            <PhoneOff />
            {t('call.end.button')}
          </Button>
        ) : (
          <Button type="button" variant="outline" onClick={() => call.leave()}>
            <PhoneOff />
            {t('call.controls.leave')}
          </Button>
        )}
      </div>

      <ConnectionDetails />

      <AlertDialog open={confirmEnd} onOpenChange={setConfirmEnd}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('call.end.title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('call.end.body')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('call.end.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              data-testid="confirm-end"
              onClick={() => {
                setConfirmEnd(false);
                void endDirect(true);
              }}
            >
              {t('call.end.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
