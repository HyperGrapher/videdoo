import { api } from '@videdoo/backend/api';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { CalendarDaysIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDayShort } from '@videdoo/shared';
import { PageLayout } from '@videdoo/ui/app-shell';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card } from '@videdoo/ui/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@videdoo/ui/components/ui/tabs';
import { Stagger, StaggerItem } from '@videdoo/ui/motion';
import { EmptyState, Loadable, PageHeader, SkeletonRow } from '@videdoo/ui/patterns';
import { CardBoundary } from '~/components/card-boundary';
import { RecordingBanner } from '~/components/recording-banner';
import { RouterLink } from '~/components/router-link';
import { useTimeZone } from '~/components/student-lesson-parts';
import { EarningsCard, RecordingsCard } from '~/components/teacher-dashboard';
import { TeacherLessonRow } from '~/components/teacher-lesson-row';
import { groupByDay, relativeDay } from '~/lib/student-lessons';
import {
  TEACHER_TABS,
  type TeacherTab,
  openRequests,
  teacherLessonsInTab,
  teacherTabCounts,
} from '~/lib/teacher-lessons';
import { useNow } from '~/lib/use-now';

export const Route = createFileRoute('/teach/lessons')({
  validateSearch: (search: Record<string, unknown>): { tab?: TeacherTab } =>
    TEACHER_TABS.includes(search.tab as TeacherTab) ? { tab: search.tab as TeacherTab } : {},
  component: TeacherLessons,
  staticData: { layout: 'dashboard' },
});

/**
 * The teacher's lessons (design spec §9.3): the student list's shape with Upcoming, Past and
 * Cancelled tabs, attendance and the recording on each row. Requests have their own page.
 */
function TeacherLessons() {
  const { t, i18n } = useTranslation('common');
  const { tab: chosen } = Route.useSearch();
  const navigate = useNavigate({ from: '/teach/lessons' });
  const lessons = useQuery(api.lessons.listTeaching);
  const details = useQuery(api.teacher.lessonDetails);
  const now = useNow(30_000);
  const timeZone = useTimeZone();

  const counts = lessons ? teacherTabCounts(lessons, now) : null;
  const tab: TeacherTab =
    chosen ?? TEACHER_TABS.find((name) => (counts?.[name] ?? 0) > 0) ?? 'upcoming';
  const rows = lessons ? teacherLessonsInTab(lessons, tab, now) : [];
  const groups = groupByDay(rows, timeZone);
  const requests = lessons ? openRequests(lessons, now).length : 0;

  const dayTitle = (at: number) => {
    const day = relativeDay(at, now, timeZone);
    const date = formatDayShort(at, timeZone, i18n.language);
    return day ? `${t(`home.day.${day}`)} · ${date}` : date;
  };

  return (
    <PageLayout
      layout="dashboard"
      rail={
        <>
          <CardBoundary>
            <RecordingsCard now={now} />
          </CardBoundary>
          <CardBoundary>
            <EarningsCard />
          </CardBoundary>
        </>
      }
    >
      <PageHeader
        title={t('teachLessons.title')}
        subtitle={t('home.upcoming.zone', { zone: timeZone.replaceAll('_', ' ') })}
        actions={
          requests > 0 ? (
            <RouterLink href="/teach/requests" className={buttonVariants({ variant: 'outline' })}>
              {t('nav.requestsWaiting', { count: requests })}
            </RouterLink>
          ) : undefined
        }
      />
      <RecordingBanner />
      <Tabs
        value={tab}
        onValueChange={(value) =>
          void navigate({ search: { tab: value as TeacherTab }, replace: true })
        }
      >
        <TabsList aria-label={t('lessonsPage.tabsLabel')} className="max-w-full overflow-x-auto">
          {TEACHER_TABS.map((name) => (
            <TabsTrigger key={name} value={name} data-testid={`tab-${name}`}>
              {t(`lessonsPage.tabs.${name}`)}
              {counts && counts[name] > 0 ? (
                <span className="ml-1 rounded-full bg-muted px-1.5 text-caption tabular-nums text-muted-foreground">
                  {counts[name]}
                </span>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <CardBoundary>
        <Card className="overflow-visible px-(--card-spacing) py-2" data-testid={`lessons-${tab}`}>
          <Loadable
            loading={lessons === undefined}
            skeleton={
              <div className="flex flex-col gap-4 py-4">
                <SkeletonRow />
                <SkeletonRow />
                <SkeletonRow />
              </div>
            }
          >
            {rows.length === 0 ? (
              <div
                className="py-6"
                data-testid={
                  counts && counts.upcoming + counts.past + counts.cancelled === 0
                    ? 'no-lessons'
                    : undefined
                }
              >
                <EmptyState
                  icon={CalendarDaysIcon}
                  title={t(`teachLessons.empty.${tab}`)}
                  body={tab === 'upcoming' ? t('teachLessons.emptyBody') : undefined}
                  action={
                    tab === 'upcoming' ? (
                      <RouterLink
                        href="/teach/availability"
                        className={buttonVariants({ variant: 'outline' })}
                      >
                        {t('teachLessons.setHours')}
                      </RouterLink>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <Stagger className="flex flex-col">
                {groups.map((group) => (
                  <StaggerItem key={group.day}>
                    <section aria-label={dayTitle(group.startsAt)}>
                      <h2 className="sticky top-16 z-10 -mx-(--card-spacing) border-b bg-card/95 px-(--card-spacing) py-2 text-caption font-semibold text-muted-foreground backdrop-blur">
                        {dayTitle(group.startsAt)}
                      </h2>
                      <div className="flex flex-col divide-y">
                        {group.rows.map((lesson) => (
                          <TeacherLessonRow
                            key={lesson._id}
                            lesson={lesson}
                            detail={details?.lessons[lesson._id]}
                            now={now}
                          />
                        ))}
                      </div>
                    </section>
                  </StaggerItem>
                ))}
              </Stagger>
            )}
          </Loadable>
        </Card>
      </CardBoundary>
    </PageLayout>
  );
}
