import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import { StarIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@videdoo/ui/lib/utils';

const STARS = [1, 2, 3, 4, 5] as const;

/** How much of star `star` (1–5) is filled for a rating: 0, 0.5 or 1. */
export function starFill(rating: number, star: number): 0 | 0.5 | 1 {
  const rounded = Math.round(rating * 2) / 2;
  if (rounded >= star) return 1;
  if (rounded >= star - 0.5) return 0.5;
  return 0;
}

function Star({ fill, className }: { fill: 0 | 0.5 | 1; className?: string }) {
  return (
    <span className={cn('relative inline-flex', className)}>
      <StarIcon className="size-full fill-muted stroke-muted-foreground/40" />
      {fill > 0 ? (
        <StarIcon
          className="absolute inset-0 size-full fill-warning stroke-warning"
          style={fill === 0.5 ? { clipPath: 'inset(0 50% 0 0)' } : undefined}
        />
      ) : null}
    </span>
  );
}

/** A rating out of 5, read only (spec §5). Read as "4.5 out of 5". */
export function RatingStars({
  value,
  size = 'sm',
  className,
}: {
  value: number;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const { t, i18n } = useTranslation('common');
  const text = t('patterns.rating', {
    value: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(value),
  });
  return (
    <span data-slot="rating-stars" className={cn('inline-flex items-center', className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="inline-flex gap-0.5">
        {STARS.map((star) => (
          <Star
            key={star}
            fill={starFill(value, star)}
            className={size === 'md' ? 'size-5' : 'size-4'}
          />
        ))}
      </span>
    </span>
  );
}

/**
 * Choosing a rating: a radio group of five stars. Arrow keys move and select, the pointer
 * previews the rating it would set.
 */
export function RatingInput({
  value,
  onValueChange,
  label,
  className,
}: {
  value: number | null;
  onValueChange: (value: number) => void;
  /** Accessible name of the group; defaults to "Rating". */
  label?: string;
  className?: string;
}) {
  const { t } = useTranslation('common');
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  return (
    <RadioGroup
      aria-label={label ?? t('patterns.ratingInput')}
      value={value ?? undefined}
      onValueChange={(next) => onValueChange(Number(next))}
      onPointerLeave={() => setHover(null)}
      data-slot="rating-input"
      className={cn('inline-flex gap-0.5', className)}
    >
      {STARS.map((star) => (
        <Radio.Root
          key={star}
          value={star}
          aria-label={t('patterns.stars', { count: star })}
          onPointerEnter={() => setHover(star)}
          className="grid size-9 place-items-center rounded-md outline-none transition-transform duration-instant focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-90"
        >
          <Star fill={shown >= star ? 1 : 0} className="size-6" />
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
