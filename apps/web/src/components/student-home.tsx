import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import {
  AlertTriangleIcon,
  CalendarClockIcon,
  CalendarDaysIcon,
  CalendarSyncIcon,
  CheckCircle2Icon,
  FilmIcon,
  GraduationCapIcon,
  PackageIcon,
  SparklesIcon,
  VideoIcon,
  XIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LEARNABLE_LANGUAGES, formatDayShort, formatTimeShort } from '@videdoo/shared';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card } from '@videdoo/ui/components/ui/card';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { cn } from '@videdoo/ui/lib/utils';
import { Stagger, StaggerItem } from '@videdoo/ui/motion';
import {
  AttentionItem,
  CountdownChip,
  EmptyState,
  Loadable,
  MoneyText,
  PersonAvatar,
  PersonRow,
  SectionCard,
  SkeletonCard,
  SkeletonPersonRow,
  SkeletonRow,
  StatusBadge,
} from '@videdoo/ui/patterns';
import { bookAgainHref, bookingHref } from '~/lib/booking-link';
import { useLanguageNames } from '~/lib/language-names';
import { useMoney } from '~/lib/use-money';
import {
  type AttentionEntry,
  type StudentLesson,
  canJoin,
  heldCents,
  joinOpensAt,
  relativeDay,
} from '~/lib/student-lessons';
import { cardBooking } from './teacher-card';
import { TeacherPreview } from './teacher-preview';
import { RouterLink } from './router-link';
import {
  DateBlock,
  LessonMenu,
  useLessonText,
  useTimeRange,
  useTimeZone,
} from './student-lesson-parts';

const linkClass = 'font-medium text-brand-soft-foreground underline-offset-4 hover:underline';

/** "Today", "Tomorrow" or "Tue, Dec 15", then the time. */
function useWhen() {
  const { t, i18n } = useTranslation('common');
  const timeZone = useTimeZone();
  return (at: number, now: number) => {
    const day = relativeDay(at, now, timeZone);
    const dayText = day ? t(`home.day.${day}`) : formatDayShort(at, timeZone, i18n.language);
    return `${dayText} · ${formatTimeShort(at, timeZone, i18n.language)}`;
  };
}

// --- First run (spec §8.1 "first-run cards") ---

const SKIP_PROFILE_KEY = 'videdoo.home.skipLearningPrompt';

/** "Tell us what you want to learn": shown until the profile has a language or it is skipped. */
export function LearningPrompt() {
  const { t } = useTranslation('common');
  const [skipped, setSkipped] = useState(
    () => typeof window !== 'undefined' && window.localStorage.getItem(SKIP_PROFILE_KEY) === '1',
  );
  if (skipped) return null;
  return (
    <Card className="flex-row items-center gap-4 px-(--card-spacing)" data-testid="learning-prompt">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-soft-foreground">
        <SparklesIcon aria-hidden="true" className="size-5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="text-subheading">{t('app.welcomeBanner')}</h2>
        <p className="text-sm text-muted-foreground">{t('home.learningPromptBody')}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <RouterLink
          href="/app/welcome"
          className={buttonVariants({ variant: 'brand', size: 'sm' })}
        >
          {t('app.welcomeLink')}
        </RouterLink>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('home.skipPrompt')}
          onClick={() => {
            window.localStorage.setItem(SKIP_PROFILE_KEY, '1');
            setSkipped(true);
          }}
        >
          <XIcon aria-hidden="true" />
        </Button>
      </div>
    </Card>
  );
}

/** "Book your first trial" with three teachers who offer one (the student has no lessons yet). */
export function FirstTrialCard({ learning }: { learning?: string }) {
  // Only a language the marketplace knows can be a search filter.
  const language = LEARNABLE_LANGUAGES.find((code) => code === learning);
  const { t } = useTranslation('common');
  const names = useLanguageNames();
  const result = useQuery(api.teachers.search, { sort: 'recommended', language });
  const picks = (result?.items ?? []).filter((teacher) => teacher.offersTrial).slice(0, 3);
  return (
    <SectionCard
      title={t('home.firstTrial.title')}
      description={t('home.firstTrial.body')}
      action={
        <RouterLink
          href={language ? `/teachers?language=${encodeURIComponent(language)}` : '/teachers'}
          className={linkClass}
        >
          {t('home.firstTrial.browse')}
        </RouterLink>
      }
    >
      <Loadable
        loading={result === undefined}
        skeleton={
          <div className="flex flex-col gap-3">
            <SkeletonPersonRow />
            <SkeletonPersonRow />
            <SkeletonPersonRow />
          </div>
        }
      >
        {picks.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('home.firstTrial.none')}</p>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="trial-suggestions">
            {picks.map((teacher) => (
              <li key={teacher._id}>
                <PersonRow
                  person={{
                    id: teacher._id,
                    name: teacher.displayName,
                    imageUrl: teacher.photoUrl,
                  }}
                  meta={teacher.teachingLanguages.map((entry) => names(entry.code)).join(', ')}
                  trailing={
                    <RouterLink
                      href={bookingHref(teacher._id, cardBooking(teacher))}
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      aria-label={t('home.firstTrial.bookWith', { name: teacher.displayName })}
                    >
                      {t('home.firstTrial.book')}
                    </RouterLink>
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </Loadable>
    </SectionCard>
  );
}

/**
 * The first card of the main column while the lessons load: it becomes either "Book your first
 * trial" or "Upcoming lessons", both a header and three rows, so neither appears with a jump.
 */
export function MainCardSkeleton() {
  return (
    <Loadable
      loading
      skeleton={
        <Card aria-hidden="true">
          <div className="flex flex-col gap-2 px-(--card-spacing)">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <div className="flex flex-col gap-3 px-(--card-spacing)">
            <SkeletonPersonRow />
            <SkeletonPersonRow />
            <SkeletonPersonRow />
          </div>
        </Card>
      }
    >
      {null}
    </Loadable>
  );
}

// --- Next lesson hero ---

/** The next lesson today or tomorrow: countdown, Join from 10 minutes before, device check. */
export function NextLessonHero({ lesson, now }: { lesson: StudentLesson; now: number }) {
  const { t, i18n } = useTranslation('common');
  const text = useLessonText();
  const range = useTimeRange();
  const timeZone = useTimeZone();
  const when = useWhen();
  const open = canJoin(lesson, now);
  const live = lesson.status === 'live';
  return (
    <Card
      as="section"
      aria-labelledby="next-lesson-title"
      className="gap-4 border-brand/30 px-(--card-spacing)"
      data-testid="next-lesson"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-caption font-semibold tracking-wide text-brand-soft-foreground uppercase">
          {t('home.next.eyebrow')}
        </p>
        {live ? (
          <StatusBadge kind="lesson" status="live" />
        ) : (
          <CountdownChip
            until={lesson.startsAt}
            label={(time) => t('home.next.startsIn', { time })}
          />
        )}
      </div>
      <div className="flex items-start gap-4">
        <PersonAvatar
          person={{ name: lesson.teacherName, imageUrl: lesson.teacherPhotoUrl }}
          size="lg"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="next-lesson-title" className="text-heading">
            {text.title(lesson)}
          </h2>
          <p className="text-sm text-muted-foreground">
            {when(lesson.startsAt, now)} · {range(lesson)}
          </p>
          <p className="text-sm text-muted-foreground">{text.meta(lesson)}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {open ? (
          <RouterLink
            href={`/lesson/${lesson._id}`}
            className={cn(
              buttonVariants({ variant: 'brand' }),
              'animate-glow motion-reduce:animate-none',
            )}
            data-testid="join-room"
          >
            <VideoIcon aria-hidden="true" />
            {t('lessons.joinRoom')}
          </RouterLink>
        ) : (
          <Button variant="brand" disabled aria-describedby="join-opens">
            <VideoIcon aria-hidden="true" />
            {t('lessons.joinRoom')}
          </Button>
        )}
        <RouterLink
          href={`/lesson/${lesson._id}`}
          className={buttonVariants({ variant: 'outline' })}
          data-testid="test-devices"
        >
          {t('home.next.testDevices')}
        </RouterLink>
        <LessonMenu lesson={lesson} now={now} />
        {open ? null : (
          <p id="join-opens" className="basis-full text-caption text-muted-foreground">
            {t('home.next.joinOpens', {
              time: formatTimeShort(joinOpensAt(lesson), timeZone, i18n.language),
            })}
          </p>
        )}
      </div>
    </Card>
  );
}

// --- Needs your attention ---

const attentionIcon = {
  confirm: CheckCircle2Icon,
  proposal: CalendarSyncIcon,
  request: CalendarClockIcon,
  issue: AlertTriangleIcon,
  recording: FilmIcon,
  package: PackageIcon,
} as const;

const attentionTone = {
  confirm: 'brand',
  proposal: 'warning',
  request: 'info',
  issue: 'danger',
  recording: 'info',
  package: 'warning',
} as const;

export function AttentionList({
  entries,
  now,
}: {
  entries: AttentionEntry<StudentLesson>[];
  now: number;
}) {
  const { t } = useTranslation('common');
  const text = useLessonText();
  const when = useWhen();
  const money = useMoney();
  if (entries.length === 0) return null;
  return (
    <SectionCard title={t('home.attention.title')} contentClassName="gap-0">
      <Stagger as="ul" className="flex flex-col divide-y" data-testid="attention-list">
        {entries.map((entry) => {
          const lesson = entry.lesson;
          const href = lesson
            ? entry.kind === 'request' || entry.kind === 'proposal'
              ? '/app/lessons?tab=requests'
              : `/lesson/${lesson._id}`
            : '/app/lessons';
          const deadline =
            entry.deadline !== null && entry.deadline > now ? (
              <CountdownChip
                until={entry.deadline}
                label={(time) => t(`home.attention.deadline.${entry.kind}`, { time })}
              />
            ) : null;
          return (
            <StaggerItem as="li" key={entry.key} className="py-3 first:pt-0 last:pb-0">
              <AttentionItem
                icon={attentionIcon[entry.kind]}
                tone={attentionTone[entry.kind]}
                title={t(`home.attention.${entry.kind}`)}
                detail={
                  <span className="flex flex-wrap items-center gap-2">
                    <span>
                      {lesson
                        ? `${text.title(lesson)} · ${when(lesson.startsAt, now)}`
                        : t('home.attention.packageDetail', {
                            date: money.dateTime(entry.deadline ?? now),
                          })}
                    </span>
                    {deadline}
                  </span>
                }
                primary={
                  <RouterLink
                    href={href}
                    className={buttonVariants({
                      variant: entry.kind === 'confirm' ? 'brand' : 'outline',
                      size: 'sm',
                    })}
                    data-testid={`attention-${entry.kind}`}
                  >
                    {t(`home.attention.action.${entry.kind}`)}
                  </RouterLink>
                }
              />
            </StaggerItem>
          );
        })}
      </Stagger>
    </SectionCard>
  );
}

// --- Upcoming lessons ---

export function UpcomingLessons({
  lessons,
  now,
}: {
  lessons: StudentLesson[] | undefined;
  now: number;
}) {
  const { t } = useTranslation('common');
  const text = useLessonText();
  const range = useTimeRange();
  const timeZone = useTimeZone();
  const when = useWhen();
  return (
    <SectionCard
      title={t('home.upcoming.title')}
      description={t('home.upcoming.zone', { zone: timeZone.replaceAll('_', ' ') })}
      action={
        <RouterLink href="/app/lessons" className={linkClass}>
          {t('home.upcoming.all')}
        </RouterLink>
      }
    >
      <Loadable
        loading={lessons === undefined}
        skeleton={
          <div className="flex flex-col gap-3">
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </div>
        }
      >
        {lessons && lessons.length > 0 ? (
          <Stagger as="ul" className="flex flex-col divide-y" data-testid="upcoming-lessons">
            {lessons.slice(0, 5).map((lesson) => (
              <StaggerItem
                as="li"
                key={lesson._id}
                className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
              >
                <DateBlock at={lesson.startsAt} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <RouterLink
                    href={`/lesson/${lesson._id}`}
                    className="truncate text-sm font-medium hover:underline"
                  >
                    {text.title(lesson)}
                  </RouterLink>
                  <span className="text-caption text-muted-foreground">
                    <span className="sr-only">{when(lesson.startsAt, now)} · </span>
                    {range(lesson)} · {text.meta(lesson)}
                  </span>
                </div>
                <StatusBadge kind="lesson" status={lesson.status} className="max-sm:hidden" />
                <LessonMenu lesson={lesson} now={now} />
              </StaggerItem>
            ))}
          </Stagger>
        ) : (
          <EmptyState
            icon={CalendarDaysIcon}
            size="inline"
            headingLevel={3}
            title={t('home.upcoming.emptyTitle')}
            body={t('home.upcoming.emptyBody')}
            action={
              <RouterLink href="/teachers" className={buttonVariants({ variant: 'outline' })}>
                {t('home.upcoming.find')}
              </RouterLink>
            }
          />
        )}
      </Loadable>
    </SectionCard>
  );
}

// --- Rail ---

/** Balance (rolls when it changes), the amount held for booked lessons, and Add credits. */
export function WalletRailCard({ lessons }: { lessons: StudentLesson[] | undefined }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const summary = useQuery(api.wallet.summary);
  const held = lessons ? heldCents(lessons) : 0;
  return (
    <SectionCard
      title={t('wallet.title')}
      action={
        <RouterLink href="/app/wallet" className={linkClass}>
          {t('wallet.openWallet')}
        </RouterLink>
      }
    >
      <Loadable loading={summary === undefined} skeleton={<SkeletonRow />}>
        <div className="flex flex-col gap-1" data-testid="home-wallet">
          <p data-testid="home-wallet-balance">
            <MoneyText
              cents={summary?.balanceCents ?? 0}
              animate
              className="text-2xl font-semibold"
            />
          </p>
          <p className="text-caption text-muted-foreground">
            {t('wallet.approx', { amount: money.inCurrency(summary?.balanceCents ?? 0) })}
          </p>
          {held > 0 ? (
            <p className="text-caption text-muted-foreground" data-testid="home-wallet-held">
              {t('home.wallet.held', { credits: money.credits(held) })}
            </p>
          ) : null}
        </div>
      </Loadable>
      <RouterLink href="/app/wallet/top-up" className={buttonVariants({ variant: 'outline' })}>
        {t('wallet.addCredits')}
      </RouterLink>
    </SectionCard>
  );
}

/** Up to four teachers with their next lesson and a Book again link. */
export function MyTeachersRailCard() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const teachers = useQuery(api.lessons.myTeachers);
  return (
    <SectionCard
      title={t('myTeachers.title')}
      action={
        teachers && teachers.length > 0 ? (
          <RouterLink href="/app/teachers" className={linkClass}>
            {t('patterns.seeAll')}
          </RouterLink>
        ) : undefined
      }
    >
      <Loadable
        loading={teachers === undefined}
        skeleton={
          <div className="flex flex-col gap-3">
            <SkeletonPersonRow />
            <SkeletonPersonRow />
          </div>
        }
      >
        {teachers && teachers.length > 0 ? (
          <ul className="flex flex-col gap-3" data-testid="home-teachers">
            {teachers.slice(0, 4).map((teacher) => (
              <li key={teacher.teacherId}>
                <PersonRow
                  size="sm"
                  person={{
                    id: teacher.profileId,
                    name: teacher.displayName,
                    imageUrl: teacher.photoUrl,
                  }}
                  nameNode={
                    <TeacherPreview
                      className="rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                      teacher={{
                        profileId: teacher.profileId,
                        name: teacher.displayName,
                        photoUrl: teacher.photoUrl,
                        type: teacher.type,
                        languages: teacher.languages,
                        ...(teacher.lessonPrice
                          ? {
                              price: {
                                cents: teacher.lessonPrice.cents,
                                minutes: teacher.lessonPrice.minutes,
                              },
                            }
                          : {}),
                      }}
                    >
                      {teacher.displayName}
                    </TeacherPreview>
                  }
                  meta={
                    teacher.nextLessonAt
                      ? t('myTeachers.next', { time: money.dateTime(teacher.nextLessonAt) })
                      : t('myTeachers.lessons', { count: teacher.lessonCount })
                  }
                  trailing={
                    <RouterLink
                      href={bookAgainHref(teacher)}
                      className={linkClass}
                      aria-label={t('home.teachers.bookAgainWith', { name: teacher.displayName })}
                    >
                      {t('myTeachers.bookAgain')}
                    </RouterLink>
                  }
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t('myTeachers.empty')}</p>
        )}
      </Loadable>
    </SectionCard>
  );
}

/** The languages the student is learning, with an Edit link to settings. */
export function LearningProfileRailCard({
  learning,
}: {
  learning: { language: string; level: string }[];
}) {
  const { t } = useTranslation('common');
  const names = useLanguageNames();
  return (
    <SectionCard
      title={t('home.learning.title')}
      action={
        <RouterLink href="/app/settings#learning" className={linkClass}>
          {t('home.learning.edit')}
        </RouterLink>
      }
    >
      {learning.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {learning.map((entry) => (
            <li key={entry.language} className="flex items-center gap-2">
              <GraduationCapIcon aria-hidden="true" className="size-4 text-muted-foreground" />
              <span className="font-medium">{names(entry.language)}</span>
              <span className="text-muted-foreground">{entry.level}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t('home.learning.empty')}</p>
      )}
    </SectionCard>
  );
}

/** A pointer to the calendar feed in settings (the feed itself is there). */
export function CalendarRailCard() {
  const { t } = useTranslation('common');
  return (
    <SectionCard title={t('home.calendar.title')} description={t('home.calendar.body')}>
      <RouterLink
        href="/app/settings#calendar"
        className={buttonVariants({ variant: 'outline', size: 'sm' })}
      >
        <CalendarDaysIcon aria-hidden="true" />
        {t('home.calendar.action')}
      </RouterLink>
    </SectionCard>
  );
}

/** Skeleton for the main column while the lessons load. */
export function HomeSkeleton() {
  return <SkeletonCard rows={3} />;
}
