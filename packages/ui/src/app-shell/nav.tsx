import type { LucideIcon } from 'lucide-react';
import { cn } from '@videdoo/ui/lib/utils';

export interface NavItem {
  id: string;
  /** Already translated. */
  label: string;
  href: string;
  icon: LucideIcon;
}

interface NavListProps {
  items: NavItem[];
  activeId: string;
  /** `icons`: label hidden visually (kept for screen readers). `full`: icon plus label. */
  mode: 'full' | 'responsive';
  onNavigate?: () => void;
}

/** The left nav list. `responsive` shows icons only below 1280 px (xl). */
export function NavList({ items, activeId, mode, onNavigate }: NavListProps) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map(({ id, label, href, icon: Icon }) => {
        const active = id === activeId;
        return (
          <li key={id}>
            <a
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
            </a>
          </li>
        );
      })}
    </ul>
  );
}
