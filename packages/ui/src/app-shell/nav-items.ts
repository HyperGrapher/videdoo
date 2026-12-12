import {
  BookOpenIcon,
  CalendarIcon,
  GraduationCapIcon,
  HomeIcon,
  MessageCircleIcon,
  SearchIcon,
  SettingsIcon,
  WalletIcon,
} from 'lucide-react';
import type { NavItem } from './nav';

type Translate = (key: string) => string;

/**
 * Student sections from plan/08, as placeholders until the pages exist.
 * Links point at in-page anchors for now so no item leads to a missing route.
 */
export function studentNavItems(t: Translate): NavItem[] {
  return [
    { id: 'home', label: t('nav.home'), href: '/', icon: HomeIcon },
    {
      id: 'find-teachers',
      label: t('nav.findTeachers'),
      href: '/#find-teachers',
      icon: SearchIcon,
    },
    { id: 'my-lessons', label: t('nav.myLessons'), href: '/#my-lessons', icon: CalendarIcon },
    {
      id: 'my-teachers',
      label: t('nav.myTeachers'),
      href: '/#my-teachers',
      icon: GraduationCapIcon,
    },
    { id: 'notebook', label: t('nav.notebook'), href: '/#notebook', icon: BookOpenIcon },
    { id: 'messages', label: t('nav.messages'), href: '/#messages', icon: MessageCircleIcon },
    { id: 'wallet', label: t('nav.wallet'), href: '/#wallet', icon: WalletIcon },
    { id: 'settings', label: t('nav.settings'), href: '/#settings', icon: SettingsIcon },
  ];
}
