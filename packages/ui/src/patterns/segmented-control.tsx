import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { useId } from 'react';
import { cn } from '@videdoo/ui/lib/utils';
import { m, snappy } from '@videdoo/ui/motion';

export interface SegmentOption<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}

/**
 * One choice out of a few (spec §5): a toggle group whose selected segment has a card-coloured
 * pill that slides to it (spring `snappy`). Pressing the selected segment keeps it selected.
 */
export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  label,
  size = 'default',
  className,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: SegmentOption<T>[];
  /** Accessible name of the group. */
  label: string;
  size?: 'sm' | 'default';
  className?: string;
}) {
  const pillId = useId();
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      onValueChange={(next) => {
        const chosen = next[0] as T | undefined;
        if (chosen !== undefined && chosen !== value) onValueChange(chosen);
      }}
      data-slot="segmented-control"
      className={cn('inline-flex w-fit items-center gap-0.5 rounded-lg bg-muted p-0.5', className)}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const Icon = option.icon;
        return (
          <Toggle
            key={option.value}
            value={option.value}
            className={cn(
              'relative inline-flex items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors duration-fast hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-pressed:text-foreground',
              size === 'sm' ? 'h-7' : 'h-8',
            )}
          >
            {selected ? (
              <m.span
                layoutId={pillId}
                transition={snappy}
                aria-hidden="true"
                className="absolute inset-0 rounded-md bg-card shadow-xs ring-1 ring-border"
              />
            ) : null}
            <span className="relative inline-flex items-center gap-1.5">
              {Icon ? <Icon className="size-4" /> : null}
              {option.label}
            </span>
          </Toggle>
        );
      })}
    </ToggleGroup>
  );
}
