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
import { useTrialGate } from '~/lib/use-trial';

export const Route = createFileRoute('/app/book/$teacherId')({
  validateSearch: (search: Record<string, unknown>): BookingSearch => parseBookingSearch(search),
  component: BookTeacher,
  staticData: { layout: 'dashboard' },
});

/** The loading shape of the page: stepper and the three step cards, and the summary rail. */
function BookingSkeleton() {
  const step = (rows: React.ReactNode) => (
    <Card aria-hidden="true" className="gap-4">
      <div className="flex items-center gap-3 px-(--card-spacing)">
        <Skeleton className="size-7 rounded-full" />
        <Skeleton className="h-5 w-40" />
      </div>
      <div className="flex flex-col gap-3 px-(--card-spacing)">{rows}</div>
    </Card>
  );
  return (
    <PageLayout
      layout="dashboard"
      rail={
        <Card aria-hidden="true" className="gap-4">
          <div className="flex flex-col gap-4 px-(--card-spacing)">
            <Skeleton className="h-5 w-24" />
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-full" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex justify-between">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-lg" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        </Card>
      }
    >
      <div aria-hidden="true" className="flex h-7 items-center gap-3">
        <Skeleton className="h-6 w-28 rounded-full" />
        <Skeleton className="h-6 w-28 rounded-full" />
        <Skeleton className="h-6 w-40 rounded-full" />
      </div>
      {step(
        <>
          <Skeleton className="h-24 w-full max-w-64 rounded-xl" />
          <Skeleton className="h-16 w-full max-w-md" />
        </>,
      )}
      {step(
        <>
          <Skeleton className="h-9 w-full" />
          <div className="grid grid-cols-7 gap-2">
            {[0, 1, 2, 3, 4, 5, 6].map((day) => (
              <Skeleton key={day} className="h-[72px] rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-9 w-full" />
        </>,
      )}
      {step(<Skeleton className="h-40 w-full rounded-xl" />)}
    </PageLayout>
  );
}

/** Book a lesson with one teacher (spec §8.4): three steps and a summary, on a page of its own. */
function BookTeacher() {
  const { t } = useTranslation('common');
  const { teacherId } = Route.useParams();
  const search = Route.useSearch();
  const found = useQuery(api.teachers.get, { teacherId });
  // Without the trial the student has already had with this teacher.
  const gate = useTrialGate();
  const teacher = found ? gate.adjust(found) : found;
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
        <PageHeader
          title={t('booking.pageTitleLoading')}
          // The back link's line, so the title does not move down when the teacher loads.
          breadcrumb={<Skeleton aria-hidden="true" className="h-5 w-48" />}
        />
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
