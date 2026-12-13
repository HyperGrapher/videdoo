import { CheckIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@videdoo/ui/lib/utils';

export interface Step {
  id: string;
  label: React.ReactNode;
}

/**
 * Where the user is in a flow (spec §5: booking, apply wizard, welcome). An ordered list with
 * the current step marked `aria-current="step"`; on phones only "Step 2 of 4 · label" shows.
 */
export function Stepper({
  steps,
  current,
  label,
  className,
}: {
  steps: Step[];
  /** Index of the current step, from 0. */
  current: number;
  /** Accessible name of the list, e.g. "Booking steps". */
  label: string;
  className?: string;
}) {
  const { t } = useTranslation('common');
  const active = steps[current];
  return (
    <div data-slot="stepper" className={className}>
      <p className="text-small text-muted-foreground sm:hidden">
        {t('patterns.stepOf', { current: current + 1, total: steps.length })}
        {active ? <span className="font-medium text-foreground"> · {active.label}</span> : null}
      </p>
      <ol aria-label={label} className="hidden items-center gap-2 sm:flex">
        {steps.map((step, index) => {
          const done = index < current;
          const isCurrent = index === current;
          return (
            <li
              key={step.id}
              aria-current={isCurrent ? 'step' : undefined}
              className="flex min-w-0 items-center gap-2"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'grid size-6 shrink-0 place-items-center rounded-full text-caption font-semibold tabular-nums',
                  done && 'bg-brand text-brand-foreground',
                  isCurrent &&
                    'bg-brand-soft text-brand-soft-foreground ring-2 ring-brand-emphasis',
                  !done && !isCurrent && 'bg-muted text-muted-foreground',
                )}
              >
                {done ? <CheckIcon className="size-3.5" /> : index + 1}
              </span>
              <span
                className={cn(
                  'truncate text-sm',
                  isCurrent ? 'font-medium text-foreground' : 'text-muted-foreground',
                )}
              >
                {step.label}
                {done ? <span className="sr-only"> ({t('patterns.stepDone')})</span> : null}
              </span>
              {index < steps.length - 1 ? (
                <span
                  aria-hidden="true"
                  className={cn('h-px w-6 shrink-0', done ? 'bg-brand' : 'bg-border')}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
