import type { LucideIcon } from 'lucide-react';
import { cn } from '@videdoo/ui/lib/utils';

const iconTone = {
  brand: 'bg-brand-soft text-brand-soft-foreground',
  warning: 'bg-warning-soft text-warning-soft-foreground',
  danger: 'bg-destructive-soft text-destructive-soft-foreground',
  info: 'bg-info-soft text-info-soft-foreground',
} as const;

/**
 * Something that needs the user (spec §5): icon, title, one line with the deadline, and the
 * primary and secondary actions. Lists of these go in an `ul`; wrap each in an `li`.
 */
export function AttentionItem({
  icon: Icon,
  title,
  detail,
  tone = 'warning',
  primary,
  secondary,
  className,
}: {
  icon: LucideIcon;
  title: React.ReactNode;
  /** One line, usually with a `CountdownChip` or the deadline. */
  detail?: React.ReactNode;
  tone?: keyof typeof iconTone;
  primary?: React.ReactNode;
  secondary?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="attention-item"
      data-tone={tone}
      className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 py-3', className)}
    >
      <span
        aria-hidden="true"
        className={cn('grid size-9 shrink-0 place-items-center rounded-full', iconTone[tone])}
      >
        <Icon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium">{title}</span>
        {detail ? (
          <span className="flex flex-wrap items-center gap-2 text-small text-muted-foreground">
            {detail}
          </span>
        ) : null}
      </div>
      {primary || secondary ? (
        <div className="flex w-full items-center gap-2 pl-12 sm:w-auto sm:pl-0">
          {secondary}
          {primary}
        </div>
      ) : null}
    </div>
  );
}
