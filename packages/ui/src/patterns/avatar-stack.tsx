import { useTranslation } from 'react-i18next';
import { cn } from '@videdoo/ui/lib/utils';
import { PersonAvatar, type Person } from './person-row';

/**
 * Up to `max` overlapping avatars and "+n" (spec §5). A screen reader hears the names once, as
 * text; the pictures are hidden from it.
 */
export function AvatarStack({
  people,
  max = 3,
  size = 'sm',
  className,
}: {
  people: Person[];
  max?: number;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  const { t } = useTranslation('common');
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  const names = people.map((person) => person.name).join(', ');
  return (
    <span data-slot="avatar-stack" className={cn('inline-flex items-center', className)}>
      <span className="sr-only">{names}</span>
      <span aria-hidden="true" className="inline-flex items-center -space-x-2">
        {shown.map((person) => (
          <PersonAvatar
            key={person.id ?? person.name}
            person={person}
            size={size}
            className="ring-2 ring-card"
          />
        ))}
        {rest > 0 ? (
          <span
            title={t('patterns.moreAvatars', { count: rest })}
            className={cn(
              'relative grid shrink-0 place-items-center rounded-full bg-muted text-caption font-medium text-muted-foreground ring-2 ring-card',
              size === 'xs' ? 'size-6' : size === 'md' ? 'size-10' : 'size-8',
            )}
          >
            +{rest}
          </span>
        ) : null}
      </span>
    </span>
  );
}
