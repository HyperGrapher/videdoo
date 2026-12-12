import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { useNow } from '~/lib/use-now';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { LessonCard, groupLessons, type LessonRow } from '~/components/lesson-card';
import { PackagesCard } from '~/components/packages-card';
import { RouterLink } from '~/components/router-link';

export const Route = createFileRoute('/app/lessons')({ component: MyLessons });

function Section({ title, lessons, id }: { title: string; lessons: LessonRow[]; id: string }) {
  if (lessons.length === 0) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {lessons.map((lesson) => (
        <LessonCard key={lesson._id} lesson={lesson} viewer="student" />
      ))}
    </section>
  );
}

function MyLessons() {
  const { t } = useTranslation('common');
  const lessons = useQuery(api.lessons.listMine);
  const now = useNow();

  if (lessons === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  const { answerNeeded, waiting, upcoming, past } = groupLessons(lessons, 'student', now);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('lessons.myTitle')}</h1>
      <PackagesCard />
      {lessons.length === 0 ? (
        <div className="flex flex-col items-start gap-3" data-testid="no-lessons">
          <p className="text-muted-foreground">{t('lessons.myEmpty')}</p>
          <RouterLink href="/teachers" className={buttonVariants()}>
            {t('nav.findTeachers')}
          </RouterLink>
        </div>
      ) : null}
      <Section id="answer" title={t('lessons.sections.answer')} lessons={answerNeeded} />
      <Section id="waiting" title={t('lessons.sections.waiting')} lessons={waiting} />
      <Section id="upcoming" title={t('lessons.sections.upcoming')} lessons={upcoming} />
      <Section id="past" title={t('lessons.sections.past')} lessons={past} />
    </>
  );
}
