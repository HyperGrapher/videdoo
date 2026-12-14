import {
  BadgeCheckIcon,
  BanknoteIcon,
  BookOpenIcon,
  CalendarDaysIcon,
  CalendarIcon,
  FlagIcon,
  GraduationCapIcon,
  HistoryIcon,
  HomeIcon,
  InboxIcon,
  LayoutDashboardIcon,
  MegaphoneIcon,
  MessageCircleIcon,
  NotebookPenIcon,
  ReceiptTextIcon,
  SearchIcon,
  SettingsIcon,
  SlidersHorizontalIcon,
  StarIcon,
  TagIcon,
  UserRoundIcon,
  UsersIcon,
  WalletIcon,
} from 'lucide-react';
import type { NavItem } from './nav';

/** The shell's mode comes from the route: /app is student, /teach is teacher, /admin is admin (spec §7.1). */
export type ShellMode = 'student' | 'teacher' | 'admin';

// i18next's TFunction is overloaded; this is the one signature the nav needs.
interface Translate {
  (key: string): string;
  (key: string, options: { count: number }): string;
}

export interface ModeNav {
  /** Where the logo points. */
  homeHref: string;
  /** Centre tabs of the top bar (≥ 768 px), at most five. */
  tabs: NavItem[];
  /** The More menu at the end of the tabs; empty when the mode has none. */
  more: NavItem[];
  /** Phone tab bar (< 768 px): four items; the fifth slot is the Menu button. */
  mobileTabs: NavItem[];
  /** The phone Menu sheet's shortcut grid: every destination that isn't a phone tab. */
  shortcuts: NavItem[];
  /** Every destination, for finding the active one. */
  all: NavItem[];
}

export interface ModeNavOptions {
  /** Teacher mode: booking requests to answer (badge on Requests). */
  requestsCount?: number;
  /** Teacher mode: the teacher's public profile, shown in More once the profile exists. */
  publicProfileHref?: string;
  /** The settings page of this mode. */
  settingsHref?: string;
}

function studentNav(t: Translate, options: ModeNavOptions): ModeNav {
  const home: NavItem = { id: 'home', label: t('nav.home'), href: '/app', icon: HomeIcon };
  const find: NavItem = {
    id: 'find-teachers',
    label: t('nav.findTeachers'),
    shortLabel: t('nav.find'),
    href: '/teachers',
    alsoActiveOn: ['/app/book'],
    icon: SearchIcon,
  };
  const lessons: NavItem = {
    id: 'lessons',
    label: t('nav.lessons'),
    href: '/app/lessons',
    icon: CalendarIcon,
  };
  const myTeachers: NavItem = {
    id: 'my-teachers',
    label: t('nav.myTeachers'),
    href: '/app/teachers',
    icon: GraduationCapIcon,
  };
  const notebooks: NavItem = {
    id: 'notebooks',
    label: t('nav.notebooks'),
    href: '/app/notebooks',
    icon: NotebookPenIcon,
  };
  const messages: NavItem = {
    id: 'messages',
    label: t('nav.messages'),
    href: '/app/messages',
    icon: MessageCircleIcon,
  };
  const wallet: NavItem = {
    id: 'wallet',
    label: t('nav.wallet'),
    href: '/app/wallet',
    icon: WalletIcon,
  };
  const settings: NavItem = {
    id: 'settings',
    label: t('nav.settings'),
    href: options.settingsHref ?? '/app/settings',
    icon: SettingsIcon,
  };
  return {
    homeHref: '/app',
    tabs: [home, find, lessons, myTeachers, notebooks],
    more: [],
    mobileTabs: [home, find, lessons, messages],
    shortcuts: [myTeachers, notebooks, wallet, settings],
    all: [home, find, lessons, myTeachers, notebooks, messages, wallet, settings],
  };
}

function teacherNav(t: Translate, options: ModeNavOptions): ModeNav {
  const dashboard: NavItem = {
    id: 'dashboard',
    label: t('nav.dashboard'),
    href: '/teach',
    icon: LayoutDashboardIcon,
  };
  const requests: NavItem = {
    id: 'requests',
    label: t('nav.requests'),
    href: '/teach/requests',
    icon: InboxIcon,
    badge: options.requestsCount ?? 0,
    badgeLabel: options.requestsCount
      ? t('nav.requestsWaiting', { count: options.requestsCount })
      : undefined,
  };
  const lessons: NavItem = {
    id: 'lessons',
    label: t('nav.lessons'),
    href: '/teach/lessons',
    icon: BookOpenIcon,
  };
  const calendar: NavItem = {
    id: 'calendar',
    label: t('nav.calendar'),
    href: '/teach/availability',
    icon: CalendarDaysIcon,
  };
  const students: NavItem = {
    id: 'students',
    label: t('nav.students'),
    href: '/teach/students',
    icon: UsersIcon,
  };
  const pricing: NavItem = {
    id: 'pricing',
    label: t('nav.pricing'),
    href: '/teach/pricing',
    icon: TagIcon,
  };
  const earnings: NavItem = {
    id: 'earnings',
    label: t('nav.earnings'),
    href: '/teach/earnings',
    icon: WalletIcon,
  };
  const reviews: NavItem = {
    id: 'reviews',
    label: t('nav.reviews'),
    href: '/teach/reviews',
    icon: StarIcon,
  };
  const profile: NavItem[] = options.publicProfileHref
    ? [
        {
          id: 'public-profile',
          label: t('nav.publicProfile'),
          href: options.publicProfileHref,
          icon: UserRoundIcon,
        },
      ]
    : [];
  const messages: NavItem = {
    id: 'messages',
    label: t('nav.messages'),
    href: '/teach/messages',
    icon: MessageCircleIcon,
  };
  // /teach/settings arrives with the mode switcher (phase D2); until then teachers use /app/settings.
  const settings: NavItem = {
    id: 'settings',
    label: t('nav.settings'),
    href: options.settingsHref ?? '/app/settings',
    icon: SettingsIcon,
  };
  return {
    homeHref: '/teach',
    tabs: [dashboard, requests, lessons, calendar, students],
    more: [pricing, earnings, reviews, ...profile],
    mobileTabs: [dashboard, requests, lessons, messages],
    shortcuts: [calendar, students, pricing, earnings, reviews, ...profile, settings],
    all: [
      dashboard,
      requests,
      lessons,
      calendar,
      students,
      pricing,
      earnings,
      reviews,
      ...profile,
      messages,
      settings,
    ],
  };
}

function adminNav(t: Translate, options: ModeNavOptions): ModeNav {
  const overview: NavItem = {
    id: 'overview',
    label: t('nav.overview'),
    href: '/admin',
    icon: LayoutDashboardIcon,
  };
  const applications: NavItem = {
    id: 'applications',
    label: t('nav.applications'),
    href: '/admin/applications',
    icon: BadgeCheckIcon,
  };
  const issues: NavItem = {
    id: 'issues',
    label: t('nav.issues'),
    href: '/admin/issues',
    icon: FlagIcon,
  };
  const payouts: NavItem = {
    id: 'payouts',
    label: t('nav.payouts'),
    href: '/admin/payouts',
    icon: BanknoteIcon,
  };
  const users: NavItem = {
    id: 'users',
    label: t('nav.users'),
    href: '/admin/users',
    icon: UsersIcon,
  };
  const more: NavItem[] = [
    { id: 'lessons', label: t('nav.lessons'), href: '/admin/lessons', icon: BookOpenIcon },
    { id: 'ledger', label: t('nav.ledger'), href: '/admin/ledger', icon: ReceiptTextIcon },
    { id: 'reviews', label: t('nav.reviews'), href: '/admin/reviews', icon: StarIcon },
    { id: 'campaigns', label: t('nav.campaigns'), href: '/admin/campaigns', icon: MegaphoneIcon },
    {
      id: 'platform',
      label: t('nav.platformSettings'),
      href: '/admin/settings',
      icon: SlidersHorizontalIcon,
    },
    { id: 'audit', label: t('nav.audit'), href: '/admin/audit', icon: HistoryIcon },
  ];
  const settings: NavItem = {
    id: 'settings',
    label: t('nav.settings'),
    href: options.settingsHref ?? '/app/settings',
    icon: SettingsIcon,
  };
  return {
    homeHref: '/admin',
    tabs: [overview, applications, issues, payouts, users],
    more,
    mobileTabs: [overview, applications, issues, users],
    shortcuts: [payouts, ...more, settings],
    all: [overview, applications, issues, payouts, users, ...more, settings],
  };
}

const builders: Record<ShellMode, (t: Translate, options: ModeNavOptions) => ModeNav> = {
  student: studentNav,
  teacher: teacherNav,
  admin: adminNav,
};

/** The navigation of a mode (spec §6.1 and §6.3). */
export function navFor(mode: ShellMode, t: Translate, options: ModeNavOptions = {}): ModeNav {
  return builders[mode](t, options);
}

/**
 * The destination the path belongs to: the longest href that is the path or a parent of it
 * (/app/wallet/top-up is "Wallet"). Undefined when the page isn't a destination of this mode
 * (for example /teachers/:id in teacher mode).
 */
export function activeNavId(items: NavItem[], pathname: string): string | undefined {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const under = (href: string) => path === href || path.startsWith(`${href}/`);
  return items
    .flatMap((item) =>
      [item.href, ...(item.alsoActiveOn ?? [])]
        .filter(under)
        .map((href) => ({ id: item.id, length: href.length })),
    )
    .sort((a, b) => b.length - a.length)[0]?.id;
}
