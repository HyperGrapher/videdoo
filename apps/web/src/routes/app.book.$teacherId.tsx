import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { UserXIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PageLayout } from '@videdoo/ui/app-shell';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card } from '@videdoo/ui/components/ui/card';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { EmptyState, Loadable, PageHeader } from '@videdoo/ui/patterns';
import { BookingFlow, BookingHeader } from '~/components/booking/booking-flow';
import { useCurrentUser } from '~/components/current-user';
import { RouterLink } from '~/components/router-link';
import { parseBookingSearch, type BookingSearch } from '~/lib/booking-link';

export const Route = createFileRoute('/app/book/$teacherId')({
  validateSearch: (search: Record<string, unknown>): BookingSearch => parseBookingSearch(search),
  component: BookTeacher,
  staticData: { layout: 'dashboard' },
});

function BookingSkeleton() {
  return (
    <PageLayout
      layout="dashboard"
      rail={<Skeleton aria-hidden="true" className="h-80 w-full rounded-2xl" />}
    >
      {[0, 1, 2].map((index) => (
        <Card key={index} aria-hidden="true" className="gap-4 p-6">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-20 w-full" />
        </Card>
      ))}
    </PageLayout>
  );
}

/** Book a lesson with one teacher (spec §8.4): three steps and a summary, on a page of its own. */
function BookTeacher() {
  const { t } = useTranslation('common');
  const { teacherId } = Route.useParams();
  const search = Route.useSearch();
  const teacher = useQuery(api.teachers.get, { teacherId });
  const packages = useQuery(api.packages.listMine);
  const wallet = useQuery(api.wallet.summary);
  const current = useCurrentUser();

  if (teacher === null) {
    return (
      <div data-testid="teacher-not-found">
        <EmptyState
          size="page"
          icon={UserXIcon}
          title={t('teachers.profile.notFoundTitle')}
          body={t('teachers.profile.notFoundBody')}
          action={
            <RouterLink href="/teachers" className={buttonVariants({ variant: 'brand' })}>
              {t('teachers.profile.back')}
            </RouterLink>
          }
        />
      </div>
    );
  }
  if (teacher && current.status === 'ready' && current.user._id === teacher.userId) {
    return (
      <>
        <PageHeader title={t('booking.ownTitle')} />
        <Card className="gap-3 p-6">
          <p className="text-sm text-muted-foreground">{t('booking.ownProfile')}</p>
          <RouterLink
            href={`/teachers/${teacher._id}`}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('booking.viewProfile')}
          </RouterLink>
        </Card>
      </>
    );
  }

  const loading = teacher === undefined || packages === undefined || wallet === undefined;
  return (
    <>
      {teacher ? (
        <BookingHeader teacherName={teacher.displayName} teacherId={teacher._id} />
      ) : (
        <PageHeader title={t('booking.pageTitleLoading')} />
      )}
      <Loadable loading={loading} skeleton={<BookingSkeleton />}>
        {teacher && packages && wallet ? (
          <BookingFlow
            key={teacher._id}
            teacher={teacher}
            initial={search}
            balanceCents={wallet.balanceCents}
            packages={packages}
          />
        ) : null}
      </Loadable>
    </>
  );
}
