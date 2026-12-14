import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { PageLayout } from '@videdoo/ui/app-shell';
import { PageHeader } from '@videdoo/ui/patterns';
import { CardBoundary } from '~/components/card-boundary';
import { useCurrentUser } from '~/components/current-user';
import { PackagesCard } from '~/components/packages-card';
import {
  AttentionList,
  CalendarRailCard,
  FirstTrialCard,
  MainCardSkeleton,
  LearningProfileRailCard,
  LearningPrompt,
  MyTeachersRailCard,
  NextLessonHero,
  UpcomingLessons,
  WalletRailCard,
} from '~/components/student-home';
import { useNow } from '~/lib/use-now';
import { attentionEntries, greetingKey, lessonsInTab, nextLesson } from '~/lib/student-lessons';

export const Route = createFileRoute('/app/')({
  component: StudentHome,
  staticData: { layout: 'dashboard' },
});

/** Student home (design spec §8.1): what is next, what needs the student, and a rail. */
function StudentHome() {
  const { t, i18n } = useTranslation('common');
  const state = useCurrentUser();
  const user = state.status === 'ready' ? state.user : null;
  const timeZone = user?.timeZone ?? 'UTC';
  // Half-minute ticks keep the Join button and the countdowns in step without a per-second render.
  const now = useNow(30_000);
  const lessons = useQuery(api.lessons.listMine);
  const recordings = useQuery(api.recordings.mineRecent);
  const packages = useQuery(api.packages.listMine);

  const next = lessons ? nextLesson(lessons, now, timeZone) : null;
  // The hero shows the next lesson; the list starts after it.
  const upcoming = lessons
    ? lessonsInTab(lessons, 'upcoming', now).filter((lesson) => lesson._id !== next?._id)
    : undefined;
  const attention =
    lessons && recordings && packages ? attentionEntries(lessons, recordings, packages, now) : [];
  const neverBooked = lessons !== undefined && lessons.length === 0;
  const today = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(now);

  return (
    <PageLayout
      layout="dashboard"
      rail={
        <>
          <CardBoundary>
            <WalletRailCard lessons={lessons} />
          </CardBoundary>
          <CardBoundary>
            <PackagesCard />
          </CardBoundary>
          <CardBoundary>
            <MyTeachersRailCard />
          </CardBoundary>
          {user ? <LearningProfileRailCard learning={user.learning} /> : null}
          <CalendarRailCard />
        </>
      }
    >
      <PageHeader
        title={
          user
            ? t(`home.greeting.${greetingKey(now, timeZone)}`, { name: user.displayName })
            : t('app.greeting', { name: '' })
        }
        subtitle={t('home.today', { date: today, zone: timeZone.replaceAll('_', ' ') })}
      />
      {user && user.learning.length === 0 ? <LearningPrompt /> : null}
      {lessons === undefined ? <MainCardSkeleton /> : null}
      {neverBooked ? (
        <CardBoundary>
          <FirstTrialCard learning={user?.learning[0]?.language} />
        </CardBoundary>
      ) : null}
      {next ? (
        <CardBoundary>
          <NextLessonHero lesson={next} now={now} />
        </CardBoundary>
      ) : null}
      <CardBoundary>
        <AttentionList entries={attention} now={now} />
      </CardBoundary>
      {lessons === undefined || neverBooked ? null : (
        <CardBoundary>
          <UpcomingLessons lessons={upcoming} now={now} />
        </CardBoundary>
      )}
    </PageLayout>
  );
}
