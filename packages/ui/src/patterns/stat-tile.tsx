import { ArrowDownRightIcon, ArrowRightIcon, ArrowUpRightIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card } from '@videdoo/ui/components/ui/card';
import type { Tone } from '@videdoo/ui/lib/status-tone';
import { cn } from '@videdoo/ui/lib/utils';
import { AnimatedNumber } from '@videdoo/ui/motion';

const toneText: Record<Tone, string> = {
  brand: 'text-brand-emphasis',
  success: 'text-success-soft-foreground',
  warning: 'text-warning-soft-foreground',
  info: 'text-info-soft-foreground',
  danger: 'text-destructive-soft-foreground',
  muted: 'text-muted-foreground',
  live: 'text-destructive-soft-foreground',
};

/**
 * One number in a KPI row (spec §5): label, value that rolls when it changes, a sub-line and an
 * optional trend. Rows of 3 or 4 in a grid.
 */
export function StatTile({
  label,
  value,
  format,
  sub,
  tone,
  trend,
  className,
}: {
  label: React.ReactNode;
  value: number;
  format?: (value: number) => string;
  sub?: React.ReactNode;
  /** Colours the value, e.g. `warning` for requests waiting. */
  tone?: Tone;
  trend?: { direction: 'up' | 'down' | 'flat'; label: React.ReactNode };
  className?: string;
}) {
  const { t } = useTranslation('common');
  const TrendIcon =
    trend?.direction === 'up'
      ? ArrowUpRightIcon
      : trend?.direction === 'down'
        ? ArrowDownRightIcon
        : ArrowRightIcon;
  return (
    <Card size="sm" data-slot="stat-tile" className={cn('gap-1 px-4', className)}>
      <p className="text-small text-muted-foreground">{label}</p>
      <p className={cn('text-heading font-semibold', tone ? toneText[tone] : undefined)}>
        <AnimatedNumber value={value} format={format} />
      </p>
      {sub || trend ? (
        <p className="flex flex-wrap items-center gap-x-2 text-small text-muted-foreground">
          {trend ? (
            <span className="inline-flex items-center gap-0.5 font-medium text-foreground">
              <TrendIcon aria-hidden="true" className="size-3.5" />
              <span className="sr-only">{t(`patterns.trend.${trend.direction}`)}</span>
              {trend.label}
            </span>
          ) : null}
          {sub}
        </p>
      ) : null}
    </Card>
  );
}
