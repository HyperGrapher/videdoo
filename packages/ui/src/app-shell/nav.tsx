import { LayoutGridIcon, MenuIcon, type LucideIcon } from 'lucide-react';
import type { AnchorHTMLAttributes, ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@videdoo/ui/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@videdoo/ui/components/ui/tooltip';
import { cn } from '@videdoo/ui/lib/utils';
import { enter, m, snappy, useSlidingIndicator } from '@videdoo/ui/motion';

export interface NavItem {
  id: string;
  /** Already translated. */
  label: string;
  /** Shorter label for the phone tab bar ("Find" for "Find teachers"). */
  shortLabel?: string;
  href: string;
  /** Other paths that belong to this destination (booking a teacher belongs to Find teachers). */
  alsoActiveOn?: string[];
  icon: LucideIcon;
  /** A count on the tab (requests to answer). 0 shows nothing. */
  badge?: number;
  /** What the count means, for screen readers ("3 requests to answer"). */
  badgeLabel?: string;
}

/** Link used for navigation. Apps pass a router-aware one; the default is a plain anchor. */
export type ShellLink = ComponentType<AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;

export const PlainLink: ShellLink = ({ children, ...props }) => <a {...props}>{children}</a>;

/** The little number on a top bar button or tab. Decorative: the control's name says the count. */
export function CountBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <m.span
      aria-hidden="true"
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={snappy}
      className={cn(
        'absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] leading-none font-semibold text-brand-foreground tabular ring-2 ring-card',
        className,
      )}
    >
      {count > 9 ? '9+' : count}
    </m.span>
  );
}

// The link is the pill (hover fill, focus ring); the indicator sits at the bottom of the list item.
const tabClass =
  'flex h-12 items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium text-muted-foreground outline-none transition-[color,background-color,transform] duration-fast hover:bg-muted hover:text-foreground active:scale-[0.97] focus-visible:ring-3 focus-visible:ring-ring/50 data-[active=true]:text-brand-emphasis data-[active=true]:hover:text-brand-emphasis md:w-16 md:px-0 xl:w-auto xl:min-w-24 xl:px-4';
const tabItemClass = 'relative flex h-full items-center px-1';

/** The bar in the server HTML and the first paint, until the measured one takes over. */
function StaticIndicator() {
  return (
    <span
      aria-hidden="true"
      className="absolute inset-x-1 bottom-0 h-[3px] rounded-t-full bg-brand-emphasis"
    />
  );
}

function TabIcon({ icon: Icon, badge }: { icon: LucideIcon; badge?: number }) {
  return (
    <span className="relative flex">
      <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
      <CountBadge count={badge ?? 0} />
    </span>
  );
}

interface TopTabsProps {
  tabs: NavItem[];
  more: NavItem[];
  activeId?: string;
  linkComponent?: ShellLink;
  /** The mode has just changed: the tabs fade in with a 4 px rise (spec §4.3, mode switch). */
  animateIn?: boolean;
}

/**
 * Facebook-style icon tabs in the centre of the top bar (spec §6.1): icon and label from 1280 px,
 * icon only with a tooltip from 768 px. The last item is More when the mode has more destinations.
 */
export function TopTabs({
  tabs,
  more,
  activeId,
  linkComponent: Link = PlainLink,
  animateIn = false,
}: TopTabsProps) {
  const { t } = useTranslation('common');
  const moreActive = more.some((item) => item.id === activeId);
  const {
    containerRef: navRef,
    indicator,
    measured,
  } = useSlidingIndicator(moreActive ? 'more' : activeId, { memoryKey: 'top-tabs' });
  return (
    <nav ref={navRef} aria-label={t('nav.primary')} className="relative hidden h-full md:block">
      <m.ul
        key={animateIn ? 'switched' : 'static'}
        initial={animateIn ? { opacity: 0, y: 4 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={enter}
        className="flex h-full items-stretch"
      >
        {tabs.map((item) => {
          const active = item.id === activeId;
          return (
            <li key={item.id} className={tabItemClass} data-indicator-current={active}>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Link
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      data-active={active}
                      data-testid={`tab-${item.id}`}
                      className={tabClass}
                    />
                  }
                >
                  <TabIcon icon={item.icon} badge={item.badge} />
                  <span className="sr-only xl:not-sr-only">{item.label}</span>
                  {item.badgeLabel ? <span className="sr-only">, {item.badgeLabel}</span> : null}
                </TooltipTrigger>
                <TooltipContent side="bottom" className="xl:hidden">
                  {item.label}
                </TooltipContent>
              </Tooltip>
              {active && !measured ? <StaticIndicator /> : null}
            </li>
          );
        })}
        {more.length > 0 ? (
          <li className={tabItemClass} data-indicator-current={moreActive}>
            <DropdownMenu>
              <DropdownMenuTrigger
                data-active={moreActive}
                data-testid="tab-more"
                className={tabClass}
              >
                <TabIcon icon={LayoutGridIcon} />
                <span className="sr-only xl:not-sr-only">{t('nav.more')}</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                {more.map((item) => (
                  <DropdownMenuItem
                    key={item.id}
                    render={
                      <Link
                        href={item.href}
                        aria-current={item.id === activeId ? 'page' : undefined}
                      />
                    }
                    nativeButton={false}
                    className={cn(item.id === activeId && 'text-brand-emphasis')}
                  >
                    <item.icon aria-hidden="true" strokeWidth={1.75} />
                    {item.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            {moreActive && !measured ? <StaticIndicator /> : null}
          </li>
        ) : null}
      </m.ul>
      {indicator}
    </nav>
  );
}

interface MobileTabBarProps {
  items: NavItem[];
  activeId?: string;
  linkComponent?: ShellLink;
  menuOpen: boolean;
  onOpenMenu: () => void;
}

/** Phone tab bar (< 768 px, spec §6.3): four destinations and Menu, above the safe-area inset. */
export function MobileTabBar({
  items,
  activeId,
  linkComponent: Link = PlainLink,
  menuOpen,
  onOpenMenu,
}: MobileTabBarProps) {
  const { t } = useTranslation('common');
  const cell =
    'group/mtab flex h-16 w-full flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50';
  const pill =
    'relative flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-fast';
  return (
    <nav
      aria-label={t('nav.mobile')}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid grid-cols-5">
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <li key={item.id}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(cell, active ? 'text-brand-emphasis' : 'text-muted-foreground')}
              >
                <span className={cn(pill, active && 'bg-brand-soft')}>
                  <TabIcon icon={item.icon} badge={item.badge} />
                </span>
                <span className="max-w-full truncate px-1">{item.shortLabel ?? item.label}</span>
                {item.badgeLabel ? <span className="sr-only">, {item.badgeLabel}</span> : null}
              </Link>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={onOpenMenu}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            data-testid="mobile-menu-button"
            className={cn(cell, menuOpen ? 'text-brand-emphasis' : 'text-muted-foreground')}
          >
            <span className={cn(pill, menuOpen && 'bg-brand-soft')}>
              <MenuIcon aria-hidden="true" className="size-5" strokeWidth={1.75} />
            </span>
            <span>{t('nav.menu')}</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}
