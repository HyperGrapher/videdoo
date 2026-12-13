import { api } from '@videdoo/backend/api';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { CalendarDaysIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDayShort } from '@videdoo/shared';
import { PageLayout } from '@videdoo/ui/app-shell';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@videdoo/ui/components/ui/tabs';
import { Stagger, StaggerItem } from '@videdoo/ui/motion';
import { EmptyState, Loadable, PageHeader, SkeletonRow } from '@videdoo/ui/patterns';
import { Card } from '@videdoo/ui/components/ui/card';
import { CardBoundary } from '~/components/card-boundary';
import { PackagesCard } from '~/components/packages-card';
import { RouterLink } from '~/components/router-link';
import { useTimeZone } from '~/components/student-lesson-parts';
import { StudentLessonRow } from '~/components/student-lesson-row';
import { CalendarRailCard, WalletRailCard } from '~/components/student-home';
import {
  LESSON_TABS,
  type LessonTab,
  groupByDay,
  lessonsInTab,
  relativeDay,
  tabCounts,
} from '~/lib/student-lessons';
import { useNow } from '~/lib/use-now';

export const Route = createFileRoute('/app/lessons')({
  validateSearch: (search: Record<string, unknown>): { tab?: LessonTab } =>
    LESSON_TABS.includes(search.tab as LessonTab) ? { tab: search.tab as LessonTab } : {},
  component: MyLessons,
  staticData: { layout: 'dashboard' },
});

/** The student's lessons (design spec §8.5): four tabs, day groups, compact rows. */
function MyLessons() {
  const { t, i18n } = useTranslation('common');
  const { tab: chosen } = Route.useSearch();
  const navigate = useNavigate({ from: '/app/lessons' });
  const lessons = useQuery(api.lessons.listMine);
  const now = useNow(30_000);
  const timeZone = useTimeZone();

  const counts = lessons ? tabCounts(lessons, now) : null;
  // Without a chosen tab, the first one that has lessons (Upcoming when there are none).
  const tab: LessonTab =
    chosen ?? LESSON_TABS.find((name) => (counts?.[name] ?? 0) > 0) ?? 'upcoming';
  const rows = lessons ? lessonsInTab(lessons, tab, now) : [];
  const groups = groupByDay(rows, timeZone);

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
            <PackagesCard />
          </CardBoundary>
          <CardBoundary>
            <WalletRailCard lessons={lessons} />
          </CardBoundary>
          <CalendarRailCard />
        </>
      }
    >
      <PageHeader
        title={t('lessons.myTitle')}
        subtitle={t('home.upcoming.zone', { zone: timeZone.replaceAll('_', ' ') })}
        actions={
          <RouterLink href="/app/teachers" className={buttonVariants({ variant: 'outline' })}>
            {t('nav.findTeachers')}
          </RouterLink>
        }
      />
      <Tabs
        value={tab}
        onValueChange={(value) =>
          void navigate({ search: { tab: value as LessonTab }, replace: true })
        }
      >
        <TabsList aria-label={t('lessonsPage.tabsLabel')} className="max-w-full overflow-x-auto">
          {LESSON_TABS.map((name) => (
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
              <div className="py-6" data-testid={lessons?.length === 0 ? 'no-lessons' : undefined}>
                <EmptyState
                  icon={CalendarDaysIcon}
                  size="inline"
                  title={t(`lessonsPage.empty.${tab}`)}
                  body={lessons?.length === 0 ? t('lessons.myEmpty') : undefined}
                  action={
                    tab === 'upcoming' ? (
                      <RouterLink href="/teachers" className={buttonVariants()}>
                        {t('nav.findTeachers')}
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
                          <StudentLessonRow key={lesson._id} lesson={lesson} now={now} />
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
