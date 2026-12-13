import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@videdoo/ui/lib/utils';

export interface ChipOption {
  value: string;
  label: React.ReactNode;
  /** Shown after the label, e.g. how many results the chip gives. */
  count?: number;
}

/**
 * A scrollable row of filter chips (spec §5). Each chip is a toggle button; "Clear" appears once
 * something is selected. With `multiple={false}` it is a single choice that can be turned off.
 */
export function FilterChips({
  options,
  value,
  onValueChange,
  label,
  multiple = true,
  className,
}: {
  options: ChipOption[];
  value: string[];
  onValueChange: (value: string[]) => void;
  /** Accessible name of the chip group. */
  label: string;
  multiple?: boolean;
  className?: string;
}) {
  const { t } = useTranslation('common');
  return (
    <div data-slot="filter-chips" className={cn('flex min-w-0 items-center gap-2', className)}>
      <ToggleGroup
        aria-label={label}
        multiple={multiple}
        value={value}
        onValueChange={(next) => onValueChange(next as string[])}
        className="-my-1 flex min-w-0 items-center gap-2 overflow-x-auto py-1 [scrollbar-width:none]"
      >
        {options.map((option) => (
          <Toggle
            key={option.value}
            value={option.value}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 text-sm font-medium whitespace-nowrap outline-none transition-colors duration-fast hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] data-pressed:border-transparent data-pressed:bg-brand-soft data-pressed:text-brand-soft-foreground"
          >
            {option.label}
            {option.count !== undefined ? (
              <span className="text-caption text-muted-foreground tabular-nums">
                {option.count}
              </span>
            ) : null}
          </Toggle>
        ))}
      </ToggleGroup>
      {value.length > 0 ? (
        <button
          type="button"
          onClick={() => onValueChange([])}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <XIcon aria-hidden="true" className="size-3.5" />
          {t('patterns.clear')}
        </button>
      ) : null}
    </div>
  );
}
