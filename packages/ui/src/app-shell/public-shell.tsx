import { useTranslation } from 'react-i18next';
import { AccountMenu, type LanguageOption } from './account-menu';
import { Logo } from './logo';
import { PlainLink, type ShellLink } from './nav';

export interface PublicShellProps {
  language: string;
  languages: LanguageOption[];
  onLanguageChange: (language: string) => void;
  linkComponent?: ShellLink;
  /** Sign in / sign up buttons, or the link back to the app. */
  actions?: React.ReactNode;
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
  homeHref = '/',
  children,
}: PublicShellProps) {
  const { t } = useTranslation('common');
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
        <div className="flex items-center gap-2">
          {actions}
          <AccountMenu
            variant="preferences"
            language={language}
            languages={languages}
            onLanguageChange={onLanguageChange}
          />
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="px-3 pt-14 outline-none sm:px-4">
        {children}
      </main>
    </div>
  );
}
