// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { WalletIcon } from 'lucide-react';
import { createI18n } from '@videdoo/i18n';
import { ThemeProvider } from '@videdoo/ui/theme';
import { AccountMenu } from './account-menu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const languages = [
  { value: 'en', label: 'English' },
  { value: 'tr', label: 'Türkçe' },
];

afterEach(() => {
  document.body.innerHTML = '';
});

async function openMenu(node: React.ReactNode) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <I18nextProvider i18n={createI18n('en')}>
        <ThemeProvider>{node}</ThemeProvider>
      </I18nextProvider>,
    );
  });
  const trigger = container.querySelector('button')!;
  await act(async () => {
    trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  const menu = document.body.querySelector('[role=menu]');
  return { trigger, menu };
}

const names = (menu: Element | null, role: string) =>
  Array.from(menu?.querySelectorAll(`[role=${role}]`) ?? []).map((el) =>
    el.textContent?.replace(/\s+/g, ' ').trim(),
  );

describe('account menu (spec §6.2)', () => {
  it('shows the person, Wallet with the balance, Settings, Language, Theme and Sign out', async () => {
    const { trigger, menu } = await openMenu(
      <AccountMenu
        language="en"
        languages={languages}
        onLanguageChange={() => undefined}
        settingsHref="/app/settings"
        onSignOut={() => undefined}
        user={{ id: 'u1', name: 'Elif Yılmaz', email: 'elif@example.com' }}
        balanceRow={{ href: '/app/wallet', label: 'Wallet', value: '42', icon: WalletIcon }}
        modeSlot={<div data-testid="mode-slot" />}
      />,
    );
    expect(trigger.getAttribute('aria-label')).toBe('Account menu');
    expect(trigger.textContent).toBe('EY');
    expect(menu).not.toBeNull();
    expect(menu?.textContent).toContain('Elif Yılmaz');
    expect(menu?.textContent).toContain('elif@example.com');
    expect(menu?.querySelector('[data-testid=mode-slot]')).not.toBeNull();
    expect(names(menu, 'menuitem')).toEqual([
      'Wallet42',
      'Settings',
      'LanguageEnglish',
      'Sign out',
    ]);
    // Theme: a segmented control of three radio items, named for screen readers.
    expect(names(menu, 'menuitemradio')).toEqual(['Light', 'Dark', 'System']);
    expect(menu?.querySelector('[role=menuitem][href="/app/wallet"]')).not.toBeNull();
  });

  it('public pages: language and theme only, both as plain radio lists', async () => {
    const { trigger, menu } = await openMenu(
      <AccountMenu
        variant="preferences"
        language="tr"
        languages={languages}
        onLanguageChange={() => undefined}
      />,
    );
    expect(trigger.getAttribute('aria-label')).toBe('Language and theme');
    expect(names(menu, 'menuitem')).toEqual([]);
    expect(names(menu, 'menuitemradio')).toEqual(['English', 'Türkçe', 'Light', 'Dark', 'System']);
  });
});
