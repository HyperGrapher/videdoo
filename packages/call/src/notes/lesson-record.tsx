import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { formatClock } from '@videdoo/shared';
import { useQuery } from 'convex/react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Linked } from '../chat/chat-panel';
import { LessonNotesPanel } from './notes-panels';
import { RecordingSection } from './recording-section';

/**
 * After the lesson: the recording, the notes (editable for 24 hours) and the saved chat with
 * clickable links. While the recording is playable each chat message shows its time in the video
 * and a click on it jumps there (decision G5).
 */
export function LessonRecord({ lessonId }: { lessonId: Id<'lessons'> }) {
  const { t, i18n } = useTranslation('common');
  const chat = useQuery(api.lessonChat.list, { lessonId });
  const room = useQuery(api.calls.roomState, { lessonId });
  const recording = useQuery(api.recordings.view, { lessonId });
  const videoRef = useRef<HTMLVideoElement>(null);
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: 'short' });
  return (
    <div className="flex flex-col gap-6" data-testid="lesson-record">
      <RecordingSection lessonId={lessonId} recording={recording} videoRef={videoRef} />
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
        {chat === undefined ? (
          <output className="text-sm text-muted-foreground">{t('notes.loading')}</output>
        ) : chat.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('notes.chat.none')}</p>
        ) : (
          <ul className="flex flex-col gap-1" data-testid="saved-chat">
            {chat.map((item) => {
              // A message from before the first recorded frame has no place in the video.
              const offsetMs =
                recording?.state === 'ready' && recording.url && recording.startedAt !== null
                  ? item.at - recording.startedAt
                  : -1;
              const inVideo =
                offsetMs >= 0 &&
                (recording?.durationSec == null || offsetMs <= (recording.durationSec + 5) * 1000);
              const clock = formatClock(Math.max(0, offsetMs));
              return (
                <li key={item.id} className="text-sm break-words">
                  <span className="text-xs text-muted-foreground">
                    {item.mine ? t('call.chat.you') : (room?.otherName ?? '')} ·{' '}
                    {time.format(item.at)}
                  </span>
                  {inVideo ? (
                    <>
                      {' · '}
                      <button
                        type="button"
                        className="text-xs text-primary tabular-nums underline underline-offset-2"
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
        )}
      </section>
    </div>
  );
}
