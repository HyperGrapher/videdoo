import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { convexRun } from './support/clerk-users';
import { authTest as test, chooseTheme, expect, signInAs } from './support/fixtures';

test.describe('wallet', () => {
  // A fresh account (and an empty wallet) for every test; the first sign-in recreates it.
  test.beforeEach(() => {
    convexRun('devTools:deleteUser', { clerkId: process.env['E2E_STUDENT_ID'] });
  });

  const balance = (page: Page) => page.getByTestId('wallet-balance');

  test('starts empty', async ({ page }) => {
    await signInAs(page, 'student', '/app/wallet');
    await expect(page.getByRole('heading', { level: 1, name: 'Wallet' })).toBeVisible();
    await expect(balance(page)).toHaveText('0 credits');
    await expect(page.getByTestId('wallet-history-empty')).toBeVisible();
    await expect(page.getByTestId('wallet-badge')).toHaveAccessibleName(
      'Wallet balance: 0 credits',
    );
  });

  test('top-up: pick a pack, pay in the simulated checkout, see the balance and the history', async ({
    page,
  }) => {
    await signInAs(page, 'student', '/app/wallet');
    await page.getByRole('link', { name: /^25 credits/ }).click();

    await expect(page).toHaveURL(/\/app\/wallet\/top-up\?credits=25/);
    await expect(page.getByText('This is a simulated payment')).toBeVisible();
    await expect(page.getByTestId('checkout-price')).toHaveText('€25');
    // On the checkout the "Wallet" section stays marked as the current one.
    await expect(
      page
        .getByRole('navigation', { name: 'Main navigation' })
        .getByRole('link', { name: 'Wallet' }),
    ).toHaveAttribute('aria-current', 'page');

    await page.getByRole('button', { name: 'Pay €25' }).click();

    await expect(page).toHaveURL(/\/app\/wallet\?added=25/);
    await expect(page.getByText('Added 25 credits to your wallet.')).toBeVisible();
    await expect(balance(page)).toHaveText('25 credits');
    await expect(page.getByTestId('wallet-balance-currency')).toHaveText('About €25');
    await expect(page.getByTestId('wallet-badge')).toHaveAccessibleName(
      'Wallet balance: 25 credits',
    );

    const history = page.getByTestId('wallet-history');
    await expect(history.getByRole('listitem')).toHaveCount(1);
    await expect(history).toContainText('Top-up');
    await expect(history).toContainText('+25 credits');

    // The balance is on the home page too.
    await page.goto('/app');
    await expect(balance(page)).toHaveText('25 credits');
  });

  test('a double click on Pay adds the credits once', async ({ page }) => {
    await signInAs(page, 'student', '/app/wallet/top-up?credits=10');
    await page.getByRole('button', { name: 'Pay €10' }).dblclick();
    await expect(page).toHaveURL(/\/app\/wallet\?added=10/);
    await expect(balance(page)).toHaveText('10 credits');
    await expect(page.getByTestId('wallet-history').getByRole('listitem')).toHaveCount(1);
  });

  test('amounts follow the display currency: 50 TRY = 1 credit', async ({ page }) => {
    await signInAs(page, 'student', '/app/settings');
    await page.getByLabel('Display currency').click();
    await page.getByRole('option', { name: 'TRY' }).click();
    await page
      .locator('form')
      .filter({ hasText: 'Display currency' })
      .getByRole('button', { name: 'Save changes' })
      .click();
    await expect(page.getByText('Saved').first()).toBeVisible();

    await page.goto('/app/wallet');
    await expect(page.getByRole('link', { name: /^10 credits.*₺\s?500/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /^100 credits.*₺\s?5,000/ })).toBeVisible();

    await page.getByRole('link', { name: /^25 credits/ }).click();
    await expect(page.getByTestId('checkout-price')).toHaveText(/₺\s?1,250/);
    await page.getByRole('button', { name: /^Pay ₺/ }).click();
    await expect(page.getByTestId('wallet-balance-currency')).toHaveText(/About ₺\s?1,250/);
  });

  test('an unknown pack in the address falls back to the first pack', async ({ page }) => {
    await signInAs(page, 'student', '/app/wallet/top-up?credits=7');
    await expect(page.getByTestId('checkout-price')).toHaveText('€10');
  });

  test('the wallet speaks Turkish', async ({ page }) => {
    await signInAs(page, 'student', '/app/settings');
    await page.getByLabel('Language', { exact: true }).first().click();
    await page.getByRole('option', { name: 'Türkçe' }).click();
    await page
      .locator('form')
      .filter({ hasText: 'Display currency' })
      .getByRole('button', { name: 'Save changes' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Ayarlar' })).toBeVisible();

    await page.goto('/app/wallet');
    await expect(page.getByRole('heading', { level: 1, name: 'Cüzdan' })).toBeVisible();
    await expect(balance(page)).toHaveText('0 kredi');
    await expect(page.getByText('Henüz işlem yok.')).toBeVisible();
  });

  test('the ledger still adds up after the top-ups above', async () => {
    const output = convexRun('ledger:verify', {});
    const report = JSON.parse(output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1)) as {
      unbalancedTransactions: string[];
      wrongBalances: unknown[];
      illegalNegatives: string[];
      totalCents: number;
    };
    expect(report.unbalancedTransactions).toEqual([]);
    expect(report.wrongBalances).toEqual([]);
    expect(report.illegalNegatives).toEqual([]);
    expect(report.totalCents).toBe(0);
  });

  test.describe('accessibility', () => {
    for (const path of ['/app/wallet', '/app/wallet/top-up?credits=25']) {
      for (const theme of ['Light', 'Dark'] as const) {
        test(`${path} has no axe violations in the ${theme} theme`, async ({ page }) => {
          await page.setViewportSize({ width: 1280, height: 800 });
          await signInAs(page, 'student', path);
          await expect(page.locator('main h1')).toBeVisible();
          await expect(page.getByTestId('wallet-badge')).toBeVisible();
          await chooseTheme(page, theme);
          const results = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
            .analyze();
          expect(
            results.violations.map(
              (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
            ),
          ).toEqual([]);
        });
      }
    }
  });
});
