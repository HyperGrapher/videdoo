import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { InboxIcon, Share2Icon, ZapIcon, ZapOffIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PageLayout } from '@videdoo/ui/app-shell';
import { Button } from '@videdoo/ui/components/ui/button';
import { cn } from '@videdoo/ui/lib/utils';
import { EmptyState, Loadable, PageHeader, SectionCard } from '@videdoo/ui/patterns';
import { CardBoundary } from '~/components/card-boundary';
import { useCurrentUser } from '~/components/current-user';
import { NotificationsCard } from '~/components/notifications-card';
import { RecordingBanner } from '~/components/recording-banner';
import { RequestCardSkeleton } from '~/components/request-card';
import { RequestList } from '~/components/request-list';
import { BrowserZoneNote } from '~/components/zone-note';
import { RouterLink } from '~/components/router-link';
import {
  EarningsCard,
  RecordingsCard,
  SetupChecklist,
  TeacherKpis,
  TodayCard,
} from '~/components/teacher-dashboard';
import { greetingKey } from '~/lib/student-lessons';
import { openRequests } from '~/lib/teacher-lessons';
import { useViewerZone } from '~/lib/use-viewer-zone';
import { useNow } from '~/lib/use-now';
import { useShareProfile } from '~/lib/use-share-profile';

export const Route = createFileRoute('/teach/')({
  component: TeacherHome,
  staticData: { layout: 'dashboard' },
});

/** Requests on the dashboard before "See all requests". */
const REQUESTS_SHOWN = 3;
const linkClass = 'font-medium text-brand-soft-foreground underline-offset-4 hover:underline';

/**
 * Teacher dashboard (design spec §9.1): greeting, upload banner, setup checklist, KPI tiles and
 * the booking requests; Today, Recordings and Earnings in the rail.
 */
function TeacherHome() {
  const { t, i18n } = useTranslation('common');
  const state = useCurrentUser();
  const user = state.status === 'ready' ? state.user : null;
  const timeZone = useViewerZone();
  const now = useNow(30_000);
  const lessons = useQuery(api.lessons.listTeaching);
  const details = useQuery(api.teacher.lessonDetails);
  const dashboard = useQuery(api.teacher.dashboard);
  const share = useShareProfile();

  const requests = lessons ? openRequests(lessons, now) : [];
  const today = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(now);
  const instant = dashboard?.instantBooking;

  return (
    <PageLayout
      layout="dashboard"
      rail={
        <>
          <CardBoundary>
            <TodayCard lessons={lessons} now={now} timeZone={timeZone} />
          </CardBoundary>
          <CardBoundary>
            <RecordingsCard now={now} />
          </CardBoundary>
          <CardBoundary>
            <EarningsCard />
          </CardBoundary>
          <CardBoundary>
            <NotificationsCard />
          </CardBoundary>
        </>
      }
    >
      <div data-testid="teach-home" className="contents">
        <PageHeader
          title={
            user
              ? t(`home.greeting.${greetingKey(now, timeZone)}`, { name: user.displayName })
              : t('teach.title')
          }
          subtitle={t('home.today', { date: today, zone: timeZone.replaceAll('_', ' ') })}
          actions={
            dashboard ? (
              <RouterLink
                href="/teach/availability"
                data-testid="instant-booking-chip"
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors duration-fast hover:bg-muted',
                  instant && 'border-success/40 bg-success-soft text-success-soft-foreground',
                )}
              >
                {instant ? (
                  <ZapIcon aria-hidden="true" className="size-4" />
                ) : (
                  <ZapOffIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                )}
                {t(instant ? 'dashboard.instantOn' : 'dashboard.instantOff')}
              </RouterLink>
            ) : null
          }
        />
        <BrowserZoneNote />
        <RecordingBanner />
        <SetupChecklist dashboard={dashboard} />
        <CardBoundary>
          <TeacherKpis lessons={lessons} dashboard={dashboard} now={now} timeZone={timeZone} />
        </CardBoundary>
        <CardBoundary>
          <SectionCard
            title={t('dashboard.requests.title')}
            description={t('dashboard.requests.body')}
            headingLevel={2}
            action={
              requests.length > 0 ? (
                <RouterLink href="/teach/requests" className={linkClass}>
                  {t('dashboard.requests.seeAll', { count: requests.length })}
                </RouterLink>
              ) : undefined
            }
          >
            <Loadable
              loading={lessons === undefined}
              skeleton={
                <div className="flex flex-col gap-3">
                  <RequestCardSkeleton />
                </div>
              }
            >
              {requests.length === 0 ? (
                <EmptyState
                  icon={InboxIcon}
                  title={t('dashboard.requests.emptyTitle')}
                  body={t('dashboard.requests.emptyBody')}
                  action={
                    share.available ? (
                      <Button variant="outline" onClick={share.copy}>
                        <Share2Icon aria-hidden="true" />
                        {t('dashboard.shareProfile')}
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <RequestList
                  requests={requests.slice(0, REQUESTS_SHOWN)}
                  lessons={lessons ?? []}
                  details={details}
                  now={now}
                />
              )}
            </Loadable>
          </SectionCard>
        </CardBoundary>
      </div>
    </PageLayout>
  );
}
