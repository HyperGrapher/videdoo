import { useClerk, useUser } from '@clerk/tanstack-react-start';
import { api } from '@videdoo/backend/api';
import { useMutation, useQuery } from 'convex/react';
import { useMatches, useRouterState } from '@tanstack/react-router';
import { BanknoteIcon, WalletIcon } from 'lucide-react';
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
import { BrowserUploads } from '~/components/browser-uploads';
import { ZoneOverrideContext } from '~/lib/zone-override';
import {
  ModeMenuCard,
  ModeMenuRows,
  ModePill,
  useApprovedToast,
  useModeMemory,
  useOtherModeDot,
} from './mode-switch';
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
    photoUrl: profile?.photoUrl ?? undefined,
    timeZone: profile?.timeZone,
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
/** Each mode's settings page (spec §7.1): teachers have their own, admins use the learning one. */
const settingsHrefFor: Record<Role, string> = {
  student: '/app/settings',
  teacher: '/teach/settings',
  admin: '/app/settings',
};

function FrameBody({
  area,
  contentWidth,
  rememberMode,
  user,
  children,
}: {
  area: Role;
  contentWidth?: 'narrow' | 'wide';
  rememberMode: boolean;
  user: FrameUser;
  children: (user: FrameUser) => React.ReactNode;
}) {
  const { t, i18n } = useTranslation('common');
  const { signOut } = useClerk();
  const { user: clerkUser } = useUser();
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
  const showEarnings = mode === 'teacher' && isTeacher;
  const earnings = useQuery(api.payouts.mine, showEarnings ? {} : 'skip');
  const application = useQuery(
    api.teacherApplications.mine,
    !isTeacher && user.roles.includes('student') ? {} : 'skip',
  );
  const applicationStatus = application?.application?.status ?? null;

  // A person without the teacher role on a /teach URL sees the role gate, not a mode change.
  const modeSwitched = useModeMemory(mode, rememberMode && (mode !== 'teacher' || isTeacher));
  useApprovedToast(mode, user.roles);
  const dot = useOtherModeDot(mode, user.roles);

  const settingsHref = isTeacher ? settingsHrefFor[mode] : '/app/settings';
  const nav = navFor(mode, t, { ...teacherData, settingsHref });
  const active = activeNavId(nav.all, pathname);
  const modeProps = { mode, roles: user.roles, applicationStatus, dot };

  return (
    <ZoneOverrideContext.Provider
      value={mode === 'teacher' ? (teacherData.timeZone ?? null) : null}
    >
      <AppShell
        mode={mode}
        nav={nav}
        activeNavId={active}
        settingsHref={settingsHref}
        modeSwitched={modeSwitched}
        modePill={isTeacher ? <ModePill mode={mode} dot={dot} /> : undefined}
        modeMenuRows={<ModeMenuRows {...modeProps} />}
        modeMenuCard={<ModeMenuCard {...modeProps} />}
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
        profileHref={mode === 'teacher' ? teacherData.publicProfileHref : undefined}
        user={{
          id: user._id,
          name: user.displayName,
          email: user.email,
          // Teaching shows the profile photo students see; otherwise the account's own picture.
          avatarUrl:
            (mode === 'teacher' ? teacherData.photoUrl : undefined) ??
            (clerkUser?.hasImage ? clerkUser.imageUrl : undefined),
        }}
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
            : showEarnings
              ? {
                  href: '/teach/earnings',
                  label: t('nav.earnings'),
                  icon: BanknoteIcon,
                  value: earnings ? formatCredits(earnings.balanceCents, money.locale) : undefined,
                }
              : undefined
        }
      >
        {children(user)}
        {mode === 'teacher' && isTeacher ? <BrowserUploads /> : null}
      </AppShell>
    </ZoneOverrideContext.Provider>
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
  rememberMode = true,
  children,
}: {
  area: Role;
  contentWidth?: 'narrow' | 'wide';
  /** Off for shared pages (search, profiles) that show the last mode without being part of it. */
  rememberMode?: boolean;
  children: (user: FrameUser) => React.ReactNode;
}) {
  return (
    <RequireUser>
      {(user) => (
        <FrameBody area={area} contentWidth={contentWidth} rememberMode={rememberMode} user={user}>
          {children}
        </FrameBody>
      )}
    </RequireUser>
  );
}
