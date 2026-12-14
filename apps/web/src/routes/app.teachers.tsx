import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import type { FunctionReturnType } from 'convex/server';
import { useQuery } from 'convex/react';
import { CalendarPlusIcon, NotebookPenIcon, SearchIcon, UsersIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card } from '@videdoo/ui/components/ui/card';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { cn } from '@videdoo/ui/lib/utils';
import { Stagger, StaggerItem } from '@videdoo/ui/motion';
import { EmptyState, Loadable, PageHeader, PersonAvatar, ProgressBar } from '@videdoo/ui/patterns';
import { CardBoundary } from '~/components/card-boundary';
import { MessageButton } from '~/components/message-button';
import { RouterLink } from '~/components/router-link';
import { useDayTime, useTimeZone } from '~/components/student-lesson-parts';
import { bookingHref } from '~/lib/booking-link';
import { useLanguageNames } from '~/lib/language-names';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/app/teachers')({
  component: MyTeachers,
  staticData: { layout: 'wide' },
});

type MyTeacher = FunctionReturnType<typeof api.lessons.myTeachers>[number];

/** One "label over value" fact of a teacher card. */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function TeacherCard({ teacher }: { teacher: MyTeacher }) {
  const { t, i18n } = useTranslation('common');
  const names = useLanguageNames();
  const money = useMoney();
  const dayTime = useDayTime();
  const timeZone = useTimeZone();
  const month = (at: number) =>
    new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric', timeZone }).format(at);
  const date = (at: number) =>
    new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', timeZone }).format(at);
  const pkg = teacher.package;

  return (
    <Card as="article" data-testid="my-teacher" className="h-full gap-4 p-5">
      <div className="flex items-start gap-4">
        <PersonAvatar
          person={{ id: teacher.teacherId, name: teacher.displayName, imageUrl: teacher.photoUrl }}
          size="lg"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-subheading">
              <RouterLink
                href={`/teachers/${teacher.profileId}`}
                className="rounded-sm outline-none hover:underline hover:underline-offset-4 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {teacher.displayName}
              </RouterLink>
            </h2>
            <Badge variant={teacher.type === 'professional' ? 'default' : 'secondary'}>
              {t(`teachers.types.${teacher.type}`)}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {teacher.languages.map((code) => names(code)).join(', ')} ·{' '}
            {teacher.firstLessonAt
              ? t('myTeachers.togetherSince', {
                  count: teacher.lessonCount,
                  month: month(teacher.firstLessonAt),
                })
              : t('myTeachers.lessons', { count: teacher.lessonCount })}
          </p>
        </div>
      </div>

      <dl className="grid gap-3 rounded-xl bg-muted/50 p-3 sm:grid-cols-2">
        <Fact label={t('myTeachers.nextLabel')}>
          {teacher.nextLessonAt ? (
            <span className="font-medium">{dayTime(teacher.nextLessonAt)}</span>
          ) : (
            <span className="text-muted-foreground">{t('myTeachers.notBooked')}</span>
          )}
        </Fact>
        <Fact label={t('myTeachers.packageLabel')}>
          {pkg ? (
            <div className="flex flex-col gap-1.5" data-testid="my-teacher-package">
              <ProgressBar
                value={pkg.lessonsLeft}
                max={pkg.size}
                label={
                  <span className="font-medium">
                    {t('myTeachers.packageLeft', { left: pkg.lessonsLeft, size: pkg.size })}
                  </span>
                }
                valueText={t('myTeachers.packageLeft', { left: pkg.lessonsLeft, size: pkg.size })}
              />
              <span className="text-caption text-muted-foreground">
                {t('myTeachers.until', { date: date(pkg.expiresAt) })}
              </span>
            </div>
          ) : (
            <span className="text-muted-foreground">
              {t('myTeachers.noPackage')}
              {teacher.lessonPrice
                ? ` · ${t('myTeachers.pricePer', {
                    price: money.credits(teacher.lessonPrice.cents),
                    minutes: teacher.lessonPrice.minutes,
                  })}`
                : ''}
            </span>
          )}
        </Fact>
      </dl>

      <div className="mt-auto flex flex-wrap gap-2">
        <RouterLink
          href={bookingHref(teacher.profileId, {})}
          className={cn(buttonVariants({ variant: 'brand' }), 'flex-1 sm:flex-none')}
        >
          <CalendarPlusIcon aria-hidden="true" />
          {t('myTeachers.bookAgain')}
        </RouterLink>
        <RouterLink
          href={`/app/notebooks/${teacher.teacherId}`}
          className={cn(buttonVariants({ variant: 'outline' }), 'flex-1 sm:flex-none')}
        >
          <NotebookPenIcon aria-hidden="true" />
          {t('myTeachers.notebook')}
        </RouterLink>
        <MessageButton userId={teacher.teacherId} area="app" className="flex-1 sm:flex-none" />
      </div>
    </Card>
  );
}

function TeacherCardSkeleton() {
  return (
    <Card aria-hidden="true" className="gap-4 p-5">
      <div className="flex items-start gap-4">
        <Skeleton className="size-14 shrink-0 rounded-full" />
        <div className="flex flex-1 flex-col gap-2 pt-1">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-56 max-w-full" />
        </div>
      </div>
      <Skeleton className="h-[76px] w-full rounded-xl" />
      <div className="flex gap-2">
        <Skeleton className="h-9 w-32 rounded-lg" />
        <Skeleton className="h-9 w-28 rounded-lg" />
        <Skeleton className="h-9 w-28 rounded-lg" />
      </div>
    </Card>
  );
}

/** My teachers (spec §8.7): a card per teacher the student has had lessons with. */
function MyTeachers() {
  const { t } = useTranslation('common');
  const teachers = useQuery(api.lessons.myTeachers);
  const grid = 'grid gap-4 lg:grid-cols-2';

  return (
    <>
      <PageHeader
        title={t('myTeachers.title')}
        subtitle={t('myTeachers.subtitle')}
        actions={
          <RouterLink href="/teachers" className={buttonVariants({ variant: 'outline' })}>
            <SearchIcon aria-hidden="true" />
            {t('myTeachers.findNew')}
          </RouterLink>
        }
      />
      <CardBoundary>
        <Loadable
          loading={teachers === undefined}
          skeleton={
            <div className={grid}>
              <TeacherCardSkeleton />
              <TeacherCardSkeleton />
            </div>
          }
        >
          {teachers && teachers.length === 0 ? (
            <Card data-testid="no-teachers">
              <EmptyState
                icon={UsersIcon}
                size="inline"
                title={t('myTeachers.emptyTitle')}
                body={t('myTeachers.empty')}
                action={
                  <RouterLink href="/teachers" className={buttonVariants({ variant: 'brand' })}>
                    {t('myTeachers.findTeacher')}
                  </RouterLink>
                }
              />
            </Card>
          ) : (
            <Stagger as="ul" className={grid}>
              {(teachers ?? []).map((teacher) => (
                <StaggerItem as="li" key={teacher.teacherId}>
                  <TeacherCard teacher={teacher} />
                </StaggerItem>
              ))}
            </Stagger>
          )}
        </Loadable>
      </CardBoundary>
    </>
  );
}
