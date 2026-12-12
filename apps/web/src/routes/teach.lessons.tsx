import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { useNow } from '~/lib/use-now';
import { LessonCard, groupLessons } from '~/components/lesson-card';

export const Route = createFileRoute('/teach/lessons')({ component: TeacherLessons });

function TeacherLessons() {
  const { t } = useTranslation('common');
  const lessons = useQuery(api.lessons.listTeaching);
  const now = useNow();
  if (lessons === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  const { upcoming, past } = groupLessons(lessons, 'teacher', now);
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('lessons.teachTitle')}</h1>
      {upcoming.length === 0 && past.length === 0 ? (
        <p className="text-muted-foreground" data-testid="no-lessons">
          {t('lessons.teachEmpty')}
        </p>
      ) : null}
      {upcoming.length > 0 ? (
        <section aria-labelledby="upcoming" className="flex flex-col gap-3">
          <h2 id="upcoming" className="text-lg font-semibold">
            {t('lessons.sections.upcoming')}
          </h2>
          {upcoming.map((lesson) => (
            <LessonCard key={lesson._id} lesson={lesson} viewer="teacher" />
          ))}
        </section>
      ) : null}
      {past.length > 0 ? (
        <section aria-labelledby="past" className="flex flex-col gap-3">
          <h2 id="past" className="text-lg font-semibold">
            {t('lessons.sections.past')}
          </h2>
          {past.map((lesson) => (
            <LessonCard key={lesson._id} lesson={lesson} viewer="teacher" />
          ))}
        </section>
      ) : null}
    </>
  );
}
