import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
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
    const date = new Intl.DateTimeFormat(i18n.language, {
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
    month: 'long',
    timeZone,
  });

  return (
    <SectionCard
      title={t('teachers.profile.schedule')}
      description={t('teachers.profile.scheduleNote', { minutes: length })}
      action={
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            disabled={week === 0}
            aria-label={t('booking.slots.previousWeek')}
            onClick={() => setWeek((w) => Math.max(0, w - 1))}
          >
            <ChevronLeftIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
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
      <p className="text-sm font-medium" data-testid="week-range">
        {range.format(firstDay)} – {range.format(end - DAY_MS / 2)}
      </p>
      {result === undefined ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7" aria-hidden="true">
          {days.map((day) => (
            <Skeleton key={day.key} className="h-28 rounded-lg" />
          ))}
        </div>
      ) : result.slots.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="week-empty">
          {t('booking.slots.none')}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {days.map((day) => {
            const slots = byDay.get(day.key) ?? [];
            const open = expanded === day.key;
            const list = open ? slots : slots.slice(0, SHOWN_PER_DAY);
            return (
              <div key={day.key} className="flex min-w-0 flex-col gap-2">
                <p className="text-center text-sm leading-tight">
                  <span className="block font-medium">{day.weekday}</span>
                  <span className="text-caption text-muted-foreground">{day.date}</span>
                </p>
                {slots.length === 0 ? (
                  <p aria-hidden="true" className="text-center text-muted-foreground">
                    –
                  </p>
                ) : (
                  <ul aria-label={`${day.weekday} ${day.date}`} className="flex flex-col gap-1.5">
                    {list.map((startsAt) => (
                      <li key={startsAt}>
                        <RouterLink
                          href={bookingHref(teacher._id, { kind, length, slot: startsAt })}
                          data-testid="week-slot"
                          className={cn(
                            'flex h-8 items-center justify-center rounded-md border bg-card text-sm font-medium tabular-nums outline-none transition-colors duration-fast hover:bg-brand-soft hover:text-brand-soft-foreground focus-visible:ring-3 focus-visible:ring-ring/50',
                          )}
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
                          className="h-7 w-full rounded-md text-caption font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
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
      )}
      <div className="flex flex-col gap-1 text-caption text-muted-foreground">
        <p className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-sm border bg-card" />
          {t('teachers.profile.legendFree')}
        </p>
        <p>
          {t('booking.slots.zones', {
            yours: timeZone,
            theirs: result?.timeZone ?? teacher.timeZone,
          })}
        </p>
        <p>
          {teacher.instantBooking
            ? t('teachers.profile.modeInstant')
            : t('teachers.profile.modeRequest')}
        </p>
      </div>
    </SectionCard>
  );
}
