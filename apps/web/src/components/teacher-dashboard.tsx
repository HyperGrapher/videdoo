import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import {
  CalendarClockIcon,
  CheckCircle2Icon,
  CircleIcon,
  CloudUploadIcon,
  MonitorPlayIcon,
  XIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDayShort, formatTimeShort } from '@videdoo/shared';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { cn } from '@videdoo/ui/lib/utils';
import {
  EmptyState,
  Loadable,
  MoneyText,
  PersonAvatar,
  ProgressBar,
  SectionCard,
  SkeletonPersonRow,
  SkeletonRow,
  SkeletonStatTile,
  StatTile,
  formatRemaining,
} from '@videdoo/ui/patterns';
import { useLanguageNames } from '~/lib/language-names';
import {
  desktopLessonLink,
  inStartWindow,
  nextLessonAfterToday,
  openRequests,
  todaysLessons,
  weekCounts,
  type TeacherLesson,
} from '~/lib/teacher-lessons';
import { useMoney } from '~/lib/use-money';
import { RouterLink } from './router-link';

export type TeacherDashboardData = FunctionReturnType<typeof api.teacher.dashboard>;
const linkClass = 'font-medium text-brand-soft-foreground underline-offset-4 hover:underline';

/** The desktop app opens on this link; installed teachers get it from the apply flow. */
export const DESKTOP_APP_LINK = 'videdoo://';

/** "1.4 GB" from bytes, in the UI language. */
export function useBytes() {
  const { i18n } = useTranslation('common');
  return (bytes: number) => {
    const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const;
    let value = bytes;
    let unit = 0;
    while (value >= 1000 && unit < units.length - 1) {
      value /= 1000;
      unit += 1;
    }
    return new Intl.NumberFormat(i18n.language, {
      style: 'unit',
      unit: units[unit],
      unitDisplay: 'short',
      maximumFractionDigits: unit >= 3 ? 1 : 0,
    }).format(value);
  };
}

/**
 * Four tiles (spec §9.1): requests to answer, lessons this week, available to pay out and
 * recordings on time. Numbers roll when they change, so an accepted request counts up.
 */
export function TeacherKpis({
  lessons,
  dashboard,
  now,
  timeZone,
}: {
  lessons: TeacherLesson[] | undefined;
  dashboard: TeacherDashboardData | undefined;
  now: number;
  timeZone: string;
}) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const earnings = useQuery(api.payouts.mine);
  const loading = lessons === undefined || dashboard === undefined || earnings === undefined;
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden="true">
        <SkeletonStatTile />
        <SkeletonStatTile />
        <SkeletonStatTile />
        <SkeletonStatTile />
      </div>
    );
  }
  const requests = openRequests(lessons, now);
  const oldest = requests[0]?.requestExpiresAt;
  const week = weekCounts(lessons, now, timeZone);
  const rate = dashboard.onTime.rate;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="teacher-kpis">
      <StatTile
        label={t('dashboard.kpi.requests')}
        value={requests.length}
        tone={requests.length > 0 ? 'warning' : undefined}
        sub={
          oldest
            ? t('dashboard.kpi.oldestExpires', { time: formatRemaining(oldest - now, t) })
            : t('dashboard.kpi.noRequests')
        }
      />
      <StatTile
        label={t('dashboard.kpi.week')}
        value={week.week}
        sub={t('dashboard.kpi.today', { count: week.today })}
      />
      <StatTile
        label={t('dashboard.kpi.available')}
        value={earnings.balanceCents}
        format={(cents) => money.credits(cents)}
        sub={
          earnings.heldBackCents > 0
            ? t('dashboard.kpi.heldBack', { credits: money.credits(earnings.heldBackCents) })
            : t('dashboard.kpi.minimum', { credits: money.credits(earnings.minCents) })
        }
      />
      <StatTile
        label={t('dashboard.kpi.onTime')}
        value={rate === null ? 0 : Math.round(rate * 100)}
        format={(value) => (rate === null ? '–' : `${value}%`)}
        tone={rate !== null && rate < 0.9 ? 'warning' : undefined}
        sub={
          rate === null
            ? t('dashboard.kpi.onTimeNone')
            : t('dashboard.kpi.onTimeSub', {
                onTime: dashboard.onTime.onTime,
                total: dashboard.onTime.settled,
              })
        }
      />
    </div>
  );
}

const SETUP_STEPS = ['prices', 'hours', 'desktopApp', 'slides'] as const;
type SetupStep = (typeof SETUP_STEPS)[number];
const SETUP_HIDDEN_KEY = 'videdoo.teach.setupHidden';
const SETUP_LINKS: Record<SetupStep, string> = {
  prices: '/teach/pricing',
  hours: '/teach/availability',
  desktopApp: DESKTOP_APP_LINK,
  slides: DESKTOP_APP_LINK,
};

/**
 * Getting started (spec §9.1) for new teachers, until every step is done or it is hidden on this
 * device. Each step comes from data the server already has; the tech check result has no source
 * yet, so it is not a step.
 */
export function SetupChecklist({ dashboard }: { dashboard: TeacherDashboardData | undefined }) {
  const { t } = useTranslation('common');
  const [hidden, setHidden] = useState(() =>
    typeof window === 'undefined' ? false : window.localStorage.getItem(SETUP_HIDDEN_KEY) === '1',
  );
  if (!dashboard || hidden) return null;
  const done = SETUP_STEPS.filter((step) => dashboard.setup[step]).length;
  if (done === SETUP_STEPS.length) return null;
  return (
    <SectionCard
      title={t('dashboard.setup.title')}
      description={t('dashboard.setup.body')}
      headingLevel={2}
      action={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('dashboard.setup.hide')}
          onClick={() => {
            window.localStorage.setItem(SETUP_HIDDEN_KEY, '1');
            setHidden(true);
          }}
        >
          <XIcon aria-hidden="true" />
        </Button>
      }
    >
      <div data-testid="setup-checklist" className="flex flex-col gap-3">
        <ProgressBar
          value={done}
          max={SETUP_STEPS.length}
          label={t('dashboard.setup.progressLabel')}
          valueText={t('dashboard.setup.progress', { done, total: SETUP_STEPS.length })}
        />
        <ol className="grid gap-2 sm:grid-cols-2">
          {SETUP_STEPS.map((step) => {
            const complete = dashboard.setup[step];
            const href = SETUP_LINKS[step];
            const Icon = complete ? CheckCircle2Icon : CircleIcon;
            const label = t(`dashboard.setup.steps.${step}`);
            return (
              <li
                key={step}
                data-done={complete}
                className={cn(
                  'flex items-center gap-2 rounded-lg border p-3 text-sm',
                  complete && 'bg-muted/50 text-muted-foreground',
                )}
              >
                <Icon
                  aria-hidden="true"
                  className={cn(
                    'size-4 shrink-0',
                    complete ? 'text-success' : 'text-muted-foreground',
                  )}
                />
                {complete ? (
                  <span>
                    <span className="line-through">{label}</span>
                    <span className="sr-only"> ({t('patterns.stepDone')})</span>
                  </span>
                ) : href.startsWith('/') ? (
                  <RouterLink href={href} className={linkClass}>
                    {label}
                  </RouterLink>
                ) : (
                  <a href={href} className={linkClass}>
                    {label}
                  </a>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </SectionCard>
  );
}

/**
 * Today's lessons on the teacher's calendar (spec §9.1 rail): time, student, length and level,
 * Start in the desktop app inside the start window; the next one is highlighted.
 */
export function TodayCard({
  lessons,
  now,
  timeZone,
}: {
  lessons: TeacherLesson[] | undefined;
  now: number;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation('common');
  const names = useLanguageNames();
  const today = lessons ? todaysLessons(lessons, now, timeZone) : [];
  const nextId = today.find((lesson) => lesson.endsAt > now)?._id;
  const later = lessons && today.length === 0 ? nextLessonAfterToday(lessons, now, timeZone) : null;
  return (
    <SectionCard
      title={t('dashboard.today.title')}
      action={
        <RouterLink href="/teach/lessons" className={linkClass}>
          {t('patterns.seeAll')}
        </RouterLink>
      }
      footer={
        <div className="flex flex-col gap-2 text-caption text-muted-foreground">
          <p>{t('dashboard.today.desktopHint')}</p>
          <a
            href={DESKTOP_APP_LINK}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'self-start')}
          >
            <MonitorPlayIcon aria-hidden="true" />
            {t('dashboard.today.openDesktop')}
          </a>
        </div>
      }
    >
      <Loadable
        loading={lessons === undefined}
        skeleton={
          <div className="flex flex-col gap-3">
            <SkeletonPersonRow />
            <SkeletonPersonRow />
          </div>
        }
      >
        {today.length === 0 ? (
          <EmptyState
            icon={CalendarClockIcon}
            title={t('dashboard.today.empty')}
            body={
              later
                ? t('dashboard.today.next', {
                    date: `${formatDayShort(later.startsAt, timeZone, i18n.language)} · ${formatTimeShort(later.startsAt, timeZone, i18n.language)}`,
                    name: later.studentName,
                  })
                : t('dashboard.today.noneComing')
            }
          />
        ) : (
          <ol className="relative flex flex-col gap-1" data-testid="today-lessons">
            {today.map((lesson) => {
              const isNext = lesson._id === nextId;
              const over = lesson.endsAt <= now;
              return (
                <li
                  key={lesson._id}
                  className={cn(
                    'flex items-start gap-3 rounded-lg p-2',
                    isNext && 'bg-brand-soft/60 ring-1 ring-brand/30',
                    over && 'opacity-70',
                  )}
                  aria-current={isNext ? 'true' : undefined}
                >
                  <time
                    dateTime={new Date(lesson.startsAt).toISOString()}
                    className="w-12 shrink-0 pt-1 text-caption font-semibold tabular-nums"
                  >
                    {formatTimeShort(lesson.startsAt, timeZone, i18n.language)}
                  </time>
                  <PersonAvatar person={{ name: lesson.studentName }} size="sm" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <p className="truncate text-sm font-medium">{lesson.studentName}</p>
                    <p className="text-caption text-muted-foreground">
                      {[
                        t('booking.minutes', { count: lesson.durationMin }),
                        lesson.learningSnapshot
                          ? t(`learning.levels.${lesson.learningSnapshot.level}`)
                          : names(lesson.language),
                        t(`lessons.kind.${lesson.kind}`),
                      ].join(' · ')}
                    </p>
                    {inStartWindow(lesson, now) ? (
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={desktopLessonLink(lesson._id)}
                          className={buttonVariants({ variant: 'brand', size: 'xs' })}
                        >
                          {t('dashboard.today.start')}
                        </a>
                        <RouterLink
                          href={`/studio/${lesson._id}`}
                          className={buttonVariants({ variant: 'outline', size: 'xs' })}
                          data-testid="today-start-browser"
                        >
                          {t('dashboard.today.startBrowser')}
                        </RouterLink>
                      </div>
                    ) : (
                      <span className="text-caption text-muted-foreground">
                        {t(`lessons.status.${lesson.status}`)}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Loadable>
    </SectionCard>
  );
}

/** Recordings still to upload, with progress (spec §9.1 rail). */
export function RecordingsCard({ now }: { now: number }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const bytes = useBytes();
  const rows = useQuery(api.recordings.myPending);
  return (
    <SectionCard title={t('dashboard.recordings.title')}>
      <Loadable loading={rows === undefined} skeleton={<SkeletonRow />}>
        {rows && rows.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2Icon aria-hidden="true" className="size-4 text-success" />
            {t('dashboard.recordings.allDone')}
          </p>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="recordings-card">
            {(rows ?? []).map((row) => {
              const percent = row.bytesTotal
                ? Math.min(100, Math.floor((row.bytesUploaded / row.bytesTotal) * 100))
                : null;
              return (
                <li key={row.lessonId} className="flex flex-col gap-1.5 text-sm">
                  <p className="flex items-center gap-2">
                    <CloudUploadIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">
                      {t('dashboard.recordings.lesson', { name: row.studentName })}
                    </span>
                  </p>
                  {percent !== null ? (
                    <ProgressBar
                      value={percent}
                      max={100}
                      label={t('dashboard.recordings.lesson', { name: row.studentName })}
                      valueText={`${percent}% · ${bytes(row.bytesUploaded)} / ${bytes(row.bytesTotal ?? 0)}`}
                      tone={row.late ? 'warning' : undefined}
                    />
                  ) : null}
                  <p
                    className={cn(
                      'text-caption',
                      row.late ? 'text-destructive' : 'text-muted-foreground',
                    )}
                  >
                    {row.late
                      ? t('dashboard.recordings.late')
                      : t('dashboard.recordings.due', {
                          time: money.dateTime(row.dueAt),
                          left: formatRemaining(row.dueAt - now, t),
                        })}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Loadable>
    </SectionCard>
  );
}

/** What the teacher can pay out now, and the way to the payout form (spec §9.1 rail). */
export function EarningsCard() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const earnings = useQuery(api.payouts.mine);
  const canRequest = earnings !== undefined && earnings.balanceCents >= earnings.minCents;
  return (
    <SectionCard
      title={t('nav.earnings')}
      action={
        <RouterLink href="/teach/earnings" className={linkClass}>
          {t('dashboard.earnings.history')}
        </RouterLink>
      }
    >
      <Loadable loading={earnings === undefined} skeleton={<SkeletonRow />}>
        <div className="flex flex-col gap-1" data-testid="dashboard-earnings">
          <p className="text-caption text-muted-foreground">{t('dashboard.kpi.available')}</p>
          <p>
            <MoneyText
              cents={earnings?.balanceCents ?? 0}
              animate
              className="text-2xl font-semibold"
            />
          </p>
          <p className="text-caption text-muted-foreground">
            {earnings && earnings.requestedCents > 0
              ? t('dashboard.earnings.requested', {
                  credits: money.credits(earnings.requestedCents),
                })
              : t('dashboard.earnings.minimum', {
                  credits: money.credits(earnings?.minCents ?? 0),
                })}
          </p>
        </div>
      </Loadable>
      <RouterLink
        href="/teach/earnings"
        className={buttonVariants({ variant: canRequest ? 'brand' : 'outline' })}
      >
        {t('dashboard.earnings.request')}
      </RouterLink>
    </SectionCard>
  );
}
