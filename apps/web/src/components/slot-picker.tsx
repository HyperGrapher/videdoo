import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useQuery } from 'convex/react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DAY_MS, localParts, zonedTimeToUtc } from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { cn } from '@videdoo/ui/lib/utils';
import { useCurrentUser } from '~/components/current-user';

const WEEKS_AHEAD = 8;

/** The UTC instant at which `utcMs`'s calendar day starts in a zone. */
function startOfDay(utcMs: number, timeZone: string): number {
  const p = localParts(utcMs, timeZone);
  return zonedTimeToUtc(p.year, p.month, p.day, 0, timeZone);
}

function addDays(utcMs: number, days: number, timeZone: string): number {
  const p = localParts(utcMs, timeZone);
  const moved = new Date(Date.UTC(p.year, p.month - 1, p.day + days));
  return zonedTimeToUtc(
    moved.getUTCFullYear(),
    moved.getUTCMonth() + 1,
    moved.getUTCDate(),
    0,
    timeZone,
  );
}

interface SlotPickerProps {
  teacherId: Id<'users'>;
  durationMin: number;
  selected: number | null;
  onSelect: (startsAt: number) => void;
  /** Used to make element ids unique when two pickers are on a page. */
  idPrefix?: string;
}

/**
 * One week of a teacher's free start times, in the viewer's time zone, with week navigation
 * (plan/03 "Booking": slots come from `availability.freeSlots` and are shown in the student's zone,
 * naming the teacher's zone).
 */
export function SlotPicker({
  teacherId,
  durationMin,
  selected,
  onSelect,
  idPrefix = 'slots',
}: SlotPickerProps) {
  const { t, i18n } = useTranslation('common');
  const state = useCurrentUser();
  const timeZone = state.status === 'ready' ? state.user.timeZone : 'UTC';
  const [today] = useState(() => startOfDay(Date.now(), timeZone));
  const [week, setWeek] = useState(0);
  const from = addDays(today, week * 7, timeZone);
  const to = addDays(from, 7, timeZone);

  const result = useQuery(api.availability.freeSlots, {
    teacherId,
    durationMin,
    fromMs: from,
    toMs: to,
  });

  const dayFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone,
      }),
    [i18n.language, timeZone],
  );
  const timeFormat = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { timeStyle: 'short', timeZone }),
    [i18n.language, timeZone],
  );

  const days = useMemo(() => {
    const out = new Map<string, { label: string; slots: number[] }>();
    for (const startsAt of result?.slots ?? []) {
      const p = localParts(startsAt, timeZone);
      const key = `${p.year}-${p.month}-${p.day}`;
      const entry = out.get(key) ?? { label: dayFormat.format(startsAt), slots: [] };
      entry.slots.push(startsAt);
      out.set(key, entry);
    }
    return [...out.entries()];
  }, [result, timeZone, dayFormat]);

  const rangeLabel = `${dayFormat.format(from)} – ${dayFormat.format(to - DAY_MS / 2)}`;

  return (
    <div className="flex flex-col gap-3" data-testid={`${idPrefix}-picker`}>
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={week === 0}
          onClick={() => setWeek((w) => Math.max(0, w - 1))}
        >
          {t('booking.slots.previousWeek')}
        </Button>
        <p className="text-center text-sm font-medium">{rangeLabel}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={week >= WEEKS_AHEAD - 1}
          onClick={() => setWeek((w) => w + 1)}
        >
          {t('booking.slots.nextWeek')}
        </Button>
      </div>

      {result === undefined ? (
        <output className="text-sm text-muted-foreground">{t('booking.slots.loading')}</output>
      ) : days.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid={`${idPrefix}-empty`}>
          {t('booking.slots.none')}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {days.map(([key, day]) => (
            <fieldset key={key} className="flex flex-col gap-1.5">
              <legend className="mb-1 text-sm font-medium">{day.label}</legend>
              <div className="flex flex-wrap gap-2">
                {day.slots.map((startsAt) => (
                  <Button
                    key={startsAt}
                    type="button"
                    size="sm"
                    variant={selected === startsAt ? 'default' : 'outline'}
                    aria-pressed={selected === startsAt}
                    className={cn('tabular-nums')}
                    onClick={() => onSelect(startsAt)}
                    data-testid="slot"
                  >
                    {timeFormat.format(startsAt)}
                  </Button>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {t('booking.slots.zones', { yours: timeZone, theirs: result?.timeZone ?? '…' })}
      </p>
    </div>
  );
}
