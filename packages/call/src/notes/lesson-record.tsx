import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { formatClock } from '@videdoo/shared';
import { PageLayout } from '@videdoo/ui/app-shell';
import { SectionCard } from '@videdoo/ui/patterns';
import { useQuery } from 'convex/react';
import { useRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Linked } from '../chat/chat-panel';
import { LessonNotesPanel } from './notes-panels';
import { RecordingSection, type RecordingView } from './recording-section';

type ChatItem = NonNullable<ReturnType<typeof useLessonChat>>[number];

function useLessonChat(lessonId: Id<'lessons'>) {
  return useQuery(api.lessonChat.list, { lessonId });
}

/** Where a chat message sits in the video, in ms; -1 when it is not in it. */
function offsetInVideo(item: { at: number }, recording: RecordingView | undefined): number {
  if (recording?.state !== 'ready' || !recording.url || recording.startedAt === null) return -1;
  const offsetMs = item.at - recording.startedAt;
  const inVideo =
    offsetMs >= 0 &&
    (recording.durationSec == null || offsetMs <= (recording.durationSec + 5) * 1000);
  return inVideo ? offsetMs : -1;
}

/** The saved chat; while the recording plays, each message's time jumps there (decision G5). */
function SavedChat({
  lessonId,
  chat,
  recording,
  videoRef,
}: {
  lessonId: Id<'lessons'>;
  chat: ChatItem[] | undefined;
  recording: RecordingView | undefined;
  videoRef: RefObject<HTMLVideoElement | null>;
}) {
  const { t, i18n } = useTranslation('common');
  const room = useQuery(api.calls.roomState, { lessonId });
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: 'short' });
  if (chat === undefined) {
    return <output className="text-sm text-muted-foreground">{t('notes.loading')}</output>;
  }
  if (chat.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('notes.chat.none')}</p>;
  }
  return (
    <ul className="flex flex-col gap-2" data-testid="saved-chat">
      {chat.map((item) => {
        const offsetMs = offsetInVideo(item, recording);
        const clock = formatClock(Math.max(0, offsetMs));
        return (
          <li key={item.id} className="text-sm break-words">
            <span className="text-xs text-muted-foreground">
              {item.mine ? t('call.chat.you') : (room?.otherName ?? '')} · {time.format(item.at)}
            </span>
            {offsetMs >= 0 ? (
              <>
                {' · '}
                <button
                  type="button"
                  className="rounded-sm text-xs text-brand-soft-foreground tabular-nums underline underline-offset-2"
                  aria-label={t('record.seekTo', { time: clock })}
                  data-testid="chat-seek"
                  data-seconds={Math.floor(offsetMs / 1000)}
                  onClick={() => {
                    const video = videoRef.current;
                    if (!video) return;
                    video.currentTime = Math.floor(offsetMs / 1000);
                    void video.play().catch(() => undefined);
                    video.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                  }}
                >
                  {clock}
                </button>
              </>
            ) : null}
            <br />
            <Linked text={item.text} />
          </li>
        );
      })}
    </ul>
  );
}

function useRecordData(lessonId: Id<'lessons'>) {
  const chat = useLessonChat(lessonId);
  const recording = useQuery(api.recordings.view, { lessonId });
  const videoRef = useRef<HTMLVideoElement>(null);
  const marks = (chat ?? [])
    .map((item) => offsetInVideo(item, recording))
    .filter((offset) => offset >= 0)
    .map((offset) => Math.floor(offset / 1000));
  return { chat, recording, videoRef, marks };
}

/**
 * After the lesson: the recording, the notes (editable for 24 hours) and the saved chat with
 * clickable links, one under the other (the teacher's studio).
 */
export function LessonRecord({ lessonId }: { lessonId: Id<'lessons'> }) {
  const { t } = useTranslation('common');
  const { chat, recording, videoRef, marks } = useRecordData(lessonId);
  return (
    <div className="flex flex-col gap-6" data-testid="lesson-record">
      <RecordingSection
        lessonId={lessonId}
        recording={recording}
        videoRef={videoRef}
        marks={marks}
      />
      <section aria-labelledby="record-notes" className="flex flex-col gap-2">
        <h2 id="record-notes" className="text-lg font-semibold">
          {t('notes.lessonLabel')}
        </h2>
        <LessonNotesPanel lessonId={lessonId} />
      </section>
      <section aria-labelledby="record-chat" className="flex flex-col gap-2">
        <h2 id="record-chat" className="text-lg font-semibold">
          {t('notes.chat.saved')}
        </h2>
        <SavedChat lessonId={lessonId} chat={chat} recording={recording} videoRef={videoRef} />
      </section>
    </div>
  );
}

/**
 * The same as cards on the student's lesson page (design spec §8.6): recording and notes in the
 * main column; `rail` (confirm and rate) and the saved chat in the right rail.
 */
export function LessonRecordPage({
  lessonId,
  header,
  rail,
}: {
  lessonId: Id<'lessons'>;
  /** The page header (breadcrumb, title, status). */
  header?: React.ReactNode;
  rail?: React.ReactNode;
}) {
  const { t } = useTranslation('common');
  const { chat, recording, videoRef, marks } = useRecordData(lessonId);
  return (
    <div data-testid="lesson-record" className="flex flex-col gap-6">
      {header}
      <PageLayout
        layout="dashboard"
        rail={
          <>
            {rail}
            <SectionCard title={t('notes.chat.saved')}>
              <SavedChat
                lessonId={lessonId}
                chat={chat}
                recording={recording}
                videoRef={videoRef}
              />
            </SectionCard>
          </>
        }
      >
        <SectionCard title={t('record.heading')}>
          <RecordingSection
            lessonId={lessonId}
            recording={recording}
            videoRef={videoRef}
            marks={marks}
            bare
          />
        </SectionCard>
        <SectionCard title={t('notes.lessonLabel')}>
          <LessonNotesPanel lessonId={lessonId} />
        </SectionCard>
      </PageLayout>
    </div>
  );
}
