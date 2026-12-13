import { ClerkProvider, useAuth } from '@clerk/tanstack-react-start';
import { enUS, trTR } from '@clerk/localizations';
import { shadcn } from '@clerk/ui/themes';
import { api } from '@videdoo/backend/api';
import { ConvexProviderWithClerk } from 'convex/react-clerk';
import { useConvexAuth, useMutation } from 'convex/react';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { createI18n, type Language } from '@videdoo/i18n';
import { Toaster } from '@videdoo/ui/components/ui/toast';
import { MotionProvider } from '@videdoo/ui/motion';
import { ThemeProvider, useTheme, type Theme } from '@videdoo/ui/theme';
import { i18n, isLanguage, readStoredLanguage, storeLanguage } from '~/lib/i18n';
import { applyLanguage } from '~/lib/language';
import { getConvexClient } from '~/lib/convex';
import { CurrentUserProvider, useCurrentUser } from './current-user';

/** Applies the language and theme saved on the account, once per signed-in user. */
function PreferencesSync() {
  const state = useCurrentUser();
  const { applyTheme } = useTheme();
  const appliedFor = useRef<string | null>(null);

  useEffect(() => {
    if (state.status !== 'ready' || appliedFor.current === state.user._id) return;
    appliedFor.current = state.user._id;
    if (state.user.theme) applyTheme(state.user.theme);
    if (isLanguage(state.user.uiLanguage) && state.user.uiLanguage !== i18n.language) {
      applyLanguage(state.user.uiLanguage);
    }
  }, [state, applyTheme]);

  return null;
}

/** Wraps ThemeProvider so a theme picked while signed in is saved on the account (decision U1). */
function ThemeWithAccount({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useConvexAuth();
  const updateSettings = useMutation(api.users.updateSettings);
  const save = useCallback(
    (theme: Theme) => {
      if (isAuthenticated) void updateSettings({ theme }).catch(() => undefined);
    },
    [isAuthenticated, updateSettings],
  );
  return (
    <ThemeProvider onChange={save}>
      <PreferencesSync />
      {children}
    </ThemeProvider>
  );
}

function ClerkWithLanguage({ children }: { children: React.ReactNode }) {
  const { i18n: instance } = useTranslation('common');
  const convex = getConvexClient();

  // Apply the language saved on this device after hydration, so server and client first render match.
  useEffect(() => {
    const stored = readStoredLanguage();
    // Also writes the cookie, so the next page load is rendered in this language on the server.
    if (stored && stored !== i18n.language) applyLanguage(stored);
    else if (stored) storeLanguage(stored);
  }, []);

  useEffect(() => {
    document.documentElement.lang = instance.language;
  }, [instance.language]);

  return (
    <ClerkProvider
      appearance={clerkAppearance}
      localization={instance.language === 'tr' ? trTR : enUS}
    >
      {convex ? (
        <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
          <CurrentUserProvider>
            <ThemeWithAccount>{children}</ThemeWithAccount>
          </CurrentUserProvider>
        </ConvexProviderWithClerk>
      ) : (
        <ThemeProvider>{children}</ThemeProvider>
      )}
    </ClerkProvider>
  );
}

/**
 * Clerk takes our shadcn tokens. The footer hint sits on the muted card background, where the muted
 * text color is just below 4.5:1, so it uses the normal text color (WCAG 2.2 AA).
 */
const clerkAppearance = {
  theme: shadcn,
  elements: { footerActionText: { color: 'var(--foreground)' } },
};

export function Providers({
  children,
  language,
}: {
  children: React.ReactNode;
  language: Language;
}) {
  // The server shares one process between requests, so each request gets its own instance in the
  // language of its cookie. The browser keeps one instance, started in that same language.
  const instance = useMemo(
    () => (typeof window === 'undefined' ? createI18n(language) : i18n),
    [language],
  );
  return (
    <I18nextProvider i18n={instance}>
      <MotionProvider>
        <ClerkWithLanguage>{children}</ClerkWithLanguage>
        <Toaster />
      </MotionProvider>
    </I18nextProvider>
  );
}
