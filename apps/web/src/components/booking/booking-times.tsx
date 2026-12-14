import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useQuery } from 'convex/react';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DAY_MS, formatTimeShort, localParts } from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { cn } from '@videdoo/ui/lib/utils';
import { AnimatePresence, m, snappy } from '@videdoo/ui/motion';
import { TimeInZones } from '@videdoo/ui/patterns';
import { useViewerZone } from '~/lib/use-viewer-zone';
import { type DayPart, addDays, dayPart, startOfDay } from '~/lib/zoned-days';

const WEEKS_AHEAD = 8;
const PARTS: DayPart[] = ['morning', 'afternoon', 'evening'];

/**
 * Step 2 of the booking page (spec §8.4): a 7-day strip with week paging, the free times of the
 * chosen day grouped Morning, Afternoon and Evening in the student's zone, and under the choice
 * the time in both zones. A chosen time that stops being free is dropped with a note.
 */
export function BookingTimes({
  teacherId,
  teacherName,
  teacherZone,
  durationMin,
  selected,
  initialSlot,
  onSelect,
  onGone,
}: {
  teacherId: Id<'users'>;
  teacherName: string;
  teacherZone: string;
  durationMin: number;
  selected: number | null;
  /** A time from the address: the strip opens on its week and day. */
  initialSlot?: number;
  onSelect: (startsAt: number) => void;
  /** The chosen time is not free any more. */
  onGone: () => void;
}) {
  const { t, i18n } = useTranslation('common');
  const timeZone = useViewerZone();
  const [now] = useState(() => Date.now());
  const today = startOfDay(now, timeZone);
  const [week, setWeek] = useState(() =>
    initialSlot === undefined
      ? 0
      : Math.min(WEEKS_AHEAD - 1, Math.max(0, Math.floor((initialSlot - today) / (7 * DAY_MS)))),
  );
  const [chosenDay, setChosenDay] = useState<string | null>(null);
  const firstDay = addDays(today, week * 7, timeZone);
  const end = addDays(firstDay, 7, timeZone);

  const result = useQuery(api.availability.freeSlots, {
    teacherId,
    durationMin,
    fromMs: firstDay,
    toMs: end,
  });

  const days = useMemo(() => {
    const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', timeZone });
    const dayNumber = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', timeZone });
    const month = new Intl.DateTimeFormat(i18n.language, { month: 'short', timeZone });
    return Array.from({ length: 7 }, (_, index) => {
      const start = addDays(firstDay, index, timeZone);
      const p = localParts(start, timeZone);
      return {
        key: `${p.year}-${p.month}-${p.day}`,
        weekday: weekday.format(start),
        number: dayNumber.format(start),
        month: month.format(start),
      };
    });
  }, [firstDay, timeZone, i18n.language]);

  const dayKey = (ms: number) => {
    const p = localParts(ms, timeZone);
    return `${p.year}-${p.month}-${p.day}`;
  };
  const slots = result?.slots ?? [];
  const byDay = new Map<string, number[]>();
  for (const startsAt of slots)
    byDay.set(dayKey(startsAt), [...(byDay.get(dayKey(startsAt)) ?? []), startsAt]);

  const selectedKey = selected === null ? null : dayKey(selected);
  const initialKey = initialSlot === undefined ? null : dayKey(initialSlot);
  const firstWithSlots = days.find((day) => byDay.has(day.key))?.key ?? null;
  const activeKey =
    [chosenDay, selectedKey, initialKey].find((key) => key !== null && byDay.has(key)) ??
    firstWithSlots;

  // A chosen time inside the loaded week that is not on the list any more was taken meanwhile.
  const inWeek = selected !== null && selected >= firstDay && selected < end;
  const gone = result !== undefined && inWeek && !slots.includes(selected);
  useEffect(() => {
    if (gone) onGone();
  }, [gone, onGone]);

  const range = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long', timeZone });
  const times = activeKey ? (byDay.get(activeKey) ?? []) : [];

  return (
    <div className="flex flex-col gap-4" data-testid="slots-picker">
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          disabled={week === 0}
          aria-label={t('booking.slots.previousWeek')}
          onClick={() => {
            setWeek((w) => Math.max(0, w - 1));
            setChosenDay(null);
          }}
        >
          <ChevronLeftIcon aria-hidden="true" />
        </Button>
        <p className="text-sm font-medium" data-testid="week-range">
          {range.format(firstDay)} – {range.format(end - DAY_MS / 2)}
        </p>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          disabled={week >= WEEKS_AHEAD - 1}
          aria-label={t('booking.slots.nextWeek')}
          onClick={() => {
            setWeek((w) => w + 1);
            setChosenDay(null);
          }}
        >
          <ChevronRightIcon aria-hidden="true" />
        </Button>
      </div>

      <ul className="grid grid-cols-7 gap-1.5" aria-label={t('booking.days')}>
        {days.map((day) => {
          const count = byDay.get(day.key)?.length ?? 0;
          const active = day.key === activeKey;
          return (
            <li key={day.key}>
              <button
                type="button"
                disabled={count === 0}
                aria-pressed={active}
                aria-label={`${day.weekday} ${day.number} ${day.month}, ${t('booking.timesCount', { count })}`}
                onClick={() => setChosenDay(day.key)}
                className={cn(
                  'flex w-full flex-col items-center rounded-lg border px-1 py-2 text-center outline-none transition-colors duration-fast focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
                  active
                    ? 'border-brand bg-brand-soft text-brand-soft-foreground'
                    : 'bg-card hover:bg-muted',
                )}
              >
                <span className="text-caption">{day.weekday}</span>
                <span className="text-subheading tabular-nums">{day.number}</span>
                <span className="text-caption tabular-nums text-muted-foreground">
                  {count > 0 ? count : '–'}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {result === undefined ? (
        <div className="flex flex-wrap gap-2" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-20 rounded-lg" />
          ))}
        </div>
      ) : slots.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="slots-empty">
          {t('booking.slots.none')}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {PARTS.map((part) => {
            const inPart = times.filter((startsAt) => dayPart(startsAt, timeZone) === part);
            if (inPart.length === 0) return null;
            return (
              <fieldset key={part} className="flex flex-col gap-1.5">
                <legend className="mb-1.5 text-caption font-medium text-muted-foreground">
                  {t(`booking.parts.${part}`)}
                </legend>
                <ul className="flex flex-wrap gap-2">
                  <AnimatePresence initial={false}>
                    {inPart.map((startsAt) => {
                      const isSelected = selected === startsAt;
                      return (
                        <m.li
                          key={startsAt}
                          layout="position"
                          exit={{ opacity: 0, scale: 0.9 }}
                          transition={{ duration: 0.15 }}
                        >
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            data-testid="slot"
                            onClick={() => onSelect(startsAt)}
                            className="relative inline-flex h-9 min-w-20 items-center justify-center rounded-lg border bg-card px-3 text-sm font-medium tabular-nums outline-none transition-colors duration-fast hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-transparent aria-pressed:text-brand-foreground"
                          >
                            {isSelected ? (
                              <m.span
                                layoutId="booking-slot-pill"
                                transition={snappy}
                                aria-hidden="true"
                                className="absolute inset-0 rounded-lg bg-brand"
                              />
                            ) : null}
                            <span className="relative">
                              {formatTimeShort(startsAt, timeZone, i18n.language)}
                            </span>
                          </button>
                        </m.li>
                      );
                    })}
                  </AnimatePresence>
                </ul>
              </fieldset>
            );
          })}
        </div>
      )}

      {selected !== null && !gone ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm" data-testid="slot-chosen">
          <TimeInZones
            at={selected}
            timeZone={timeZone}
            other={{ name: teacherName, timeZone: result?.timeZone ?? teacherZone }}
          />
        </p>
      ) : null}
      <p className="text-caption text-muted-foreground">
        {t('booking.slots.zones', { yours: timeZone, theirs: result?.timeZone ?? teacherZone })}
      </p>
    </div>
  );
}
