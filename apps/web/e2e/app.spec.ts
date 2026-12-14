import type { Page } from '@playwright/test';
import { E2E_USERS, convexRun } from './support/clerk-users';
import { authTest as test, chooseTheme, expect, signInAs } from './support/fixtures';
import { noAxeViolations } from './support/axe';

/** /app/settings has two forms with a "Save changes" button; this picks the preferences one. */
const preferencesForm = (page: Page) =>
  page.locator('form').filter({ hasText: 'Display currency' });

test.describe('student', () => {
  // The tests change the account (language, currency, learning profile). Deleting it gives each test
  // a clean one: the first sign-in recreates it through users.syncMe.
  test.beforeEach(async () => {
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_STUDENT_ID'] });
  });

  test('signs in, lands on /app and sees the greeting and the nav; Settings shows the service status', async ({
    page,
  }) => {
    await signInAs(page, 'student');
    await expect(
      page.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening), / }),
    ).toBeVisible();
    // The backend check moved from the home page to Settings → About (design spec §8.1).
    await expect(page.getByTestId('health-result')).toHaveCount(0);
    // Top tabs (design spec §6.1): Settings, Wallet and Messages are not tabs any more.
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link')).toHaveText([
      'Home',
      'Find teachers',
      'Lessons',
      'My teachers',
      'Notebooks',
    ]);
    await expect(nav.getByRole('link', { name: 'Settings' })).toHaveCount(0);
    // Settings and Wallet are in the account menu.
    await page.getByRole('button', { name: 'Account menu' }).click();
    await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeVisible();
    await expect(page.getByTestId('account-balance-row')).toContainText('Wallet');
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page.getByTestId('settings-about').getByTestId('health-result')).toContainText(
      'Convex is reachable',
    );
  });

  test('has no teacher or admin access, enforced by the server', async ({ page }) => {
    await signInAs(page, 'student', '/teach');
    await expect(page.getByTestId('no-access')).toBeVisible();
    await page.goto('/admin');
    await expect(page.getByTestId('no-access')).toBeVisible();
    await expect(page.getByTestId('admin-server-check')).toHaveCount(0);
  });

  test('theme and language are saved on the account', async ({ page }) => {
    await signInAs(page, 'student');
    await chooseTheme(page, 'Dark');
    await expect(page.locator('html')).toHaveClass(/dark/);

    // A fresh browser profile: nothing in localStorage, the account supplies the choice.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await chooseTheme(page, 'Light');
  });

  test('settings: the currency choice persists across a reload', async ({ page }) => {
    await signInAs(page, 'student', '/app/settings');
    await page.getByLabel('Display currency').click();
    await page.getByRole('option', { name: 'TRY' }).click();
    await preferencesForm(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible();

    await page.reload();
    await expect(page.getByLabel('Display currency')).toContainText('TRY');
  });

  test('settings: language switch to Turkish is saved and translates the app', async ({ page }) => {
    await signInAs(page, 'student', '/app/settings');
    await page.getByLabel('Language', { exact: true }).first().click();
    await page.getByRole('option', { name: 'Türkçe' }).click();
    await preferencesForm(page).getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Ayarlar' })).toBeVisible();

    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Ayarlar' })).toBeVisible();
  });

  test('learning profile: add a language on the welcome page, then see it in settings', async ({
    page,
  }) => {
    await signInAs(page, 'student', '/app/welcome');
    // Three steps: languages, level, goals.
    await page.getByRole('button', { name: 'Add a language' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByLabel('Level')).toBeVisible();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Goals (optional)').fill('Pass the B2 exam');
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await expect(page.getByText('You are all set')).toBeVisible();
    await expect(page).toHaveURL(/\/app\/?$/);

    await page.goto('/app/settings');
    await expect(page.getByLabel('Goals (optional)')).toHaveValue('Pass the B2 exam');
  });

  test('learning profile can be skipped', async ({ page }) => {
    await signInAs(page, 'student', '/app/welcome');
    await page
      .getByRole('link', { name: 'Skip for now' })
      .or(page.getByRole('button', { name: 'Skip for now' }))
      .click();
    await expect(page).toHaveURL(/\/app\/?$/);
  });

  test('signing out returns to the landing page', async ({ page }) => {
    // A new session: signing out ends it, and the saved one is used by the other tests.
    await signInAs(page, 'student', '/app', { fresh: true });
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
  });

  test.describe('layout', () => {
    test('home has the side panels; a page without a rail has no empty landmark', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await signInAs(page, 'student');
      const rail = page.getByRole('complementary', { name: 'Side panels' });
      await expect(rail.getByRole('heading', { name: 'Wallet' })).toBeVisible();
      await expect(rail.getByRole('heading', { name: 'My teachers' })).toBeVisible();
      await page.goto('/app/settings');
      await expect(page.getByRole('main')).toBeVisible();
      await expect(page.getByRole('complementary')).toHaveCount(0);
    });

    test('a phone gets the bottom tab bar and the Menu sheet', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 800 });
      await signInAs(page, 'student');
      const bar = page.getByRole('navigation', { name: 'Main sections' });
      await expect(bar).toBeVisible();
      await expect(bar.getByRole('link')).toHaveText(['Home', 'Find', 'Lessons', 'Messages']);
      // No centre tabs and no messages icon in the phone top bar.
      await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
      await expect(page.getByTestId('messages-link')).toBeHidden();
      await bar.getByRole('button', { name: 'Menu' }).click();
      const menu = page.getByRole('dialog', { name: 'Menu' });
      await expect(menu.getByRole('link', { name: 'Wallet' })).toBeVisible();
      await menu.getByRole('link', { name: 'Settings' }).click();
      await expect(page).toHaveURL(/\/app\/settings/);
      await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveCount(0);
    });
  });

  test.describe('accessibility', () => {
    for (const path of ['/app', '/app/settings', '/app/welcome']) {
      for (const theme of ['Light', 'Dark'] as const) {
        test(`${path} has no axe violations in the ${theme} theme`, async ({ page }) => {
          await page.setViewportSize({ width: 1280, height: 800 });
          await signInAs(page, 'student', path);
          await expect(page.locator('main h1')).toBeVisible();
          await chooseTheme(page, theme);
          await noAxeViolations(page);
        });
      }
    }
  });
});

test.describe('admin', () => {
  test('the admin role is granted on the server and /admin then passes the server check', async ({
    page,
  }) => {
    // The account is created on the first sign-in (users.syncMe), then the role is granted.
    await signInAs(page, 'admin', '/admin');
    await expect(page.getByTestId('no-access')).toBeVisible();
    await convexRun('devTools:setRoles', {
      clerkId: process.env['E2E_ADMIN_ID'],
      roles: ['student', 'admin'],
    });
    await page.reload();
    await expect(page.getByTestId('admin-server-check')).toContainText(E2E_USERS.admin.first);
    await expect(page.getByTestId('no-access')).toHaveCount(0);
  });
});
