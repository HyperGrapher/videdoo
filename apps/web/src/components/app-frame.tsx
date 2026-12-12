import { useClerk } from '@clerk/tanstack-react-start';
import { api } from '@videdoo/backend/api';
import { useMutation } from 'convex/react';
import { useRouter, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { Language } from '@videdoo/i18n';
import type { Role } from '@videdoo/shared';
import { AppShell, navItemsFor } from '@videdoo/ui/app-shell';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { applyLanguage, isLanguage, languageOptions } from '~/lib/language';
import { RouterLink } from './router-link';
import { RequireUser } from './guards';
import { WalletBadge } from './wallet-badge';

function RailPlaceholders() {
  const { t } = useTranslation('common');
  return (
    <>
      {[1, 2].map((n) => (
        <Card key={n}>
          <CardHeader>
            <CardTitle>
              {t('hello.placeholderTitle')} {n}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {t('hello.placeholderBody')}
          </CardContent>
        </Card>
      ))}
    </>
  );
}

/**
 * The signed-in frame for /app, /teach and /admin: guards sign-in, picks the nav for the role,
 * and wires language, theme and sign-out to the account.
 */
export function AppFrame({
  area,
  children,
}: {
  area: Role;
  children: (user: Parameters<Parameters<typeof RequireUser>[0]['children']>[0]) => React.ReactNode;
}) {
  const { t, i18n } = useTranslation('common');
  const { signOut } = useClerk();
  const updateSettings = useMutation(api.users.updateSettings);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();

  return (
    <RequireUser>
      {(user) => {
        const items = navItemsFor(area, t);
        // The longest page link that is the path or a parent of it (/app/wallet/top-up is "Wallet").
        const active =
          items
            .filter((item) => !item.href.includes('#'))
            .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
            .sort((a, b) => b.href.length - a.href.length)[0]?.id ?? 'home';
        return (
          <AppShell
            navItems={items}
            activeNavId={active}
            language={i18n.language}
            languages={languageOptions}
            onLanguageChange={(language) => {
              if (!isLanguage(language)) return;
              applyLanguage(language as Language);
              void updateSettings({ uiLanguage: language }).catch(() => undefined);
            }}
            linkComponent={RouterLink}
            onSearch={(q) => {
              const query = q.trim();
              void router.navigate({
                href: query ? `/teachers?q=${encodeURIComponent(query)}` : '/teachers',
              });
            }}
            userName={user.displayName}
            onSignOut={() => void signOut({ redirectUrl: '/' })}
            topBarExtra={
              area === 'student' && user.roles.includes('student') ? <WalletBadge /> : undefined
            }
            rightRail={<RailPlaceholders />}
          >
            {children(user)}
          </AppShell>
        );
      }}
    </RequireUser>
  );
}
