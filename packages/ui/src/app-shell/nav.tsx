import type { LucideIcon } from 'lucide-react';
import type { AnchorHTMLAttributes, ComponentType } from 'react';
import { cn } from '@videdoo/ui/lib/utils';

export interface NavItem {
  id: string;
  /** Already translated. */
  label: string;
  href: string;
  icon: LucideIcon;
  /** Shown in the phone tab bar (keep to five). */
  tab?: boolean;
}

/** Link used for navigation. Apps pass a router-aware one; the default is a plain anchor. */
export type ShellLink = ComponentType<AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;

export const PlainLink: ShellLink = ({ children, ...props }) => <a {...props}>{children}</a>;

interface NavListProps {
  items: NavItem[];
  activeId: string;
  /** `full`: icon plus label. `responsive`: label hidden visually below 1280 px (xl). */
  mode: 'full' | 'responsive';
  linkComponent?: ShellLink;
  onNavigate?: () => void;
}

export function NavList({
  items,
  activeId,
  mode,
  linkComponent: Link = PlainLink,
  onNavigate,
}: NavListProps) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map(({ id, label, href, icon: Icon }) => {
        const active = id === activeId;
        return (
          <li key={id}>
            <Link
              href={href}
              aria-current={active ? 'page' : undefined}
              onClick={onNavigate}
              className={cn(
                'flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium outline-none',
                'hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
                mode === 'responsive' && 'justify-center xl:justify-start',
                active && 'bg-brand-soft text-brand-soft-foreground hover:bg-brand-soft',
              )}
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              <span className={cn(mode === 'responsive' && 'sr-only xl:not-sr-only')}>{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
