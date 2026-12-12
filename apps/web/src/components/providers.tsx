import { ClerkProvider, useAuth } from '@clerk/tanstack-react-start';
import { enUS, trTR } from '@clerk/localizations';
import { shadcn } from '@clerk/ui/themes';
import { api } from '@videdoo/backend/api';
import { ConvexProviderWithClerk } from 'convex/react-clerk';
import { useConvexAuth, useMutation } from 'convex/react';
import { useCallback, useEffect, useRef } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { ThemeProvider, useTheme, type Theme } from '@videdoo/ui/theme';
import { i18n, isLanguage, readStoredLanguage } from '~/lib/i18n';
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
      void i18n.changeLanguage(state.user.uiLanguage);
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
    if (stored && stored !== i18n.language) void i18n.changeLanguage(stored);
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

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <ClerkWithLanguage>{children}</ClerkWithLanguage>
    </I18nextProvider>
  );
}
