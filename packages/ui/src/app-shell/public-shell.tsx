import { MenuIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import { iconButton } from './app-shell';
import { PlainLink, type ShellLink } from './nav';

export interface PublicShellProps {
  language: string;
  languages: LanguageOption[];
  onLanguageChange: (language: string) => void;
  linkComponent?: ShellLink;
  /** Sign in / sign up buttons, or the link back to the app. */
  actions?: React.ReactNode;
  /** Top bar links (Find a teacher, How it works, Become a teacher). Already translated. */
  links?: { href: string; label: string }[];
  /** Page footer: terms, privacy, recording notice, the credits line. */
  footer?: React.ReactNode;
  /** Lets the page draw full-width bands (the landing page); the default pads the sides. */
  fullWidth?: boolean;
  /** Where the logo points: the landing page, or /home for signed-in people. */
  homeHref?: string;
  children: React.ReactNode;
}

/**
 * Frame for public pages (landing, sign in, sign up): the same top bar as the app shell,
 * without the left nav, rail or tab bar (plan/08, "Not in the shell").
 */
export function PublicShell({
  language,
  languages,
  onLanguageChange,
  linkComponent: Link = PlainLink,
  actions,
  links,
  footer,
  fullWidth = false,
  homeHref = '/',
  children,
}: PublicShellProps) {
  const { t } = useTranslation('common');
  const [menuOpen, setMenuOpen] = useState(false);
  const hasLinks = links !== undefined && links.length > 0;
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only z-[60] rounded-md bg-brand px-4 py-2 text-brand-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {t('shell.skipToContent')}
      </a>
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between gap-2 border-b bg-card px-3 sm:px-4">
        <Link
          href={homeHref}
          aria-label="videdoo"
          className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Logo />
        </Link>
        {links && links.length > 0 ? (
          <nav
            aria-label={t('shell.publicNav')}
            className="hidden flex-1 items-center gap-1 pl-4 md:flex"
          >
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        ) : null}
        <div className="flex items-center gap-2">
          {actions}
          {/* Phones have no room for the links: they open in a sheet. */}
          {hasLinks ? (
            <button
              type="button"
              className={cn(iconButton, 'md:hidden')}
              aria-label={t('nav.menu')}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
              data-testid="public-menu-button"
            >
              <MenuIcon aria-hidden="true" className="size-5" />
            </button>
          ) : null}
          <AccountMenu
            variant="preferences"
            language={language}
            languages={languages}
            onLanguageChange={onLanguageChange}
          />
        </div>
      </header>
      {hasLinks ? (
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetContent side="top" className="gap-0 pb-4" data-testid="public-menu">
            <SheetHeader className="px-4 pt-4 pb-2">
              <SheetTitle className="text-title">{t('nav.menu')}</SheetTitle>
              <SheetDescription className="sr-only">
                {t('shell.publicMenuDescription')}
              </SheetDescription>
            </SheetHeader>
            <nav aria-label={t('shell.publicNav')} className="flex flex-col gap-1 px-3">
              {links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex h-11 items-center rounded-lg px-3 text-base font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </SheetContent>
        </Sheet>
      ) : null}
      <main
        id="main-content"
        tabIndex={-1}
        className={cn('pt-14 outline-none', !fullWidth && 'px-3 sm:px-4')}
      >
        {children}
      </main>
      {footer}
    </div>
  );
}
