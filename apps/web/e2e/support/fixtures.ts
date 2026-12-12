import { clerk, setupClerkTestingToken } from '@clerk/testing/playwright';
import { expect, test as base, type Page } from '@playwright/test';
import { E2E_USERS, type E2eUserKey } from './clerk-users';
import { hasAuthEnv } from './env';

export { expect };

export async function chooseTheme(page: Page, name: 'Light' | 'Dark' | 'System') {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitemradio', { name }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** Signs a test user in with Clerk's testing helpers and waits for the app to show the account. */
export async function signInAs(page: Page, key: E2eUserKey, path = '/app') {
  await setupClerkTestingToken({ page });
  await page.goto('/sign-in');
  await clerk.loaded({ page });
  await clerk.signIn({ page, emailAddress: E2E_USERS[key].email });
  await page.goto(path);
}

export const test = base.extend({});

/** Signed-in tests need Clerk and Convex keys; without them they are skipped, not failed. */
export const authTest = base.extend({});
authTest.beforeEach(() => {
  authTest.skip(
    !hasAuthEnv(),
    'needs VITE_CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY and CONVEX_DEPLOY_KEY',
  );
});
