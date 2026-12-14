import { api } from '@videdoo/backend/api';
import { BrowserZoneNote } from '~/components/zone-note';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { InboxIcon, Share2Icon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageLayout } from '@videdoo/ui/app-shell';
import { Button } from '@videdoo/ui/components/ui/button';
import { EmptyState, FilterChips, Loadable, PageHeader } from '@videdoo/ui/patterns';
import { CardBoundary } from '~/components/card-boundary';
import { RequestCardSkeleton } from '~/components/request-card';
import { RequestList } from '~/components/request-list';
import { useShareProfile } from '~/lib/use-share-profile';
import { filterRequests, openRequests, type RequestFilter } from '~/lib/teacher-lessons';
import { useNow } from '~/lib/use-now';

export const Route = createFileRoute('/teach/requests')({
  component: Requests,
  staticData: { layout: 'feed' },
});

const FILTERS: RequestFilter[] = ['all', 'trials', 'expiring'];

/** Booking requests (design spec §9.2): filter chips, the one that lapses first on top. */
function Requests() {
  const { t } = useTranslation('common');
  const lessons = useQuery(api.lessons.listTeaching);
  const details = useQuery(api.teacher.lessonDetails);
  const now = useNow(30_000);
  const [filter, setFilter] = useState<RequestFilter>('all');
  const share = useShareProfile();

  const open = lessons ? openRequests(lessons, now) : [];
  const shown = filterRequests(open, filter, now);
  const count = (value: RequestFilter) => filterRequests(open, value, now).length;

  return (
    <PageLayout layout="feed">
      <PageHeader title={t('requests.title')} subtitle={t('requests.subtitle')} />
      <BrowserZoneNote />
      {open.length > 0 ? (
        <FilterChips
          label={t('requests.filterLabel')}
          multiple={false}
          value={filter === 'all' ? [] : [filter]}
          onValueChange={(value) => setFilter((value[0] as RequestFilter | undefined) ?? 'all')}
          options={FILTERS.filter((value) => value !== 'all').map((value) => ({
            value,
            label: t(`requests.filters.${value}`),
            count: count(value),
          }))}
        />
      ) : null}
      <CardBoundary>
        <Loadable
          loading={lessons === undefined}
          skeleton={
            <div className="flex flex-col gap-3">
              <RequestCardSkeleton />
              <RequestCardSkeleton />
            </div>
          }
        >
          {open.length === 0 ? (
            <div className="rounded-xl border bg-card p-6" data-testid="no-requests">
              <EmptyState
                icon={InboxIcon}
                title={t('requests.emptyTitle')}
                body={t('requests.emptyBody')}
                action={
                  share.available ? (
                    <Button variant="outline" onClick={share.copy}>
                      <Share2Icon aria-hidden="true" />
                      {t('dashboard.shareProfile')}
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : shown.length === 0 ? (
            <div className="rounded-xl border bg-card p-6">
              <EmptyState
                icon={InboxIcon}
                size="inline"
                title={t(`requests.emptyFilter.${filter}`)}
                action={
                  <Button variant="outline" onClick={() => setFilter('all')}>
                    {t('requests.showAll')}
                  </Button>
                }
              />
            </div>
          ) : (
            <RequestList requests={shown} lessons={lessons ?? []} details={details} now={now} />
          )}
        </Loadable>
      </CardBoundary>
    </PageLayout>
  );
}
