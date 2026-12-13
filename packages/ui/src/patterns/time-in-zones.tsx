import { formatDayShort, formatTimeShort, sameWallClock } from '@videdoo/shared';
import { useTranslation } from 'react-i18next';
import { cn } from '@videdoo/ui/lib/utils';

/**
 * "Tue, Dec 15 · 19:00 your time · 17:00 for Anna" (spec §5). The other person's time is left out
 * when their clock shows the same as yours.
 */
export function TimeInZones({
  at,
  timeZone,
  other,
  className,
}: {
  /** UTC ms. */
  at: number;
  /** The viewer's zone. */
  timeZone: string;
  other?: { name: string; timeZone: string };
  className?: string;
}) {
  const { t, i18n } = useTranslation('common');
  const locale = i18n.language;
  const day = formatDayShort(at, timeZone, locale);
  const mine = formatTimeShort(at, timeZone, locale);
  const showOther = other && !sameWallClock(at, timeZone, other.timeZone);
  return (
    <time
      data-slot="time-in-zones"
      dateTime={new Date(at).toISOString()}
      className={cn('tabular-nums', className)}
    >
      {day}
      {' · '}
      {other ? t('patterns.yourTime', { time: mine }) : mine}
      {showOther ? (
        <span className="text-muted-foreground">
          {' · '}
          {t('patterns.theirTime', {
            time: formatTimeShort(at, other.timeZone, locale),
            name: other.name,
          })}
        </span>
      ) : null}
    </time>
  );
}
