import { describe, expect, it, vi } from 'vitest';
import { buildTrayMenu, trayTooltip, type TrayMenuInput } from './tray';

const t = (key: string, options?: Record<string, unknown>) =>
  options ? `${key} ${JSON.stringify(options)}` : key;
const next = { lessonId: 'a', studentName: 'Ada', startsAt: 1_000, endsAt: 2_000 };
const input = (over: Partial<TrayMenuInput> = {}): TrayMenuInput => ({
  signedIn: true,
  next: null,
  t,
  formatTime: (ms) => `T${ms}`,
  ...over,
});
const actions = () => ({ open: vi.fn(), signOut: vi.fn(), quit: vi.fn() });

describe('buildTrayMenu', () => {
  it('shows the next lesson, sign out and quit when signed in', () => {
    const a = actions();
    const menu = buildTrayMenu(input({ next }), a);
    expect(menu.map((item) => item.label ?? item.type)).toEqual([
      'desktop.tray.open',
      'desktop.tray.next {"name":"Ada","time":"T1000"}',
      'separator',
      'desktop.tray.signOut',
      'desktop.tray.quit',
    ]);
    menu[0]!.click!();
    menu.at(-1)!.click!();
    expect(a.open).toHaveBeenCalledTimes(1);
    expect(a.quit).toHaveBeenCalledTimes(1);
    expect(menu[1]!.enabled).toBe(false);
  });

  it('says there are no lessons, and offers no sign out when signed out', () => {
    const noLesson = buildTrayMenu(input(), actions());
    expect(noLesson[1]!.label).toBe('desktop.tray.noLesson');
    const signedOut = buildTrayMenu(input({ signedIn: false }), actions());
    expect(signedOut[1]!.label).toBe('desktop.tray.signedOut');
    expect(signedOut.some((item) => item.label === 'desktop.tray.signOut')).toBe(false);
  });
});

describe('trayTooltip', () => {
  it('is the app name and the status line', () => {
    expect(trayTooltip(input({ next }))).toBe(
      'videdoo\ndesktop.tray.next {"name":"Ada","time":"T1000"}',
    );
  });

  it('shows a recording upload with its progress and deadline', () => {
    const menu = buildTrayMenu(
      input({ next, uploading: { count: 2, percent: 40, dueAt: 5_000 } }),
      actions(),
    );
    expect(menu.map((item) => item.label ?? item.type)).toContain(
      'desktop.tray.uploadingDue {"count":2,"percent":40,"time":"T5000"}',
    );
    const noDeadline = buildTrayMenu(
      input({ uploading: { count: 1, percent: 5, dueAt: null } }),
      actions(),
    );
    expect(noDeadline.map((item) => item.label)).toContain(
      'desktop.tray.uploading {"count":1,"percent":5}',
    );
  });

  it('puts the upload in the tooltip as well', () => {
    const tip = trayTooltip(input({ next, uploading: { count: 1, percent: 70, dueAt: null } }));
    expect(tip.split('\n')).toEqual([
      'videdoo',
      'desktop.tray.next {"name":"Ada","time":"T1000"}',
      'desktop.tray.uploading {"count":1,"percent":70}',
    ]);
  });
});
