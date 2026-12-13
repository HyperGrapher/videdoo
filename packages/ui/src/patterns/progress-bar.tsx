import { Progress as ProgressPrimitive } from '@base-ui/react/progress';
import { cn } from '@videdoo/ui/lib/utils';

const toneClass = {
  brand: 'bg-brand',
  success: 'bg-success',
  warning: 'bg-warning',
} as const;

/**
 * Progress through something (spec §5): packages used, upload, onboarding checklist. A label on
 * the left, an optional value text on the right ("3 of 10"), which is also what a screen reader
 * hears.
 */
export function ProgressBar({
  value,
  max = 100,
  label,
  valueText,
  tone = 'brand',
  className,
}: {
  value: number | null;
  max?: number;
  label: React.ReactNode;
  /** "3 of 10", "45%". Without it the value is read as a percentage. */
  valueText?: string;
  tone?: keyof typeof toneClass;
  className?: string;
}) {
  return (
    <ProgressPrimitive.Root
      value={value}
      max={max}
      getAriaValueText={valueText ? () => valueText : undefined}
      data-slot="progress-bar"
      className={cn('flex flex-wrap items-center gap-x-3 gap-y-1.5', className)}
    >
      <ProgressPrimitive.Label className="text-sm font-medium">{label}</ProgressPrimitive.Label>
      {valueText ? (
        <span className="ml-auto text-small text-muted-foreground tabular-nums">{valueText}</span>
      ) : null}
      <ProgressPrimitive.Track className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
        <ProgressPrimitive.Indicator
          className={cn(
            'h-full rounded-full transition-[width] duration-slow ease-out-soft',
            toneClass[tone],
          )}
        />
      </ProgressPrimitive.Track>
    </ProgressPrimitive.Root>
  );
}
