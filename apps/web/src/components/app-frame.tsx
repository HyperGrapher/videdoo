import { useClerk } from '@clerk/tanstack-react-start';
import { api } from '@videdoo/backend/api';
import { useMutation, useQuery } from 'convex/react';
import { useRouter, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { Language } from '@videdoo/i18n';
import type { Role } from '@videdoo/shared';
import { AppShell, navItemsFor } from '@videdoo/ui/app-shell';
import { applyLanguage, isLanguage, languageOptions } from '~/lib/language';
import { RouterLink } from './router-link';
import { RequireUser } from './guards';
import { NotificationsBell } from './notifications-bell';
import { WalletBadge } from './wallet-badge';

type FrameUser = Parameters<Parameters<typeof RequireUser>[0]['children']>[0];

/** Everything that needs the account to exist: unread messages, language sync, the nav. */
function FrameBody({
  area,
  contentWidth,
  user,
  children,
}: {
  area: Role;
  contentWidth?: 'narrow' | 'wide';
  user: FrameUser;
  children: (user: FrameUser) => React.ReactNode;
}) {
  const { t, i18n } = useTranslation('common');
  const { signOut } = useClerk();
  const updateSettings = useMutation(api.users.updateSettings);
  const messagesUnread = useQuery(api.messages.unreadCount) ?? 0;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();

  const items = navItemsFor(area, t);
  // The longest page link that is the path or a parent of it (/app/wallet/top-up is "Wallet").
  const active =
    items
      .filter((item) => !item.href.includes('#'))
      .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
      .sort((a, b) => b.href.length - a.href.length)[0]?.id ?? 'home';
  return (
    <AppShell
      contentWidth={contentWidth}
      messagesHref={
        area === 'admin' ? undefined : area === 'teacher' ? '/teach/messages' : '/app/messages'
      }
      messagesUnread={messagesUnread}
      notifications={<NotificationsBell />}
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
    >
      {children(user)}
    </AppShell>
  );
}

/**
 * The signed-in frame for /app, /teach and /admin: guards sign-in, picks the nav for the role,
 * and wires language, theme and sign-out to the account.
 */
export function AppFrame({
  area,
  contentWidth,
  children,
}: {
  area: Role;
  contentWidth?: 'narrow' | 'wide';
  children: (user: FrameUser) => React.ReactNode;
}) {
  return (
    <RequireUser>
      {(user) => (
        <FrameBody area={area} contentWidth={contentWidth} user={user}>
          {children}
        </FrameBody>
      )}
    </RequireUser>
  );
}
