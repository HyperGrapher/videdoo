import { useClerk } from '@clerk/tanstack-react-start';
import { api } from '@videdoo/backend/api';
import { useMutation, useQuery } from 'convex/react';
import { useMatches, useRouterState } from '@tanstack/react-router';
import { WalletIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Language } from '@videdoo/i18n';
import { formatCredits, type Role } from '@videdoo/shared';
import {
  AppShell,
  activeNavId,
  layoutFromContentWidth,
  navFor,
  type PageLayoutName,
} from '@videdoo/ui/app-shell';
import { applyLanguage, isLanguage, languageOptions } from '~/lib/language';
import { useMoney } from '~/lib/use-money';
import { RouterLink } from './router-link';
import { RequireUser } from './guards';
import { NotificationsBell } from './notifications-bell';
import { WalletBadge } from './wallet-badge';

type FrameUser = Parameters<Parameters<typeof RequireUser>[0]['children']>[0];

/** Teacher mode: requests waiting for an answer (the Requests tab badge) and the public profile link. */
function useTeacherNavData(enabled: boolean) {
  const lessons = useQuery(api.lessons.listTeaching, enabled ? {} : 'skip');
  const profile = useQuery(api.teachers.mine, enabled ? {} : 'skip');
  // Requests that run out are moved to `expired` by the server, so `requested` is the count to answer.
  const requestsCount = lessons?.filter((lesson) => lesson.status === 'requested').length ?? 0;
  return {
    requestsCount,
    publicProfileHref: profile?.visible ? `/teachers/${profile._id}` : undefined,
  };
}

/** The layout a route asks for in its `staticData`, the deepest match winning. */
function useRouteLayout(): PageLayoutName | undefined {
  const matches = useMatches();
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const layout = matches[index]?.staticData?.layout;
    if (layout) return layout;
  }
  return undefined;
}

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
  const money = useMoney();
  const updateSettings = useMutation(api.users.updateSettings);
  const messagesUnread = useQuery(api.messages.unreadCount) ?? 0;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const routeLayout = useRouteLayout();

  const mode = area;
  const isTeacher = user.roles.includes('teacher');
  const teacherData = useTeacherNavData(mode === 'teacher' && isTeacher);
  const showWallet = mode === 'student' && user.roles.includes('student');
  const wallet = useQuery(api.wallet.summary, showWallet ? {} : 'skip');

  const nav = navFor(mode, t, teacherData);
  const active = activeNavId(nav.all, pathname);

  return (
    <AppShell
      mode={mode}
      nav={nav}
      activeNavId={active}
      layout={routeLayout ?? layoutFromContentWidth(contentWidth)}
      messagesHref={
        mode === 'admin' ? undefined : mode === 'teacher' ? '/teach/messages' : '/app/messages'
      }
      messagesUnread={messagesUnread}
      notifications={<NotificationsBell />}
      language={i18n.language}
      languages={languageOptions}
      onLanguageChange={(language) => {
        if (!isLanguage(language)) return;
        applyLanguage(language as Language);
        void updateSettings({ uiLanguage: language }).catch(() => undefined);
      }}
      linkComponent={RouterLink}
      user={{ id: user._id, name: user.displayName, email: user.email }}
      onSignOut={() => void signOut({ redirectUrl: '/' })}
      balance={showWallet ? <WalletBadge active={active === 'wallet'} /> : undefined}
      balanceRow={
        showWallet
          ? {
              href: '/app/wallet',
              label: t('nav.wallet'),
              icon: WalletIcon,
              value: wallet ? formatCredits(wallet.balanceCents, money.locale) : undefined,
            }
          : undefined
      }
    >
      {children(user)}
    </AppShell>
  );
}

/**
 * The signed-in frame for /app, /teach and /admin: guards sign-in, picks the nav for the mode,
 * and wires language, theme and sign-out to the account. A route picks its page layout with
 * `staticData: { layout }`.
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
