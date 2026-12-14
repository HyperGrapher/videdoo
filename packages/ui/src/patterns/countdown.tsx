import { ClockIcon } from 'lucide-react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useNow } from '@videdoo/ui/hooks/use-now';
import { cn } from '@videdoo/ui/lib/utils';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export type CountdownTone = 'neutral' | 'warning' | 'danger';

/** Spec §4.3: neutral, warning under 1 hour, destructive under 10 minutes. */
export function countdownTone(msLeft: number): CountdownTone {
  if (msLeft < 10 * MINUTE) return 'danger';
  if (msLeft < HOUR) return 'warning';
  return 'neutral';
}

/** "2 days", "3 h 20 min", "12 min", "45 s"; minutes round up so "1 min" lasts to the end. */
export function formatRemaining(msLeft: number, t: TFunction): string {
  if (msLeft <= 0) return t('patterns.countdown.over');
  if (msLeft >= DAY) return t('patterns.countdown.days', { count: Math.floor(msLeft / DAY) });
  if (msLeft >= HOUR) {
    const totalMinutes = Math.floor(msLeft / MINUTE);
    return t('patterns.countdown.hoursMinutes', {
      hours: Math.floor(totalMinutes / 60),
      minutes: totalMinutes % 60,
    });
  }
  if (msLeft >= MINUTE)
    return t('patterns.countdown.minutes', { count: Math.ceil(msLeft / MINUTE) });
  return t('patterns.countdown.seconds', { count: Math.ceil(msLeft / 1000) });
}

/**
 * What a polite live region says (spec §5): "5 minutes left" from 5 minutes, "1 minute left" from
 * 1 minute, nothing otherwise. The text changes only at those two moments, so it is announced
 * twice, not every second.
 */
export function countdownAnnouncement(msLeft: number, t: TFunction): string {
  if (msLeft <= 0) return '';
  if (msLeft <= MINUTE) return t('patterns.countdown.oneMinute');
  if (msLeft <= 5 * MINUTE) return t('patterns.countdown.fiveMinutes');
  return '';
}

/** Ticks every second near the end, otherwise every 15 s. */
function useMsLeft(until: number, now?: number) {
  const coarse = useNow(15_000, now);
  const near = until - coarse < 15 * MINUTE;
  const fine = useNow(near ? 1000 : 15_000, now);
  return until - (near ? fine : coarse);
}

const chipTone: Record<CountdownTone, string> = {
  neutral: 'bg-muted text-foreground',
  warning: 'bg-warning-soft text-warning-soft-foreground',
  danger: 'bg-destructive-soft text-destructive-soft-foreground',
};

/** Remaining time as a chip: "12 min left", toned by how close it is. */
export function CountdownChip({
  until,
  now,
  announce = false,
  label,
  className,
}: {
  /** UTC ms. */
  until: number;
  /** Fixed time for tests. */
  now?: number;
  /** Speak "5 minutes left" and "1 minute left" where the plan asks for it. */
  announce?: boolean;
  /** Replaces "{time} left", e.g. "Expires in {time}"; receives the formatted time. */
  label?: (time: string) => string;
  className?: string;
}) {
  const { t } = useTranslation('common');
  const msLeft = useMsLeft(until, now);
  const tone = countdownTone(msLeft);
  const time = formatRemaining(msLeft, t);
  const text = msLeft <= 0 ? time : label ? label(time) : t('patterns.countdown.left', { time });
  return (
    <span
      data-slot="countdown-chip"
      data-tone={tone}
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-full px-2 text-caption font-medium tabular-nums',
        chipTone[tone],
        className,
      )}
    >
      <ClockIcon aria-hidden="true" className="size-3.5" />
      {text}
      {announce ? (
        <output aria-live="polite" className="sr-only">
          {countdownAnnouncement(msLeft, t)}
        </output>
      ) : null}
    </span>
  );
}

const ringTone: Record<CountdownTone, string> = {
  neutral: 'stroke-brand',
  warning: 'stroke-warning',
  danger: 'stroke-destructive',
};

const RADIUS = 16;
const LENGTH = 2 * Math.PI * RADIUS;

/** Remaining time as a ring that empties, with the time in the middle (next lesson hero). */
export function CountdownRing({
  until,
  total,
  now,
  size = 64,
  announce = false,
  showTime = true,
  className,
}: {
  until: number;
  /** The whole span in ms, the ring is full at `until - total`. */
  total: number;
  now?: number;
  size?: number;
  announce?: boolean;
  /** False: only the ring, with the time for screen readers (a small ring beside a text). */
  showTime?: boolean;
  className?: string;
}) {
  const { t } = useTranslation('common');
  const msLeft = useMsLeft(until, now);
  const tone = countdownTone(msLeft);
  const share = total > 0 ? Math.min(1, Math.max(0, msLeft / total)) : 0;
  const time = formatRemaining(msLeft, t);
  return (
    <span
      data-slot="countdown-ring"
      data-tone={tone}
      className={cn('relative inline-grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 40 40" aria-hidden="true" className="absolute inset-0 size-full -rotate-90">
        <circle cx="20" cy="20" r={RADIUS} fill="none" strokeWidth="3.5" className="stroke-muted" />
        <circle
          cx="20"
          cy="20"
          r={RADIUS}
          fill="none"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={LENGTH}
          strokeDashoffset={LENGTH * (1 - share)}
          className={cn(
            'transition-[stroke-dashoffset] duration-slow ease-out-soft',
            ringTone[tone],
          )}
        />
      </svg>
      <span
        className={cn(
          'relative px-1 text-center text-caption leading-tight font-semibold tabular-nums',
          !showTime && 'sr-only',
        )}
      >
        {msLeft <= 0 ? time : t('patterns.countdown.left', { time })}
      </span>
      {announce ? (
        <output aria-live="polite" className="sr-only">
          {countdownAnnouncement(msLeft, t)}
        </output>
      ) : null}
    </span>
  );
}
