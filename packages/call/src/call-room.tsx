import type { Id } from '@videdoo/backend/dataModel';
import { useCallStore } from '@videdoo/media';
import { endNeedsConfirm, formatCountdown } from '@videdoo/shared';
import { Mic, MicOff, PhoneOff, Video, VideoOff } from 'lucide-react';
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
import { Button } from '@videdoo/ui/components/ui/button';
import { useBackLink } from './host';
import { errorCode } from './lib/errors';
import { LessonRecord } from './notes/lesson-record';
import { ConnectionDetails } from './connection-details';
import { DeviceCheck } from './device-check';
import { useCallTimer } from './use-call-timer';
import type { LocalDevices, OutgoingTracks, useLessonCall } from './use-lesson-call';
import { RecordingStatus } from './studio/recording-status';
import { Dock, DockButton, RoomBanner, RoomBanners, RoomStrip } from './room-chrome';
import { VideoTile } from './video-tile';

const ENDED_STATUSES = new Set([
  'awaiting_confirmation',
  'completed',
  'no_show_student',
  'no_show_teacher',
  'in_issue',
  'resolved',
]);

type Call = ReturnType<typeof useLessonCall>;

/** The room keeps its dark-first look in both themes: video reads best on dark (spec §10.2). */
function RoomFrame({ children }: { children: React.ReactNode }) {
  return <div className="dark min-h-dvh bg-background text-foreground">{children}</div>;
}

/** Renders the teacher's video; `className` sizes the tile (a full picture or a small corner one). */
export type RemoteTile = (className: string) => React.ReactNode;

export interface RoomViewProps {
  lessonId: Id<'lessons'>;
  side: 'student' | 'teacher';
  call: Call;
  /** The studio builds its program feed here, at the click that joins. */
  prepareJoin?: (devices: LocalDevices) => Promise<OutgoingTracks>;
  onJoinFailed?: () => void;
  /** What fills the stage once joined; the default is the other person's video with a self view. */
  stage?: (remote: RemoteTile) => React.ReactNode;
  /** Beside the stage on wide screens (the studio's slides and chat). */
  sidebar?: React.ReactNode;
  /** Above the device check, before joining (the studio's low disk space warning). */
  joinNotice?: React.ReactNode;
  /** Below the controls (the student's chat). */
  below?: React.ReactNode;
  /** The person cannot join from here (a teacher whose browser cannot record the lesson). */
  joinBlocked?: boolean;
}

/**
 * The call page for one lesson: `student` is the room (`/lesson/:id`), `teacher` the studio
 * running in a browser tab (`/studio/:id`). The two wrappers in `lesson-rooms.tsx` add what each
 * side needs on top of the call itself: the studio's compositor and slides, the room's slide view
 * and student pen, and the chat.
 */
export function RoomView({
  lessonId,
  side: role,
  call,
  prepareJoin,
  onJoinFailed,
  stage,
  sidebar,
  below,
  joinNotice,
  joinBlocked,
}: RoomViewProps) {
  const { t, i18n } = useTranslation('common');
  const { room, clock } = call;
  const backLink = useBackLink();
  const [soundOn, setSoundOn] = useState(true);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  /** The time notice the person dismissed; the next notice shows again. */
  const [dismissedNotice, setDismissedNotice] = useState<number | null>(null);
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
  const canJoin = !ended && !closedForJoin && opensIn <= 0 && !joinBlocked;

  const onJoin = async (devices: LocalDevices) => {
    setJoining(true);
    setJoinError(null);
    const outgoing = prepareJoin ? await prepareJoin(devices) : undefined;
    const result = await call.join(devices, outgoing);
    setJoining(false);
    if (!result.ok) {
      onJoinFailed?.();
      setJoinError(t(`call.errors.${result.code}`, { defaultValue: t('call.errors.UNKNOWN') }));
    }
  };

  const back = role === 'teacher' ? '/teach/lessons' : '/app/lessons';

  if (ended) {
    return (
      <RoomFrame>
        <main
          className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 p-6"
          data-testid="call-ended"
        >
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold">{t('call.ended')}</h1>
            <p className="text-muted-foreground">{t('call.endedBody')}</p>
            {role === 'teacher' ? <RecordingStatus /> : null}
            {backLink({
              to: back,
              className: 'text-primary underline underline-offset-4',
              children: t('call.backToLessons'),
            })}
          </div>
          <LessonRecord lessonId={lessonId} />
        </main>
      </RoomFrame>
    );
  }

  if (closedForJoin && !call.joined) {
    return (
      <RoomFrame>
        <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 p-6">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="text-muted-foreground" data-testid="room-closed">
            {t('call.roomClosed')}
          </p>
          {backLink({
            to: back,
            className: 'text-primary underline underline-offset-4',
            children: t('call.backToLessons'),
          })}
        </main>
      </RoomFrame>
    );
  }

  const subtitle = money.format(room.startsAt);
  const strip = (
    <RoomStrip
      title={title}
      subtitle={subtitle}
      studioNote={role === 'teacher' ? t('call.studioNote') : undefined}
      live={
        call.joined
          ? {
              recording: store.recording,
              quality: store.quality,
              left: timer.left,
              soundOn,
              onSoundToggle: () => setSoundOn((value) => !value),
              audioOnly: store.audioOnly,
              onAudioOnly: () => call.setAudioOnly(!store.audioOnly),
              onRejoin: () => void call.rejoin(),
            }
          : undefined
      }
    />
  );

  if (!call.joined) {
    return (
      <RoomFrame>
        {strip}
        <main className="mx-auto flex max-w-4xl flex-col gap-6 p-4 md:p-6">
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
          {joinNotice}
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
      </RoomFrame>
    );
  }

  const waiting = store.link === 'connecting';
  const remoteTile: RemoteTile = (className) => (
    <VideoTile
      stream={call.remoteStream}
      label={t('call.remoteVideo', { name: room.otherName })}
      testId="remote-video"
      className={className}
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
  );
  const audioOnly = store.audioOnly || store.remoteAudioOnly;
  const endDirect = async (confirmed: boolean) => {
    try {
      await call.endLesson({ lessonId, confirmed });
    } catch (error) {
      if (errorCode(error) === 'CONFIRM_REQUIRED') setConfirmEnd(true);
    }
  };

  const noticeShown = timer.notice !== null && dismissedNotice !== timer.notice;
  return (
    <RoomFrame>
      {strip}
      <main
        className={`mx-auto flex w-full flex-col gap-4 px-4 pt-4 pb-28 md:px-6 ${sidebar ? 'max-w-[96rem]' : 'max-w-5xl'}`}
      >
        <div
          className={
            sidebar ? 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_22.5rem] lg:items-start' : 'contents'
          }
        >
          <div className="flex min-w-0 flex-col gap-4">
            <RoomBanners>
              {noticeShown ? (
                <RoomBanner
                  key="timer-notice"
                  tone={timer.notice === 1 ? 'destructive' : 'warning'}
                  testId="timer-notice"
                  action={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setDismissedNotice(timer.notice)}
                    >
                      {t('call.banner.dismiss')}
                    </Button>
                  }
                >
                  {t(`call.timer.notice${timer.notice}`)}
                </RoomBanner>
              ) : null}
              {store.link === 'reconnecting' ? (
                <RoomBanner key="reconnecting" testId="reconnecting">
                  {t('call.reconnecting')}
                </RoomBanner>
              ) : null}
              {store.link === 'failed' ? (
                <RoomBanner key="failed" role="alert" tone="destructive" testId="connection-failed">
                  {t('call.connectionLost')}
                </RoomBanner>
              ) : null}
              {store.suggestAudioOnly && !store.audioOnly ? (
                <RoomBanner
                  key="weak"
                  tone="warning"
                  action={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => call.setAudioOnly(true)}
                    >
                      {t('call.quality.switch')}
                    </Button>
                  }
                >
                  {t('call.quality.suggest')} {t('call.quality.tip')}
                </RoomBanner>
              ) : null}
              {audioOnly ? (
                <RoomBanner key="audio-only" testId="audio-only-note">
                  {t('call.audioOnlyActive')}
                </RoomBanner>
              ) : null}
            </RoomBanners>

            {stage ? (
              stage(remoteTile)
            ) : (
              <div className="relative">
                {remoteTile('aspect-video w-full')}
                <VideoTile
                  stream={call.localStream}
                  label={t('call.selfView')}
                  muted
                  mirrored={!call.sharing}
                  testId="self-video"
                  className="absolute right-3 bottom-3 aspect-video w-32 border shadow-sm md:w-48"
                />
              </div>
            )}

            <ConnectionDetails />
            {below}
          </div>
          {sidebar ? (
            <aside
              aria-label={t('call.studio.tabs.label')}
              className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-20"
            >
              {sidebar}
            </aside>
          ) : null}
        </div>

        <Dock label={t('call.controls.label')}>
          <DockButton
            label={t(store.micOn ? 'call.controls.mute' : 'call.controls.unmute')}
            icon={store.micOn ? Mic : MicOff}
            pressed={!store.micOn}
            active={!store.micOn}
            onClick={() => call.setMic(!store.micOn)}
          />
          <DockButton
            label={t(store.cameraOn ? 'call.controls.cameraOff' : 'call.controls.cameraOn')}
            icon={store.cameraOn ? Video : VideoOff}
            pressed={!store.cameraOn}
            active={!store.cameraOn}
            onClick={() => call.setCamera(!store.cameraOn)}
          />
          <span aria-hidden="true" className="mx-1 h-8 w-px bg-border" />
          {role === 'teacher' ? (
            <DockButton
              label={t('call.end.button')}
              icon={PhoneOff}
              destructive
              testId="end-lesson"
              onClick={() =>
                timer.now !== null && endNeedsConfirm(timer.now, room.endsAt)
                  ? setConfirmEnd(true)
                  : void endDirect(true)
              }
            />
          ) : (
            <DockButton
              label={t('call.controls.leave')}
              icon={PhoneOff}
              destructive
              onClick={() => call.leave()}
            />
          )}
        </Dock>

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
    </RoomFrame>
  );
}
