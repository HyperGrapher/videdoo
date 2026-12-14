import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import {
  CalendarXIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  GlobeIcon,
  HourglassIcon,
  ZapIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DAY_MS, formatTimeShort, localParts } from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { cn } from '@videdoo/ui/lib/utils';
import { SectionCard } from '@videdoo/ui/patterns';
import type { TeacherCardData } from '~/components/teacher-card';
import { RouterLink } from '~/components/router-link';
import { bookingHref } from '~/lib/booking-link';
import { useViewerZone } from '~/lib/use-viewer-zone';
import { addDays, startOfDay } from '~/lib/zoned-days';

const WEEKS_AHEAD = 8;
const SHOWN_PER_DAY = 6;
const SKELETON_PER_DAY = 4;

/**
 * The teacher's free times for one week in the viewer's zone (spec §8.3), as a column per day.
 * Each time links to the booking page with the time, length and kind chosen.
 */
export function AvailabilityWeek({
  teacher,
  length,
  kind,
}: {
  teacher: TeacherCardData;
  length: 25 | 50;
  kind: 'trial' | 'single';
}) {
  const { t, i18n } = useTranslation('common');
  const timeZone = useViewerZone();
  const [today] = useState(() => Date.now());
  const [week, setWeek] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  const firstDay = addDays(startOfDay(today, timeZone), week * 7, timeZone);
  const end = addDays(firstDay, 7, timeZone);

  const result = useQuery(api.availability.freeSlots, {
    teacherId: teacher.userId,
    durationMin: length,
    fromMs: firstDay,
    toMs: end,
  });

  const days = useMemo(() => {
    const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', timeZone });
    const date = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', timeZone });
    const full = new Intl.DateTimeFormat(i18n.language, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone,
    });
    return Array.from({ length: 7 }, (_, index) => {
      const start = addDays(firstDay, index, timeZone);
      const p = localParts(start, timeZone);
      return {
        key: `${p.year}-${p.month}-${p.day}`,
        start,
        weekday: weekday.format(start),
        date: date.format(start),
        label: full.format(start),
      };
    });
  }, [firstDay, timeZone, i18n.language]);

  const byDay = new Map<string, number[]>();
  for (const startsAt of result?.slots ?? []) {
    const p = localParts(startsAt, timeZone);
    const key = `${p.year}-${p.month}-${p.day}`;
    byDay.set(key, [...(byDay.get(key) ?? []), startsAt]);
  }
  const range = new Intl.DateTimeFormat(i18n.language, {
    day: 'numeric',
    month: 'short',
    timeZone,
  });
  const todayKey = days[0] && week === 0 ? days[0].key : null;

  return (
    <SectionCard
      title={t('teachers.profile.schedule')}
      description={t('teachers.profile.scheduleNote', { minutes: length })}
      action={
        <div className="flex items-center gap-1 rounded-lg border bg-card p-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={week === 0}
            aria-label={t('booking.slots.previousWeek')}
            onClick={() => setWeek((w) => Math.max(0, w - 1))}
          >
            <ChevronLeftIcon aria-hidden="true" />
          </Button>
          <p
            className="min-w-28 px-1 text-center text-sm font-medium tabular-nums"
            data-testid="week-range"
            aria-live="polite"
          >
            {range.formatRange(firstDay, end - DAY_MS / 2)}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={week >= WEEKS_AHEAD - 1}
            aria-label={t('booking.slots.nextWeek')}
            onClick={() => setWeek((w) => w + 1)}
          >
            <ChevronRightIcon aria-hidden="true" />
          </Button>
        </div>
      }
      contentClassName="gap-4"
    >
      {result !== undefined && result.slots.length === 0 ? (
        <div
          className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center"
          data-testid="week-empty"
        >
          <CalendarXIcon aria-hidden="true" className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t('booking.slots.none')}</p>
          {week < WEEKS_AHEAD - 1 ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setWeek((w) => w + 1)}>
              {t('booking.slots.nextWeek')}
            </Button>
          ) : null}
        </div>
      ) : (
        // Seven columns from 640 px; narrower screens scroll the week sideways.
        <div className="-mx-(--card-spacing) overflow-x-auto px-(--card-spacing) [scrollbar-width:thin]">
          <div className="grid min-w-[560px] grid-cols-7 gap-1.5">
            {days.map((day) => {
              const slots = byDay.get(day.key) ?? [];
              const open = expanded === day.key;
              const list = open ? slots : slots.slice(0, SHOWN_PER_DAY);
              const isToday = day.key === todayKey;
              return (
                <div
                  key={day.key}
                  className="flex min-w-0 flex-col gap-1.5 rounded-xl bg-muted/50 p-1.5"
                >
                  <p
                    className={cn(
                      'flex flex-col items-center rounded-lg py-1.5 leading-tight',
                      isToday && 'bg-brand-soft text-brand-soft-foreground',
                    )}
                  >
                    <span className="text-caption font-medium uppercase">{day.weekday}</span>
                    <span className="text-sm font-semibold tabular-nums">{day.date}</span>
                  </p>
                  {result === undefined ? (
                    <div aria-hidden="true" className="flex flex-col gap-1.5">
                      {Array.from({ length: SKELETON_PER_DAY }, (_, index) => (
                        <Skeleton key={index} className="h-8 rounded-md" />
                      ))}
                    </div>
                  ) : slots.length === 0 ? (
                    <p className="px-1 py-2 text-center text-caption text-muted-foreground">
                      {t('teachers.profile.dayEmpty')}
                    </p>
                  ) : (
                    <ul aria-label={day.label} className="flex flex-col gap-1">
                      {list.map((startsAt) => (
                        <li key={startsAt}>
                          <RouterLink
                            href={bookingHref(teacher._id, { kind, length, slot: startsAt })}
                            data-testid="week-slot"
                            className="flex h-8 items-center justify-center rounded-md border bg-card text-sm font-medium tabular-nums outline-none transition-colors duration-fast hover:border-brand/40 hover:bg-brand-soft hover:text-brand-soft-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                          >
                            {formatTimeShort(startsAt, timeZone, i18n.language)}
                          </RouterLink>
                        </li>
                      ))}
                      {slots.length > SHOWN_PER_DAY ? (
                        <li>
                          <button
                            type="button"
                            aria-expanded={open}
                            onClick={() => setExpanded(open ? null : day.key)}
                            className="h-7 w-full rounded-md text-caption font-medium text-brand-soft-foreground outline-none transition-colors hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/50"
                          >
                            {open
                              ? t('teachers.profile.showFewer')
                              : t('teachers.profile.moreTimes', {
                                  count: slots.length - SHOWN_PER_DAY,
                                })}
                          </button>
                        </li>
                      ) : null}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <ul className="flex flex-col gap-1.5 border-t pt-3 text-caption text-muted-foreground">
        <li className="flex items-start gap-2">
          <GlobeIcon aria-hidden="true" className="mt-px size-3.5 shrink-0" />
          {t('booking.slots.zones', {
            yours: timeZone,
            theirs: result?.timeZone ?? teacher.timeZone,
          })}
        </li>
        <li className="flex items-start gap-2">
          {teacher.instantBooking ? (
            <ZapIcon aria-hidden="true" className="mt-px size-3.5 shrink-0" />
          ) : (
            <HourglassIcon aria-hidden="true" className="mt-px size-3.5 shrink-0" />
          )}
          {teacher.instantBooking
            ? t('teachers.profile.modeInstant')
            : t('teachers.profile.modeRequest')}
        </li>
      </ul>
    </SectionCard>
  );
}
