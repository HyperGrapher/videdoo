import { Show } from '@clerk/tanstack-react-start';
import { useTranslation } from 'react-i18next';
import type { Language } from '@videdoo/i18n';
import { PublicShell } from '@videdoo/ui/app-shell';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { api } from '@videdoo/backend/api';
import { useConvexAuth, useMutation } from 'convex/react';
import { applyLanguage, isLanguage, languageOptions } from '~/lib/language';
import { RouterLink } from './router-link';

/** Frame for the public pages: landing, sign in and sign up. */
export function PublicFrame({ children }: { children: React.ReactNode }) {
  const { t, i18n } = useTranslation('common');
  const { isAuthenticated } = useConvexAuth();
  const updateSettings = useMutation(api.users.updateSettings);

  return (
    <PublicShell
      language={i18n.language}
      languages={languageOptions}
      onLanguageChange={(language) => {
        if (!isLanguage(language)) return;
        applyLanguage(language as Language);
        if (isAuthenticated) void updateSettings({ uiLanguage: language }).catch(() => undefined);
      }}
      linkComponent={RouterLink}
      homeHref={isAuthenticated ? '/home' : '/'}
      actions={
        <>
          <Show when="signed-out">
            <RouterLink href="/sign-in" className={buttonVariants({ variant: 'ghost' })}>
              {t('shell.signIn')}
            </RouterLink>
            <RouterLink href="/sign-up" className={buttonVariants()}>
              {t('shell.signUp')}
            </RouterLink>
          </Show>
          <Show when="signed-in">
            <RouterLink href="/home" className={buttonVariants()}>
              {t('landing.openApp')}
            </RouterLink>
          </Show>
        </>
      }
    >
      {children}
    </PublicShell>
  );
}
