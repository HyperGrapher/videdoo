import { describe, expect, it } from 'vitest';
import { activeNavId, navFor } from './nav-items';

// Returns the key, with the count when there is one, so the tests read the structure.
const t = ((key: string, options?: { count: number }) =>
  options ? `${key}:${options.count}` : key) as Parameters<typeof navFor>[1];

const ids = (items: { id: string }[]) => items.map((item) => item.id);

describe('navigation per mode (spec §6.1, §6.3)', () => {
  it('student: five tabs, no More, phone tabs with Messages, and Wallet and Settings only in menus', () => {
    const nav = navFor('student', t);
    expect(ids(nav.tabs)).toEqual(['home', 'find-teachers', 'lessons', 'my-teachers', 'notebooks']);
    expect(nav.more).toEqual([]);
    expect(ids(nav.mobileTabs)).toEqual(['home', 'find-teachers', 'lessons', 'messages']);
    expect(ids(nav.shortcuts)).toEqual(['my-teachers', 'notebooks', 'wallet', 'settings']);
    for (const removed of ['wallet', 'settings', 'messages']) {
      expect(ids(nav.tabs)).not.toContain(removed);
    }
    expect(nav.tabs.find((item) => item.id === 'find-teachers')?.shortLabel).toBe('nav.find');
    expect(nav.homeHref).toBe('/app');
  });

  it('teacher: five tabs with the requests badge, and More with pricing, earnings, reviews, profile', () => {
    const nav = navFor('teacher', t, { requestsCount: 3, publicProfileHref: '/teachers/p1' });
    expect(ids(nav.tabs)).toEqual(['dashboard', 'requests', 'lessons', 'calendar', 'students']);
    const requests = nav.tabs[1]!;
    expect(requests.badge).toBe(3);
    expect(requests.badgeLabel).toBe('nav.requestsWaiting:3');
    expect(nav.tabs.find((item) => item.id === 'calendar')?.href).toBe('/teach/availability');
    expect(ids(nav.more)).toEqual(['pricing', 'earnings', 'reviews', 'public-profile']);
    expect(nav.more.at(-1)?.href).toBe('/teachers/p1');
    expect(ids(nav.mobileTabs)).toEqual(['dashboard', 'requests', 'lessons', 'messages']);
    expect(ids(nav.shortcuts)).toEqual([
      'calendar',
      'students',
      'pricing',
      'earnings',
      'reviews',
      'public-profile',
      'settings',
    ]);
  });

  it('teacher without requests or a visible profile: no badge, no profile link', () => {
    const nav = navFor('teacher', t);
    expect(nav.tabs[1]?.badge).toBe(0);
    expect(nav.tabs[1]?.badgeLabel).toBeUndefined();
    expect(ids(nav.more)).toEqual(['pricing', 'earnings', 'reviews']);
  });

  it('admin: five tabs and the rest in More', () => {
    const nav = navFor('admin', t);
    expect(ids(nav.tabs)).toEqual(['overview', 'applications', 'issues', 'payouts', 'users']);
    expect(ids(nav.more)).toEqual([
      'lessons',
      'ledger',
      'reviews',
      'campaigns',
      'platform',
      'audit',
    ]);
    expect(ids(nav.mobileTabs)).toEqual(['overview', 'applications', 'issues', 'users']);
    expect(ids(nav.shortcuts)).toContain('payouts');
  });

  it('never more than five tabs or four phone tabs', () => {
    for (const mode of ['student', 'teacher', 'admin'] as const) {
      const nav = navFor(mode, t, { publicProfileHref: '/teachers/x' });
      expect(nav.tabs.length).toBeLessThanOrEqual(5);
      expect(nav.mobileTabs).toHaveLength(4);
    }
  });
});

describe('activeNavId', () => {
  const student = navFor('student', t).all;
  const teacher = navFor('teacher', t, { publicProfileHref: '/teachers/p1' }).all;

  it('picks the longest matching destination', () => {
    expect(activeNavId(student, '/app')).toBe('home');
    expect(activeNavId(student, '/app/')).toBe('home');
    expect(activeNavId(student, '/app/wallet/top-up')).toBe('wallet');
    expect(activeNavId(student, '/app/notebooks/abc')).toBe('notebooks');
    expect(activeNavId(student, '/teachers/abc')).toBe('find-teachers');
    expect(activeNavId(student, '/app/book/abc')).toBe('find-teachers');
    expect(activeNavId(teacher, '/teach')).toBe('dashboard');
    expect(activeNavId(teacher, '/teach/students/s1')).toBe('students');
    expect(activeNavId(teacher, '/teachers/p1')).toBe('public-profile');
  });

  it('is undefined on pages that are not a destination of the mode', () => {
    expect(activeNavId(teacher, '/teachers')).toBeUndefined();
    expect(activeNavId(student, '/teach/apply')).toBeUndefined();
  });
});
