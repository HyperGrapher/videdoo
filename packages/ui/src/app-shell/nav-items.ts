import {
  BadgeCheckIcon,
  BanknoteIcon,
  BookOpenIcon,
  CalendarIcon,
  HistoryIcon,
  FlagIcon,
  GraduationCapIcon,
  HomeIcon,
  InboxIcon,
  MegaphoneIcon,
  MessageCircleIcon,
  ReceiptTextIcon,
  SearchIcon,
  SettingsIcon,
  SlidersHorizontalIcon,
  StarIcon,
  TagIcon,
  UsersIcon,
  WalletIcon,
} from 'lucide-react';
import type { Role } from '@videdoo/shared';
import type { NavItem } from './nav';

type Translate = (key: string) => string;

/**
 * Sections per role (plan/08). Items without a page yet link to an anchor on the role's home page,
 * so no item leads to a missing route; they get real routes in later milestones.
 */
export function studentNavItems(t: Translate): NavItem[] {
  return [
    { id: 'home', label: t('nav.home'), href: '/app', icon: HomeIcon, tab: true },
    {
      id: 'find-teachers',
      label: t('nav.findTeachers'),
      href: '/teachers',
      icon: SearchIcon,
      tab: true,
    },
    {
      id: 'my-lessons',
      label: t('nav.myLessons'),
      href: '/app/lessons',
      icon: CalendarIcon,
      tab: true,
    },
    {
      id: 'my-teachers',
      label: t('nav.myTeachers'),
      href: '/app/teachers',
      icon: GraduationCapIcon,
    },
    { id: 'notebook', label: t('nav.notebook'), href: '/app/notebooks', icon: BookOpenIcon },
    {
      id: 'messages',
      label: t('nav.messages'),
      href: '/app/messages',
      icon: MessageCircleIcon,
      tab: true,
    },
    { id: 'wallet', label: t('nav.wallet'), href: '/app/wallet', icon: WalletIcon, tab: true },
    { id: 'settings', label: t('nav.settings'), href: '/app/settings', icon: SettingsIcon },
  ];
}

export function teacherNavItems(t: Translate): NavItem[] {
  return [
    { id: 'home', label: t('nav.home'), href: '/teach', icon: HomeIcon, tab: true },
    {
      id: 'requests',
      label: t('nav.requests'),
      href: '/teach/requests',
      icon: InboxIcon,
      tab: true,
    },
    {
      id: 'calendar',
      label: t('nav.availability'),
      href: '/teach/availability',
      icon: CalendarIcon,
      tab: true,
    },
    {
      id: 'lessons',
      label: t('nav.lessons'),
      href: '/teach/lessons',
      icon: BookOpenIcon,
      tab: true,
    },
    { id: 'students', label: t('nav.students'), href: '/teach/students', icon: GraduationCapIcon },
    {
      id: 'messages',
      label: t('nav.messages'),
      href: '/teach/messages',
      icon: MessageCircleIcon,
    },
    { id: 'pricing', label: t('nav.pricing'), href: '/teach/pricing', icon: TagIcon },
    { id: 'reviews', label: t('nav.reviews'), href: '/teach/reviews', icon: StarIcon },
    {
      id: 'earnings',
      label: t('nav.earnings'),
      href: '/teach/earnings',
      icon: WalletIcon,
      tab: true,
    },
    { id: 'settings', label: t('nav.settings'), href: '/app/settings', icon: SettingsIcon },
  ];
}

export function adminNavItems(t: Translate): NavItem[] {
  return [
    { id: 'home', label: t('nav.home'), href: '/admin', icon: HomeIcon, tab: true },
    {
      id: 'applications',
      label: t('nav.applications'),
      href: '/admin/applications',
      icon: BadgeCheckIcon,
      tab: true,
    },
    { id: 'lessons', label: t('nav.lessons'), href: '/admin/lessons', icon: BookOpenIcon },
    { id: 'issues', label: t('nav.issues'), href: '/admin/issues', icon: FlagIcon, tab: true },
    {
      id: 'payouts',
      label: t('nav.payouts'),
      href: '/admin/payouts',
      icon: BanknoteIcon,
      tab: true,
    },
    { id: 'ledger', label: t('nav.ledger'), href: '/admin/ledger', icon: ReceiptTextIcon },
    { id: 'reviews', label: t('nav.reviews'), href: '/admin/reviews', icon: StarIcon },
    { id: 'campaigns', label: t('nav.campaigns'), href: '/admin/campaigns', icon: MegaphoneIcon },
    { id: 'users', label: t('nav.users'), href: '/admin/users', icon: UsersIcon, tab: true },
    {
      id: 'platform',
      label: t('nav.platformSettings'),
      href: '/admin/settings',
      icon: SlidersHorizontalIcon,
    },
    { id: 'audit', label: t('nav.audit'), href: '/admin/audit', icon: HistoryIcon },
    { id: 'settings', label: t('nav.settings'), href: '/app/settings', icon: SettingsIcon },
  ];
}

const builders: Record<
  Exclude<Role, 'admin' | 'teacher'> | 'teacher' | 'admin',
  (t: Translate) => NavItem[]
> = {
  student: studentNavItems,
  teacher: teacherNavItems,
  admin: adminNavItems,
};

export function navItemsFor(role: Role, t: Translate): NavItem[] {
  return builders[role](t);
}
