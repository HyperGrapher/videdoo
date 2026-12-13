import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { Linked } from '~/call/chat/chat-panel';
import { LessonNotesPanel } from './notes-panels';

/** After the lesson: the notes (editable for 24 hours) and the saved chat with clickable links. */
export function LessonRecord({ lessonId }: { lessonId: Id<'lessons'> }) {
  const { t, i18n } = useTranslation('common');
  const chat = useQuery(api.lessonChat.list, { lessonId });
  const room = useQuery(api.calls.roomState, { lessonId });
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: 'short' });
  return (
    <div className="flex flex-col gap-6" data-testid="lesson-record">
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
            {chat.map((item) => (
              <li key={item.id} className="text-sm break-words">
                <span className="text-xs text-muted-foreground">
                  {item.mine ? t('call.chat.you') : (room?.otherName ?? '')} ·{' '}
                  {time.format(item.at)}
                </span>
                <br />
                <Linked text={item.text} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
