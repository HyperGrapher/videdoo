import type { api } from '@videdoo/backend/api';
import type { FunctionReturnType } from 'convex/server';
import { PlayIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTimeShort } from '@videdoo/shared';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card } from '@videdoo/ui/components/ui/card';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { cn } from '@videdoo/ui/lib/utils';
import { useReducedMotion } from '@videdoo/ui/motion';
import { RatingStars } from '@videdoo/ui/patterns';
import { useCurrentUser } from '~/components/current-user';
import { MessageButton } from '~/components/message-button';
import { bookingHref } from '~/lib/booking-link';
import { useLanguageNames } from '~/lib/language-names';
import { relativeDay } from '~/lib/student-lessons';
import { useNextSlots } from '~/lib/use-next-slots';
import { useTrialGate } from '~/lib/use-trial';
import { useMoney } from '~/lib/use-money';
import { useViewerZone } from '~/lib/use-viewer-zone';
import { RouterLink } from './router-link';
import { TeacherPreview } from './teacher-preview';

/** Photo size on the card and its skeleton. */
const PHOTO_SIZE = 'size-16 sm:size-20 md:size-36';

export type TeacherCardData = FunctionReturnType<typeof api.teachers.search>['items'][number];

/** The photo, or the first letter of the name when there is none or it fails to load. */
export function TeacherPhoto({
  url,
  name,
  className,
}: {
  url: string | null;
  name: string;
  className: string;
}) {
  const { t } = useTranslation('common');
  const [failed, setFailed] = useState<string | null>(null);
  if (!url || failed === url) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          'flex items-center justify-center bg-brand-soft text-2xl font-semibold text-brand-soft-foreground',
          className,
        )}
      >
        {name.slice(0, 1).toUpperCase()}
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={t('teachers.photoAlt', { name })}
      className={cn('object-cover', className)}
      loading="lazy"
      onError={() => setFailed(url)}
    />
  );
}

/** "Today 19:00", "Tomorrow 19:00" or "Tue 19:00" in the viewer's zone. */
export function useSlotLabel() {
  const { t, i18n } = useTranslation('common');
  const timeZone = useViewerZone();
  return (startsAt: number) => {
    const time = formatTimeShort(startsAt, timeZone, i18n.language);
    const day = relativeDay(startsAt, Date.now(), timeZone);
    if (day === 'today') return `${t('teachers.card.today')} ${time}`;
    if (day === 'tomorrow') return `${t('teachers.card.tomorrow')} ${time}`;
    const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', timeZone }).format(
      startsAt,
    );
    return `${weekday} ${time}`;
  };
}

/** The lesson length and kind a card's buttons and slot chips book: the trial if there is one. */
export function cardBooking(teacher: Pick<TeacherCardData, 'prices' | 'offersTrial'>) {
  const { prices } = teacher;
  const trialLength =
    teacher.offersTrial && prices.trial25 !== undefined
      ? 25
      : teacher.offersTrial && prices.trial50 !== undefined
        ? 50
        : undefined;
  if (trialLength) return { kind: 'trial' as const, length: trialLength as 25 | 50 };
  return {
    kind: 'single' as const,
    length: (prices.lesson25 !== undefined ? 25 : 50) as 25 | 50,
  };
}

function NextSlots({ teacher }: { teacher: TeacherCardData }) {
  const { t } = useTranslation('common');
  const label = useSlotLabel();
  const booking = cardBooking(teacher);
  const { loading, slots } = useNextSlots(teacher.userId, booking.length);

  return (
    <div className="relative z-10 mt-1 flex flex-col gap-1.5">
      <p className="text-caption font-medium text-muted-foreground">
        {t('teachers.card.nextSlots')}
      </p>
      {loading ? (
        <div className="flex gap-1.5" aria-hidden="true">
          <Skeleton className="h-7 w-28 rounded-full" />
          <Skeleton className="h-7 w-28 rounded-full" />
          <Skeleton className="h-7 w-28 rounded-full" />
        </div>
      ) : slots.length === 0 ? (
        <p className="flex h-7 items-center text-sm text-muted-foreground">
          {t('teachers.card.noSlots')}
        </p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {slots.map((startsAt) => (
            <li key={startsAt}>
              <RouterLink
                href={bookingHref(teacher._id, { ...booking, slot: startsAt })}
                aria-label={t('teachers.card.slotLabel', {
                  when: label(startsAt),
                  name: teacher.displayName,
                })}
                data-testid="card-slot"
                className="inline-flex h-7 items-center rounded-full border bg-card px-2.5 text-xs font-medium whitespace-nowrap tabular-nums outline-none transition-colors duration-fast hover:border-brand/40 hover:bg-brand-soft hover:text-brand-soft-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {label(startsAt)}
              </RouterLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The intro video thumbnail; on a desktop pointer a muted preview plays while it is hovered. */
function Thumbnail({ teacher }: { teacher: TeacherCardData }) {
  const { t } = useTranslation('common');
  const reduce = useReducedMotion();
  const [previewing, setPreviewing] = useState(false);
  const canPreview = Boolean(teacher.introVideoUrl) && !reduce;
  return (
    <div
      className={cn('relative shrink-0 self-start overflow-hidden rounded-xl bg-muted', PHOTO_SIZE)}
      onPointerEnter={(event) => {
        if (canPreview && event.pointerType === 'mouse') setPreviewing(true);
      }}
      onPointerLeave={() => setPreviewing(false)}
    >
      <TeacherPhoto url={teacher.photoUrl} name={teacher.displayName} className="size-full" />
      {previewing && teacher.introVideoUrl ? (
        // oxlint-disable-next-line jsx-a11y/media-has-caption -- a muted, decorative preview of the intro video
        <video
          src={teacher.introVideoUrl}
          muted
          loop
          autoPlay
          playsInline
          aria-hidden="true"
          tabIndex={-1}
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
      {teacher.introVideoUrl ? (
        <span
          aria-hidden="true"
          title={t('teachers.card.play')}
          className="absolute bottom-2 left-2 hidden size-8 place-items-center rounded-full bg-scrim text-white md:grid"
        >
          <PlayIcon className="size-4 fill-current" />
        </span>
      ) : null}
    </div>
  );
}

function PriceBlock({ teacher }: { teacher: TeacherCardData }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const { lesson25, lesson50, trial25, trial50 } = teacher.prices;
  const main = lesson50 ?? lesson25;
  const mainLabel = lesson50 !== undefined ? 'per50' : 'per25';
  const second = lesson50 !== undefined ? lesson25 : undefined;
  const trial = trial25 ?? trial50;
  if (main === undefined) return null;
  return (
    <div className="flex min-w-0 flex-col md:items-end md:gap-0.5 md:text-right">
      <p className="text-subheading tabular-nums md:text-heading">{money.credits(main)}</p>
      <p className="text-caption text-muted-foreground">{t(`teachers.card.${mainLabel}`)}</p>
      {money.signedIn ? (
        <p className="hidden text-caption text-muted-foreground tabular-nums md:block">
          {t('patterns.approx', { amount: money.inCurrency(main) })}
        </p>
      ) : null}
      {second !== undefined ? (
        <p className="hidden text-sm tabular-nums md:block">
          {t('teachers.card.price25')} · {money.credits(second)}
        </p>
      ) : null}
      {teacher.offersTrial && trial !== undefined ? (
        <p className="hidden text-sm font-medium text-brand-soft-foreground tabular-nums md:block">
          {t('teachers.card.trialPrice', { price: money.credits(trial) })}
        </p>
      ) : null}
    </div>
  );
}

/** One result of the teacher search (spec §8.2). The whole card is a link to the profile. */
export function TeacherCard({ teacher: listed }: { teacher: TeacherCardData }) {
  // No trial offer for a teacher the student has had theirs with.
  const teacher = useTrialGate().adjust(listed);
  const { t } = useTranslation('common');
  const names = useLanguageNames();
  const current = useCurrentUser();
  const languages = teacher.teachingLanguages.map((l) => names(l.code)).join(', ');
  const speaks = teacher.spokenLanguages.filter(
    (l) => !teacher.teachingLanguages.some((teaching) => teaching.code === l.code),
  );
  const booking = cardBooking(teacher);
  const own = current.status === 'ready' && current.user._id === teacher.userId;
  const canMessage = current.status === 'ready' && current.user.roles.includes('student') && !own;
  const { stats } = teacher;
  const isNew = stats.lessonsTaught === 0 && stats.ratingCount === 0;

  return (
    <Card
      as="article"
      interactive
      className="relative gap-0 p-4 focus-within:ring-2 focus-within:ring-ring md:p-5"
    >
      <div className="flex gap-4 md:gap-5">
        <Thumbnail teacher={teacher} />
        <div className="flex min-w-0 flex-1 flex-col gap-3 md:flex-row md:gap-5">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 md:gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="text-subheading">
                <TeacherPreview
                  className="outline-none after:absolute after:inset-0"
                  teacher={{
                    profileId: teacher._id,
                    name: teacher.displayName,
                    photoUrl: teacher.photoUrl,
                    type: teacher.type,
                    languages: teacher.teachingLanguages.map((l) => l.code),
                    headline: teacher.headline,
                    rating: { avg: stats.ratingAvg, count: stats.ratingCount },
                    ...(teacher.prices.lesson25 !== undefined
                      ? { price: { cents: teacher.prices.lesson25, minutes: 25 } }
                      : teacher.prices.lesson50 !== undefined
                        ? { price: { cents: teacher.prices.lesson50, minutes: 50 } }
                        : {}),
                  }}
                >
                  {teacher.displayName}
                </TeacherPreview>
              </h2>
              <Badge variant={teacher.type === 'professional' ? 'default' : 'secondary'}>
                {t(`teachers.types.${teacher.type}`)}
              </Badge>
              {isNew ? (
                <Badge variant="outline" className="hidden md:inline-flex">
                  {t('teachers.card.new')}
                </Badge>
              ) : null}
            </div>
            <p className="text-sm text-muted-foreground">{t('teachers.teaches', { languages })}</p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              {stats.ratingCount > 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  <RatingStars value={stats.ratingAvg} />
                  <span className="tabular-nums">
                    {t('teachers.card.ratingLine', {
                      rating: stats.ratingAvg.toFixed(1),
                      count: stats.ratingCount,
                    })}
                  </span>
                </span>
              ) : (
                <span className="text-muted-foreground">{t('teachers.card.noRatings')}</span>
              )}
              {/* Phones keep the card short: these, the spoken languages, the free times and
                  the Message button are on the profile, one tap away. */}
              {stats.lessonsTaught > 0 ? (
                <span className="hidden text-muted-foreground tabular-nums md:inline">
                  {t('teachers.card.lessons', { count: stats.lessonsTaught })}
                </span>
              ) : null}
              {stats.lessonsTaught > 0 ? (
                <span className="hidden text-muted-foreground tabular-nums md:inline">
                  {t('teachers.card.attendance', { pct: Math.round(stats.attendanceRate * 100) })}
                </span>
              ) : null}
            </p>
            <p className="line-clamp-2 text-sm">{teacher.headline}</p>
            {speaks.length > 0 ? (
              <ul
                className="hidden flex-wrap items-center gap-1.5 md:flex"
                aria-label={t('teachers.card.speaks')}
              >
                {speaks.slice(0, 4).map((l) => (
                  <li key={l.code}>
                    <Badge variant="outline">
                      {names(l.code)} · {t(`teachers.levels.${l.level}`)}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="hidden md:block">
              <NextSlots teacher={teacher} />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 md:w-44 md:shrink-0 md:flex-col md:items-stretch md:justify-between md:border-l md:pl-5">
            <PriceBlock teacher={teacher} />
            {!own ? (
              <div className="relative z-10 flex shrink-0 flex-col gap-2">
                <RouterLink
                  href={bookingHref(teacher._id, booking)}
                  className={buttonVariants({ variant: 'brand' })}
                >
                  {booking.kind === 'trial'
                    ? t('teachers.card.bookTrial')
                    : t('teachers.card.bookLesson')}
                </RouterLink>
                {canMessage ? (
                  <MessageButton
                    userId={teacher.userId}
                    area="app"
                    className="hidden md:inline-flex"
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </Card>
  );
}

/** The loading shape of a card: same photo, lines, time pills, price and button as `TeacherCard`. */
export function TeacherCardSkeleton() {
  const current = useCurrentUser();
  // Students also get a Message button under Book.
  const twoButtons = current.status === 'ready' && current.user.roles.includes('student');
  return (
    <Card className="gap-0 p-4 md:p-5" aria-hidden="true">
      <div className="flex gap-4 md:gap-5">
        <Skeleton className={cn('shrink-0 self-start rounded-xl', PHOTO_SIZE)} />
        <div className="flex min-w-0 flex-1 flex-col gap-3 md:flex-row md:gap-5">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 md:gap-2">
            <div className="flex h-7 items-center gap-2">
              <Skeleton className="h-5 w-36 md:w-40" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <Skeleton className="my-0.5 h-4 w-32" />
            <Skeleton className="my-0.5 h-4 w-40 md:w-64 max-w-full" />
            <Skeleton className="my-0.5 h-4 w-80 max-w-full" />
            <div className="hidden gap-1.5 md:flex">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="mt-1 hidden flex-col gap-1.5 md:flex">
              <Skeleton className="h-3 w-24" />
              <div className="flex gap-1.5">
                <Skeleton className="h-7 w-28 rounded-full" />
                <Skeleton className="h-7 w-28 rounded-full" />
                <Skeleton className="h-7 w-28 rounded-full" />
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 md:w-44 md:shrink-0 md:flex-col md:items-stretch md:border-l md:pl-5">
            <div className="flex flex-col gap-1.5 md:items-end">
              <Skeleton className="h-5 w-24 md:h-7 md:w-28" />
              <Skeleton className="h-3 w-28 md:w-14" />
              <Skeleton className="hidden h-4 w-24 md:block" />
            </div>
            <div className="flex flex-col gap-2">
              <Skeleton className="h-9 w-28 rounded-lg md:w-full" />
              {twoButtons ? <Skeleton className="hidden h-9 w-full rounded-lg md:block" /> : null}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
