import { useEffect, useState } from 'react';
import { BellIcon, MessageCircleIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@videdoo/ui/lib/utils';
import { m, snappy } from '@videdoo/ui/motion';
import {
  AccountMenu,
  type AccountBalanceRow,
  type LanguageOption,
  type ShellUser,
} from './account-menu';
import { Logo } from './logo';
import { MobileMenu } from './mobile-menu';
import { CountBadge, MobileTabBar, PlainLink, TopTabs, type ShellLink } from './nav';
import type { ModeNav, ShellMode } from './nav-items';
import { PageLayout, containerClass, type PageLayoutName } from './page-layout';

export { CountBadge } from './nav';

export interface AppShellProps {
  mode: ShellMode;
  nav: ModeNav;
  /** The destination of this page; no tab is active when undefined. */
  activeNavId?: string;
  language: string;
  languages: LanguageOption[];
  onLanguageChange: (language: string) => void;
  /** Router-aware link for navigation; defaults to a plain anchor. */
  linkComponent?: ShellLink;
  /** The current mode's settings page (account menu). */
  settingsHref?: string;
  /** Teacher mode: where "View public profile" in the account menu leads. */
  profileHref?: string;
  user?: ShellUser;
  onSignOut?: () => void;
  /** Balance pill in the top bar (≥ 1024 px): the wallet in student mode. */
  balance?: React.ReactNode;
  /** Wallet (or Earnings) row with the balance in the account menu. */
  balanceRow?: AccountBalanceRow;
  /** Mode switch pill in the top bar (≥ 1024 px), phase D2. */
  modePill?: React.ReactNode;
  /** Mode rows in the account menu, phase D2. */
  modeMenuRows?: React.ReactNode;
  /** Mode switch card in the phone Menu sheet, phase D2. */
  modeMenuCard?: React.ReactNode;
  /** The mode has just changed: tabs cross-fade in and the mode chip scales in. */
  modeSwitched?: boolean;
  /** Messages page for this person; the top bar shows a link with an unread badge. */
  messagesHref?: string;
  messagesUnread?: number;
  /** The notifications bell (a menu); the plain button is shown when this is not given. */
  notifications?: React.ReactNode;
  /** Page layout (spec §3.3). */
  layout?: PageLayoutName;
  /** Dashboard layout: side panels for the right rail. No panels, no empty landmark. */
  rightRail?: React.ReactNode;
  /** The page: a stack of cards. */
  children: React.ReactNode;
}

export const iconButton =
  'inline-flex size-10 items-center justify-center rounded-full bg-muted text-foreground outline-none transition-[background-color,transform] duration-fast hover:bg-[color-mix(in_oklch,var(--muted),var(--foreground)_6%)] active:scale-[0.97] focus-visible:ring-3 focus-visible:ring-ring/50';

/** The top bar gets its shadow once the page has scrolled 4 px (spec §4.3). */
function useScrolled(threshold = 4): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > threshold);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [threshold]);
  return scrolled;
}

/** "Teach" or "Admin" next to the logo, so the mode is always visible (spec §6.1). */
export function ModeChip({ mode, animateIn = false }: { mode: ShellMode; animateIn?: boolean }) {
  const { t } = useTranslation('common');
  if (mode === 'student') return null;
  return (
    <m.span
      key={animateIn ? 'switched' : 'static'}
      initial={animateIn ? { scale: 0.6, opacity: 0 } : false}
      animate={{ scale: 1, opacity: 1 }}
      transition={snappy}
      data-testid="mode-chip"
      className="inline-flex h-6 items-center rounded-full bg-brand-soft px-2.5 text-caption text-brand-soft-foreground"
    >
      {mode === 'teacher' ? t('shell.modeTeach') : t('shell.modeAdmin')}
    </m.span>
  );
}

/**
 * The app shell (decision U3, spec §6): a fixed top bar with the logo and mode chip at the left,
 * icon tabs in the centre and the balance, Messages, the bell and the account menu at the right;
 * no sidebar. Phones get a compact top bar and a bottom tab bar with a Menu sheet.
 */
export function AppShell({
  mode,
  nav,
  activeNavId,
  language,
  languages,
  onLanguageChange,
  linkComponent: Link = PlainLink,
  settingsHref = '/app/settings',
  profileHref,
  user,
  onSignOut,
  balance,
  balanceRow,
  modePill,
  modeMenuRows,
  modeMenuCard,
  modeSwitched = false,
  messagesHref,
  messagesUnread = 0,
  notifications,
  layout = 'feed',
  rightRail,
  children,
}: AppShellProps) {
  const { t } = useTranslation('common');
  const [menuOpen, setMenuOpen] = useState(false);
  const scrolled = useScrolled();

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only z-[80] rounded-md bg-brand px-4 py-2 text-brand-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {t('shell.skipToContent')}
      </a>

      <header
        data-scrolled={scrolled || undefined}
        className="fixed inset-x-0 top-0 z-40 flex h-14 items-center gap-2 border-b bg-card px-3 transition-shadow duration-base sm:px-4 md:h-[60px] lg:px-6 data-scrolled:shadow-sm"
      >
        <div className="flex min-w-0 flex-1 basis-0 items-center gap-2">
          <Link
            href={nav.homeHref}
            aria-label="videdoo"
            className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Logo />
          </Link>
          <ModeChip mode={mode} animateIn={modeSwitched} />
        </div>

        <TopTabs
          tabs={nav.tabs}
          more={nav.more}
          activeId={activeNavId}
          linkComponent={Link}
          animateIn={modeSwitched}
        />

        <div className="flex flex-1 basis-0 items-center justify-end gap-2">
          {modePill ? <div className="hidden lg:flex">{modePill}</div> : null}
          {balance ? <div className="hidden lg:flex">{balance}</div> : null}
          {messagesHref ? (
            <Link
              href={messagesHref}
              className={cn(iconButton, 'relative hidden md:inline-flex')}
              aria-label={
                messagesUnread > 0
                  ? t('shell.messagesUnread', { count: messagesUnread })
                  : t('nav.messages')
              }
              aria-current={activeNavId === 'messages' ? 'page' : undefined}
              data-testid="messages-link"
            >
              <MessageCircleIcon aria-hidden="true" className="size-5" strokeWidth={1.75} />
              <CountBadge count={messagesUnread} />
            </Link>
          ) : null}
          {notifications ?? (
            <button type="button" className={iconButton} aria-label={t('shell.notifications')}>
              <BellIcon aria-hidden="true" className="size-5" strokeWidth={1.75} />
            </button>
          )}
          <AccountMenu
            language={language}
            languages={languages}
            onLanguageChange={onLanguageChange}
            settingsHref={settingsHref}
            profileHref={profileHref}
            onSignOut={onSignOut}
            user={user}
            balanceRow={balanceRow}
            modeSlot={modeMenuRows}
            linkComponent={Link}
          />
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="px-3 pt-[calc(3.5rem+1rem)] pb-[calc(5rem+env(safe-area-inset-bottom)+1rem)] outline-none sm:px-4 md:pt-[calc(60px+1.5rem)] md:pb-10 lg:px-6"
      >
        <div className={containerClass(layout)}>
          <PageLayout layout={layout} rail={rightRail}>
            {children}
          </PageLayout>
        </div>
      </main>

      <MobileTabBar
        items={nav.mobileTabs}
        activeId={activeNavId}
        linkComponent={Link}
        menuOpen={menuOpen}
        onOpenMenu={() => setMenuOpen(true)}
      />
      <MobileMenu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        user={user}
        shortcuts={nav.shortcuts}
        activeId={activeNavId}
        language={language}
        languages={languages}
        onLanguageChange={onLanguageChange}
        onSignOut={onSignOut}
        modeSlot={modeMenuCard}
        linkComponent={Link}
      />
    </div>
  );
}
