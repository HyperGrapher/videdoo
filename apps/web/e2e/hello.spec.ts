import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function chooseTheme(page: Page, name: 'Light' | 'Dark' | 'System') {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitemradio', { name }).click();
}

test('hello page shows the Convex health.ping result', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome to videdoo' })).toBeVisible();
  await expect(page.getByTestId('health-result')).toHaveText('Convex is reachable');
});

test('theme: System by default, switching to Dark sets the class and survives a reload', async ({
  page,
}) => {
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).not.toHaveClass(/dark/);

  await chooseTheme(page, 'Dark');
  await expect(html).toHaveClass(/dark/);
  expect(await page.evaluate(() => localStorage.getItem('videdoo-theme'))).toBe('dark');

  await page.reload({ waitUntil: 'domcontentloaded' });
  // The inline head script has already run at this point: no flash of the light theme.
  expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true);
  await expect(html).toHaveClass(/dark/);

  await chooseTheme(page, 'Light');
  await expect(html).not.toHaveClass(/dark/);
});

test('theme: System follows the operating system', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await context.close();
});

test('language: Turkish labels after switching, kept after a reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitemradio', { name: 'Türkçe' }).click();
  await expect(page.getByRole('link', { name: 'Cüzdan' }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('link', { name: 'Cüzdan' }).first()).toBeVisible();
});

test.describe('layout', () => {
  test('right rail is hidden at 1024 px and shown at 1280 px', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('complementary')).toBeHidden();
    // Left nav is icons only here: labels stay for screen readers.
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole('complementary')).toBeVisible();
  });

  test('phones get a bottom tab bar instead of the left nav', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Main sections' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
  });

  test('below 1024 px the left nav opens as a drawer', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 800 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.getByRole('dialog').getByRole('link', { name: 'Wallet' })).toBeVisible();
  });

  test('the feed column is at most 680 px wide', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const box = await page.locator('#main-content > div').boundingBox();
    expect(box?.width).toBeLessThanOrEqual(680);
  });
});

test.describe('accessibility', () => {
  test('first Tab stop is the skip link and it moves focus to the content', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();
  });

  test('landmarks are present', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('complementary')).toBeVisible();
  });

  for (const theme of ['Light', 'Dark'] as const) {
    test(`no axe violations (incl. contrast) in the ${theme} theme`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/');
      await expect(page.getByTestId('health-result')).toBeVisible();
      await chooseTheme(page, theme);
      // Radio items keep the menu open; close it and wait for Base UI's focus guards to go.
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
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
});

test('unknown routes show the not-found page', async ({ page }) => {
  await page.goto('/this-page-does-not-exist');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('the favicon is served', async ({ request }) => {
  const response = await request.get('/favicon.svg');
  expect(response.ok()).toBe(true);
});
