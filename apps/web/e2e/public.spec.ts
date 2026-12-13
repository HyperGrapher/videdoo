import { setupClerkTestingToken } from '@clerk/testing/playwright';
import { noAxeViolations } from './support/axe';
import { expect, test } from './support/fixtures';
import { hasAuthEnv } from './support/env';

test('landing page shows the headline and sign-in links', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Learn a language with a live 1-on-1 teacher' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create an account' })).toBeVisible();
});

test('language: the switcher translates the page and the choice survives a reload', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Language and theme' }).click();
  await page.getByRole('menuitemradio', { name: 'Türkçe' }).click();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Canlı birebir öğretmenle yeni bir dil öğren' }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr');

  await page.reload();
  await expect(page.getByRole('link', { name: 'Hesap oluştur' })).toBeVisible();

  await page.getByRole('button', { name: 'Dil ve tema' }).click();
  await page.getByRole('menuitemradio', { name: 'English' }).click();
  await expect(page.getByRole('link', { name: 'Create an account' })).toBeVisible();
});

test('language: the server renders the page and <html lang> in the language of the cookie', async ({
  page,
  request,
}) => {
  const english = await (await request.get('/')).text();
  expect(english).toMatch(/<html[^>]* lang="en"/);
  expect(english).toContain('Learn a language with a live 1-on-1 teacher');

  const turkish = await (
    await request.get('/', { headers: { cookie: 'videdoo-language=tr' } })
  ).text();
  expect(turkish).toMatch(/<html[^>]* lang="tr"/);
  expect(turkish).toContain('Canlı birebir öğretmenle yeni bir dil öğren');

  // Picking a language in the page sets that cookie, so the next load is rendered in it.
  await page.goto('/');
  await page.getByRole('button', { name: 'Language and theme' }).click();
  await page.getByRole('menuitemradio', { name: 'Türkçe' }).click();
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name === 'videdoo-language')?.value).toBe('tr');
});

test.describe('theme', () => {
  test('System by default; Dark sets the class and survives a reload without a flash', async ({
    page,
  }) => {
    await page.goto('/');
    const html = page.locator('html');
    await expect(html).not.toHaveClass(/dark/);

    await page.getByRole('button', { name: 'Language and theme' }).click();
    await page.getByRole('menuitemradio', { name: 'Dark' }).click();
    await expect(html).toHaveClass(/dark/);
    expect(await page.evaluate(() => localStorage.getItem('videdoo-theme'))).toBe('dark');

    await page.reload({ waitUntil: 'domcontentloaded' });
    // The inline head script has already run: no flash of the light theme.
    expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(
      true,
    );
  });

  test('System follows the operating system', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'dark' });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await context.close();
  });
});

test.describe('sign-in and sign-up', () => {
  test.skip(!hasAuthEnv() && !process.env['VITE_CLERK_PUBLISHABLE_KEY'], 'needs Clerk keys');

  test('/app sends a signed-out visitor to sign-in and keeps the way back', async ({ page }) => {
    await setupClerkTestingToken({ page });
    await page.goto('/app/settings');
    await expect(page).toHaveURL(/\/sign-in\?redirect=%2Fapp%2Fsettings/);
    await expect(page.getByText('Welcome back')).toBeVisible();
  });

  test('sign-up asks for the 18+ confirmation before showing the form', async ({ page }) => {
    await setupClerkTestingToken({ page });
    await page.goto('/sign-up');
    const adult = page.getByRole('checkbox', { name: 'I confirm that I am 18 years old or older' });
    await expect(adult).toBeVisible();
    await expect(page.locator('input[name="emailAddress"]')).toHaveCount(0);

    await adult.click();
    await expect(page.locator('input[name="emailAddress"]')).toBeVisible();
  });
});

test.describe('accessibility', () => {
  const pages = [
    { name: 'landing', path: '/' },
    { name: 'sign-in', path: '/sign-in' },
    { name: 'sign-up', path: '/sign-up' },
  ];

  for (const { name, path } of pages) {
    for (const theme of ['Light', 'Dark'] as const) {
      test(`${name} has no axe violations in the ${theme} theme`, async ({ page }) => {
        await setupClerkTestingToken({ page });
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto(path);
        if (path !== '/') await page.waitForTimeout(1500); // Clerk renders its form after load
        await page.getByRole('button', { name: 'Language and theme' }).click();
        await page.getByRole('menuitemradio', { name: theme }).click();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('menu')).toHaveCount(0);

        // The "Secured by Clerk" badge is drawn by Clerk on the orange development-mode banner.
        // Production instances do not show it, and we cannot style it.
        await noAxeViolations(page, { exclude: ['.cl-footer p[data-variant="buttonSmall"]'] });
      });
    }
  }

  test('first Tab stop is the skip link and it moves focus to the content', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();
  });
});

test('unknown routes show the not-found page', async ({ page }) => {
  await page.goto('/this-page-does-not-exist');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('the favicon is served', async ({ request }) => {
  expect((await request.get('/favicon.svg')).ok()).toBe(true);
});

test('the scrollbar gutter is always reserved, so short and long pages do not shift sideways', async ({
  page,
}) => {
  await page.goto('/');
  const gutter = await page.evaluate(
    () => getComputedStyle(document.documentElement).scrollbarGutter,
  );
  expect(gutter).toBe('stable');
});
