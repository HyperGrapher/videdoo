import { StarIcon } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@videdoo/ui/lib/utils';

interface StarRatingProps {
  value: number | null;
  onChange: (stars: number) => void;
  /** Names the group for screen readers. */
  label: string;
  disabled?: boolean;
}

/** Five stars as a radio group: arrow keys move between them, each has its own name. */
export function StarRating({ value, onChange, label, disabled }: StarRatingProps) {
  const { t } = useTranslation('common');
  const name = useId();
  return (
    <fieldset className="flex items-center gap-1" disabled={disabled} data-testid="star-rating">
      <legend className="sr-only">{label}</legend>
      {[1, 2, 3, 4, 5].map((stars) => {
        const filled = value !== null && stars <= value;
        return (
          <label
            key={stars}
            className="relative flex size-8 cursor-pointer items-center justify-center rounded-md has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50"
          >
            <input
              type="radio"
              name={name}
              className="peer sr-only"
              checked={value === stars}
              onChange={() => onChange(stars)}
              aria-label={t('ratings.stars', { count: stars })}
              data-testid={`star-${stars}`}
            />
            <StarIcon
              aria-hidden
              className={cn('size-6 text-muted-foreground', filled && 'fill-primary text-primary')}
            />
          </label>
        );
      })}
    </fieldset>
  );
}

/** Read-only stars with the number as text (a reviewed teacher, a rating summary). */
export function Stars({ value, className }: { value: number; className?: string }) {
  const { t } = useTranslation('common');
  return (
    <span className={cn('inline-flex items-center gap-0.5', className)}>
      <span className="sr-only">
        {t('ratings.outOfFive', { value: value.toFixed(1).replace(/\.0$/, '') })}
      </span>
      {[1, 2, 3, 4, 5].map((stars) => (
        <StarIcon
          key={stars}
          aria-hidden
          className={cn(
            'size-4 text-muted-foreground',
            stars <= Math.round(value) && 'fill-primary text-primary',
          )}
        />
      ))}
    </span>
  );
}
