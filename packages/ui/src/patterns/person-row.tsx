import { UserIcon } from 'lucide-react';
import { Avatar, AvatarBadge, AvatarFallback, AvatarImage } from '@videdoo/ui/components/ui/avatar';
import { avatarTint, initials } from '@videdoo/ui/lib/avatar';
import { cn } from '@videdoo/ui/lib/utils';

export interface Person {
  /** Stable id for the initials tint; falls back to the name. */
  id?: string;
  name: string;
  imageUrl?: string | null;
}

type AvatarSize = 'xs' | 'sm' | 'default' | 'md' | 'lg' | 'xl';

/** A person's photo, or initials on a tint that stays the same for that person. */
export function PersonAvatar({
  person,
  size = 'md',
  online,
  className,
}: {
  person: Person;
  size?: AvatarSize;
  /** Shows the green presence dot. */
  online?: boolean;
  className?: string;
}) {
  const letters = initials(person.name);
  return (
    <Avatar size={size} className={className}>
      {person.imageUrl ? <AvatarImage src={person.imageUrl} alt="" /> : null}
      <AvatarFallback className={letters ? avatarTint(person.id ?? person.name) : undefined}>
        {letters || <UserIcon aria-hidden="true" className="size-4" />}
      </AvatarFallback>
      {online ? <AvatarBadge className="bg-success" /> : null}
    </Avatar>
  );
}

/**
 * Avatar, name, a meta line and a trailing slot (badge, button, time). The name is the row's
 * text; wrap the row in a link where the whole row opens something.
 */
export function PersonRow({
  person,
  nameNode,
  meta,
  trailing,
  size = 'md',
  online,
  className,
}: {
  person: Person;
  /** Shown in place of the name's text, for a name that is a link or opens a preview. */
  nameNode?: React.ReactNode;
  meta?: React.ReactNode;
  trailing?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  online?: boolean;
  className?: string;
}) {
  return (
    <div data-slot="person-row" className={cn('flex min-w-0 items-center gap-3', className)}>
      <PersonAvatar person={person} size={size} online={online} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{nameNode ?? person.name}</span>
        {meta ? <span className="truncate text-small text-muted-foreground">{meta}</span> : null}
      </div>
      {trailing ? <div className="flex shrink-0 items-center gap-2">{trailing}</div> : null}
    </div>
  );
}
