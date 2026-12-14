import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { UserXIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageLayout } from '@videdoo/ui/app-shell';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card } from '@videdoo/ui/components/ui/card';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { cn } from '@videdoo/ui/lib/utils';
import {
  EmptyState,
  MoneyText,
  RatingStars,
  SectionCard,
  StickyActionBar,
} from '@videdoo/ui/patterns';
import { BrowseFrame } from '~/components/browse-frame';
import { CardBoundary } from '~/components/card-boundary';
import { useCurrentUser } from '~/components/current-user';
import { AvailabilityWeek } from '~/components/profile/availability-week';
import {
  BookingRail,
  StatsCard,
  offeredLengths,
  profileKind,
} from '~/components/profile/booking-rail';
import { ResumeCard } from '~/components/profile/resume-card';
import { SectionTabs } from '~/components/profile/section-tabs';
import { RouterLink } from '~/components/router-link';
import { TeacherPhoto } from '~/components/teacher-card';
import { TeacherReviews } from '~/components/teacher-reviews';
import { bookingHref } from '~/lib/booking-link';
import { useLanguageNames } from '~/lib/language-names';
import { useTrialGate } from '~/lib/use-trial';

export const Route = createFileRoute('/teachers/$teacherId')({
  component: TeacherProfile,
  staticData: { layout: 'dashboard' },
});

/** The loading shape of the profile: breadcrumb, hero, video, tabs and About, plus the rail. */
function ProfileSkeleton() {
  const rail = (
    <>
      <Card className="gap-4" aria-hidden="true">
        <div className="flex flex-col gap-3 px-(--card-spacing)">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-9 w-full rounded-lg" />
          <div className="flex justify-between">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-20" />
          </div>
        </div>
        <div className="flex flex-col gap-2 border-t px-(--card-spacing) pt-4">
          <Skeleton className="h-4 w-20" />
          <div className="flex gap-2">
            <Skeleton className="h-8 w-28 rounded-full" />
            <Skeleton className="h-8 w-28 rounded-full" />
          </div>
        </div>
        <div className="flex flex-col gap-2 px-(--card-spacing)">
          <Skeleton className="h-10 w-full rounded-lg" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      </Card>
      <Card aria-hidden="true">
        <div className="flex flex-col gap-3 px-(--card-spacing)">
          <Skeleton className="h-5 w-28" />
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex justify-between">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-12" />
            </div>
          ))}
        </div>
      </Card>
    </>
  );
  return (
    <PageLayout layout="dashboard" rail={rail}>
      <div aria-hidden="true" className="flex flex-col gap-4">
        <Skeleton className="h-5 w-48" />
        <Card className="gap-0 p-5 md:p-6">
          <div className="flex flex-col gap-5 sm:flex-row">
            <Skeleton className="size-24 shrink-0 rounded-2xl" />
            <div className="flex flex-1 flex-col gap-3">
              <Skeleton className="h-8 w-64 max-w-full" />
              <Skeleton className="h-4 w-80 max-w-full" />
              <Skeleton className="h-4 w-96 max-w-full" />
              <Skeleton className="h-5 w-56" />
              <Skeleton className="h-5 w-40" />
            </div>
          </div>
        </Card>
        <Skeleton className="aspect-video w-full rounded-2xl" />
        <div className="flex h-11 items-center gap-6 border-b px-3">
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-14" />
        </div>
        <Card>
          <div className="flex flex-col gap-3 px-(--card-spacing)">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        </Card>
      </div>
    </PageLayout>
  );
}

function TeacherProfile() {
  const { t } = useTranslation('common');
  const { teacherId } = Route.useParams();
  const found = useQuery(api.teachers.get, { teacherId });
  // Without the trial the student has already had with this teacher.
  const gate = useTrialGate();
  const teacher = found ? gate.adjust(found) : found;
  const names = useLanguageNames();
  const current = useCurrentUser();
  const [chosenLength, setLength] = useState<25 | 50 | null>(null);

  if (teacher === undefined) {
    return (
      <BrowseFrame wide>
        <output className="sr-only">{t('teachers.loading')}</output>
        <ProfileSkeleton />
      </BrowseFrame>
    );
  }
  if (teacher === null) {
    return (
      <BrowseFrame>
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
      </BrowseFrame>
    );
  }

  const lengths = offeredLengths(teacher.prices);
  const length = chosenLength && lengths.includes(chosenLength) ? chosenLength : (lengths[0] ?? 50);
  const own = current.status === 'ready' && current.user._id === teacher.userId;
  const canMessage = current.status === 'ready' && current.user.roles.includes('student') && !own;
  const signedIn = current.status === 'ready';

  const level = (code: string) => t(`teachers.levels.${code}`);
  const teaches = teacher.teachingLanguages.map((l) => ({ code: l.code, level: level(l.level) }));
  const speaks = teacher.spokenLanguages.map((l) => ({ code: l.code, level: level(l.level) }));
  const firstLanguage = teacher.teachingLanguages[0];
  const kind = profileKind(teacher, length);
  const { stats } = teacher;
  const reply = stats.responseMinutesMedian;

  const sections = [
    { id: 'about', label: t('teachers.profile.tabs.about') },
    { id: 'schedule', label: t('teachers.profile.tabs.schedule') },
    { id: 'reviews', label: t('teachers.profile.tabs.reviews') },
    { id: 'resume', label: t('teachers.profile.tabs.resume') },
  ];

  const trialPrice = teacher.offersTrial ? teacher.prices[`trial${length}`] : undefined;
  const barPrice = trialPrice ?? teacher.prices[`lesson${length}`];
  const barKind = trialPrice !== undefined ? 'trial' : 'single';

  const rail = own ? undefined : (
    <>
      <BookingRail
        teacher={teacher}
        length={length}
        onLengthChange={setLength}
        canMessage={canMessage}
      />
      <StatsCard teacher={teacher} />
    </>
  );

  return (
    <BrowseFrame wide>
      <PageLayout layout="dashboard" rail={rail} className={cn(!own && 'pb-20 md:pb-0')}>
        <nav aria-label={t('teachers.profile.breadcrumb')} className="text-sm">
          <ol className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
            <li>
              <RouterLink
                href={firstLanguage ? `/teachers?language=${firstLanguage.code}` : '/teachers'}
                className="rounded-sm text-brand-soft-foreground underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {firstLanguage
                  ? t('teachers.titleFor', { language: names(firstLanguage.code) })
                  : t('teachers.title')}
              </RouterLink>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page">{teacher.displayName}</li>
          </ol>
        </nav>

        {own ? (
          <Card
            className="gap-3 border-0 bg-brand-soft p-5 text-brand-soft-foreground"
            data-testid="own-profile-banner"
          >
            <div className="flex flex-col gap-1">
              <p className="text-subheading">{t('teachers.profile.ownTitle')}</p>
              <p className="text-sm">{t('teachers.profile.ownBody')}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <RouterLink href="/teach/pricing" className={buttonVariants({ variant: 'brand' })}>
                {t('teachers.profile.editPricing')}
              </RouterLink>
              <RouterLink
                href="/teach/availability"
                className={buttonVariants({ variant: 'outline' })}
              >
                {t('teachers.profile.editAvailability')}
              </RouterLink>
            </div>
          </Card>
        ) : null}

        <Card as="section" aria-labelledby="teacher-name" className="gap-0 p-5 md:p-6">
          <div className="flex flex-col gap-5 sm:flex-row">
            <TeacherPhoto
              url={teacher.photoUrl}
              name={teacher.displayName}
              className="size-24 shrink-0 rounded-2xl"
            />
            <div className="flex min-w-0 flex-col gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 id="teacher-name" className="text-title" data-testid="teacher-name">
                  {teacher.displayName}
                </h1>
                <Badge variant={teacher.type === 'professional' ? 'default' : 'secondary'}>
                  {t(`teachers.types.${teacher.type}`)}
                </Badge>
              </div>
              <p className="text-muted-foreground">{teacher.headline}</p>
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                {stats.ratingCount > 0 ? (
                  <span className="inline-flex items-center gap-1.5" data-testid="teacher-rating">
                    <RatingStars value={stats.ratingAvg} />
                    <span className="tabular-nums">
                      {t('teachers.card.ratingLine', {
                        rating: stats.ratingAvg.toFixed(1),
                        count: stats.ratingCount,
                      })}
                    </span>
                  </span>
                ) : (
                  <span className="text-muted-foreground">{t('teachers.profile.noRatings')}</span>
                )}
                <span className="text-muted-foreground tabular-nums">
                  {t('teachers.card.lessons', { count: stats.lessonsTaught })}
                </span>
                {stats.lessonsTaught > 0 ? (
                  <span className="text-muted-foreground tabular-nums">
                    {t('teachers.card.attendance', { pct: Math.round(stats.attendanceRate * 100) })}
                  </span>
                ) : null}
                {reply > 0 ? (
                  <span className="text-muted-foreground tabular-nums">
                    {reply < 60
                      ? t('teachers.profile.replyMinutes', { count: Math.round(reply) })
                      : t('teachers.profile.replyHours', { count: Math.round(reply / 60) })}
                  </span>
                ) : null}
              </p>
              <div className="flex flex-col gap-1.5">
                <ul
                  className="flex flex-wrap items-center gap-1.5"
                  aria-label={t('teachers.profile.teachesLabel')}
                >
                  <li className="text-sm font-medium">{t('teachers.profile.teachesLabel')}</li>
                  {teaches.map((l) => (
                    <li key={l.code}>
                      <Badge variant="default">
                        {names(l.code)} · {l.level}
                      </Badge>
                    </li>
                  ))}
                </ul>
                {speaks.length > 0 ? (
                  <ul
                    className="flex flex-wrap items-center gap-1.5"
                    aria-label={t('teachers.profile.speaksLabel')}
                  >
                    <li className="text-sm font-medium">{t('teachers.profile.speaksLabel')}</li>
                    {speaks.map((l) => (
                      <li key={l.code}>
                        <Badge variant="outline">
                          {names(l.code)} · {l.level}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
          </div>
        </Card>

        {teacher.introVideoUrl ? (
          // oxlint-disable-next-line jsx-a11y/media-has-caption -- uploaded intro video; captions are not collected yet (docs/progress/M3.md)
          <video
            controls
            preload="metadata"
            poster={teacher.photoUrl ?? undefined}
            src={teacher.introVideoUrl}
            aria-label={t('teachers.profile.videoLabel', { name: teacher.displayName })}
            className="aspect-video w-full rounded-2xl bg-muted object-cover shadow-xs"
          />
        ) : null}

        <SectionTabs sections={sections} />

        <div id="about" className="scroll-mt-32">
          <SectionCard title={t('teachers.profile.about')}>
            <p className="whitespace-pre-line">{teacher.about}</p>
            {teacher.specialties.length > 0 ? (
              <ul className="flex flex-wrap gap-2" aria-label={t('teachers.profile.specialties')}>
                {teacher.specialties.map((s) => (
                  <li key={s}>
                    <Badge variant="outline">{t(`teachers.specialties.${s}`)}</Badge>
                  </li>
                ))}
              </ul>
            ) : null}
          </SectionCard>
        </div>

        <div id="schedule" className="scroll-mt-32">
          <CardBoundary>
            <AvailabilityWeek teacher={teacher} length={length} kind={kind} />
          </CardBoundary>
        </div>

        <div id="reviews" className="scroll-mt-32">
          <CardBoundary>
            <TeacherReviews
              teacherUserId={teacher.userId}
              canReview={canMessage}
              ratingAvg={stats.ratingAvg}
              ratingCount={stats.ratingCount}
            />
          </CardBoundary>
        </div>

        <div id="resume" className="scroll-mt-32">
          <ResumeCard teacher={teacher} />
        </div>
      </PageLayout>

      {!own && barPrice !== undefined ? (
        <StickyActionBar aboveTabBar={signedIn}>
          <div className="min-w-0 flex-1">
            <p className="truncate text-caption text-muted-foreground">
              {barKind === 'trial'
                ? t(`teachers.profile.trial${length}`)
                : t(`teachers.profile.lesson${length}`)}
            </p>
            <p className="font-semibold">
              <MoneyText cents={barPrice} />
            </p>
          </div>
          <RouterLink
            href={bookingHref(teacher._id, { kind: barKind, length })}
            className={buttonVariants({ variant: 'brand', size: 'lg' })}
          >
            {barKind === 'trial'
              ? t('teachers.profile.bookTrial')
              : t('teachers.profile.bookLesson')}
          </RouterLink>
        </StickyActionBar>
      ) : null}
    </BrowseFrame>
  );
}
