import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { useNow } from '~/lib/use-now';
import { LessonCard, groupLessons } from '~/components/lesson-card';

export const Route = createFileRoute('/teach/requests')({ component: Requests });

function Requests() {
  const { t } = useTranslation('common');
  const lessons = useQuery(api.lessons.listTeaching);
  const now = useNow();
  if (lessons === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  const { answerNeeded, waiting } = groupLessons(lessons, 'teacher', now);
  // Requests where the teacher has proposed another time wait for the student.
  const open = answerNeeded.filter((l) => !(l.proposal && l.proposal.by === 'teacher'));
  const proposed = [
    ...waiting,
    ...answerNeeded.filter((l) => l.proposal && l.proposal.by === 'teacher'),
  ];

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('lessons.requestsTitle')}</h1>
      {open.length === 0 && proposed.length === 0 ? (
        <p className="text-muted-foreground" data-testid="no-requests">
          {t('lessons.requestsEmpty')}
        </p>
      ) : null}
      {open.length > 0 ? (
        <section aria-labelledby="open-requests" className="flex flex-col gap-3">
          <h2 id="open-requests" className="text-lg font-semibold">
            {t('lessons.sections.toAnswer')}
          </h2>
          {open.map((lesson) => (
            <LessonCard key={lesson._id} lesson={lesson} viewer="teacher" />
          ))}
        </section>
      ) : null}
      {proposed.length > 0 ? (
        <section aria-labelledby="proposed-requests" className="flex flex-col gap-3">
          <h2 id="proposed-requests" className="text-lg font-semibold">
            {t('lessons.sections.waitingStudent')}
          </h2>
          {proposed.map((lesson) => (
            <LessonCard key={lesson._id} lesson={lesson} viewer="teacher" />
          ))}
        </section>
      ) : null}
    </>
  );
}
