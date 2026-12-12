import { useState } from 'react';
import { BellIcon, MenuIcon, MessageCircleIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@videdoo/ui/components/ui/sheet';
import { cn } from '@videdoo/ui/lib/utils';
import { AccountMenu, type LanguageOption } from './account-menu';
import { Logo } from './logo';
import { NavList, PlainLink, type NavItem, type ShellLink } from './nav';
import { SearchForm } from './search-form';

export interface AppShellProps {
  navItems: NavItem[];
  activeNavId: string;
  language: string;
  languages: LanguageOption[];
  onLanguageChange: (language: string) => void;
  onSearch?: (query: string) => void;
  /** Router-aware link for navigation; defaults to a plain anchor. */
  linkComponent?: ShellLink;
  /** Where the logo and Settings point; defaults follow the first nav item. */
  settingsHref?: string;
  userName?: string;
  onSignOut?: () => void;
  /** Extra item in the top bar before Messages, e.g. the wallet balance. */
  topBarExtra?: React.ReactNode;
  /** Messages page for this person; the top bar shows a link with an unread badge. */
  messagesHref?: string;
  messagesUnread?: number;
  /** The notifications bell (a menu); the plain button is shown when this is not given. */
  notifications?: React.ReactNode;
  /** Side panels for the right rail (hidden below 1280 px). No panels, no empty landmark. */
  rightRail?: React.ReactNode;
  /** 'narrow' (680 px) suits feeds and forms; 'wide' (1024 px) suits pages with their own columns. */
  contentWidth?: 'narrow' | 'wide';
  /** The page: a stack of cards. */
  children: React.ReactNode;
}

export const iconButton =
  'inline-flex size-9 items-center justify-center rounded-full bg-muted text-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50';

/** The little number on a top bar button. Decorative: the button's label says the count. */
export function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] leading-none font-semibold text-brand-foreground"
    >
      {count > 9 ? '9+' : count}
    </span>
  );
}

/**
 * Social-app style shell (decision U2), with our own look:
 * fixed top bar, left nav (280 px, icons only below 1280 px, drawer below 1024 px),
 * a centered feed column (max 680 px), a right rail (320 px, hidden below 1280 px),
 * and a bottom tab bar on phones.
 */
export function AppShell({
  navItems,
  activeNavId,
  language,
  languages,
  onLanguageChange,
  onSearch,
  linkComponent: Link = PlainLink,
  settingsHref = '/app/settings',
  userName,
  onSignOut,
  topBarExtra,
  messagesHref,
  messagesUnread = 0,
  notifications,
  rightRail,
  contentWidth = 'narrow',
  children,
}: AppShellProps) {
  const { t } = useTranslation('common');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const tabItems = navItems.filter((item) => item.tab).slice(0, 5);
  const homeHref = navItems[0]?.href ?? '/';

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only z-[60] rounded-md bg-brand px-4 py-2 text-brand-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {t('shell.skipToContent')}
      </a>

      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center gap-2 border-b bg-card px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 lg:w-60 xl:w-[17.5rem]">
          <Button
            variant="ghost"
            size="icon"
            className="hidden max-lg:md:inline-flex"
            aria-label={t('nav.open')}
            onClick={() => setDrawerOpen(true)}
          >
            <MenuIcon aria-hidden="true" />
          </Button>
          <Link
            href={homeHref}
            aria-label="videdoo"
            className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Logo />
          </Link>
        </div>
        <div className="flex min-w-0 flex-1 justify-center">
          <SearchForm onSearch={onSearch} />
        </div>
        <div className="flex items-center justify-end gap-2 lg:w-60 xl:w-[17.5rem]">
          {topBarExtra}
          {messagesHref ? (
            <Link
              href={messagesHref}
              className={cn(iconButton, 'relative hidden sm:inline-flex')}
              aria-label={
                messagesUnread > 0
                  ? t('shell.messagesUnread', { count: messagesUnread })
                  : t('nav.messages')
              }
              data-testid="messages-link"
            >
              <MessageCircleIcon aria-hidden="true" className="size-5" />
              <CountBadge count={messagesUnread} />
            </Link>
          ) : (
            <button
              type="button"
              className={cn(iconButton, 'hidden sm:inline-flex')}
              aria-label={t('nav.messages')}
            >
              <MessageCircleIcon aria-hidden="true" className="size-5" />
            </button>
          )}
          {notifications ?? (
            <button type="button" className={iconButton} aria-label={t('shell.notifications')}>
              <BellIcon aria-hidden="true" className="size-5" />
            </button>
          )}
          <AccountMenu
            language={language}
            languages={languages}
            onLanguageChange={onLanguageChange}
            settingsHref={settingsHref}
            onSignOut={onSignOut}
            userName={userName}
            linkComponent={Link}
          />
        </div>
      </header>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="left" className="w-72 max-w-[85vw]">
          <SheetHeader>
            <SheetTitle>videdoo</SheetTitle>
            <SheetDescription className="sr-only">{t('nav.primary')}</SheetDescription>
          </SheetHeader>
          <nav aria-label={t('nav.primary')} className="px-2">
            <NavList
              items={navItems}
              activeId={activeNavId}
              mode="full"
              linkComponent={Link}
              onNavigate={() => setDrawerOpen(false)}
            />
          </nav>
        </SheetContent>
      </Sheet>

      <div className="pt-14">
        <div
          className={cn(
            'grid lg:grid-cols-[4.5rem_minmax(0,1fr)]',
            rightRail
              ? 'xl:grid-cols-[17.5rem_minmax(0,1fr)_20rem]'
              : 'xl:grid-cols-[17.5rem_minmax(0,1fr)]',
          )}
        >
          <nav
            aria-label={t('nav.primary')}
            className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] overflow-y-auto p-2 lg:block"
          >
            <NavList
              items={navItems}
              activeId={activeNavId}
              mode="responsive"
              linkComponent={Link}
            />
          </nav>

          <main
            id="main-content"
            tabIndex={-1}
            className="min-w-0 px-3 py-4 pb-24 outline-none sm:px-4 md:pb-8"
          >
            <div
              className={cn(
                'mx-auto flex w-full flex-col gap-4',
                contentWidth === 'wide' ? 'max-w-5xl' : 'max-w-[680px]',
              )}
            >
              {children}
            </div>
          </main>

          {rightRail ? (
            <aside
              aria-label={t('shell.rightRail')}
              className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] overflow-y-auto p-4 xl:block"
            >
              <div className="flex flex-col gap-4">{rightRail}</div>
            </aside>
          ) : null}
        </div>
      </div>

      <nav
        aria-label={t('nav.mobile')}
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-card md:hidden"
      >
        <ul className="grid grid-cols-5">
          {tabItems.map(({ id, label, href, icon: Icon }) => (
            <li key={id}>
              <Link
                href={href}
                aria-current={id === activeNavId ? 'page' : undefined}
                className={cn(
                  'flex h-14 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-medium outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50',
                  id === activeNavId ? 'text-brand-soft-foreground' : 'text-muted-foreground',
                )}
              >
                <Icon aria-hidden="true" className="size-5" />
                <span className="max-w-full truncate px-1">{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
