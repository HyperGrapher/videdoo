import { Show } from '@clerk/tanstack-react-start';
import { useTranslation } from 'react-i18next';
import type { Language } from '@videdoo/i18n';
import { PublicShell } from '@videdoo/ui/app-shell';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { api } from '@videdoo/backend/api';
import { useConvexAuth, useMutation } from 'convex/react';
import { applyLanguage, isLanguage, languageOptions } from '~/lib/language';
import { RouterLink } from './router-link';

function PublicFooter() {
  const { t } = useTranslation('common');
  return (
    <footer className="border-t bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted-foreground">
        <span>{t('footer.copyright')}</span>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <li>{t('footer.terms')}</li>
          <li>{t('footer.privacy')}</li>
          <li>{t('footer.recordingNotice')}</li>
          <li>{t('footer.credits')}</li>
        </ul>
      </div>
    </footer>
  );
}

/** Frame for the public pages: landing, sign in and sign up. */
export function PublicFrame({
  children,
  fullWidth = false,
}: {
  children: React.ReactNode;
  /** Pages that draw their own bands (landing, become a teacher). */
  fullWidth?: boolean;
}) {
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
      fullWidth={fullWidth}
      links={[
        { href: '/teachers', label: t('shell.findTeacher') },
        { href: '/#how', label: t('shell.howItWorks') },
        { href: '/become-a-teacher', label: t('shell.becomeTeacher') },
      ]}
      footer={<PublicFooter />}
      homeHref={isAuthenticated ? '/home' : '/'}
      actions={
        <>
          <Show when="signed-out">
            <RouterLink href="/sign-in" className={buttonVariants({ variant: 'ghost' })}>
              {t('shell.logIn')}
            </RouterLink>
            <RouterLink href="/sign-up" className={buttonVariants()}>
              {t('shell.getStarted')}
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
