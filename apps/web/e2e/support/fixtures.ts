import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { clerk, setupClerkTestingToken } from '@clerk/testing/playwright';
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { E2E_USERS, type E2eUserKey } from './clerk-users';
import { hasAuthEnv } from './env';

export { expect };

export async function chooseTheme(page: Page, name: 'Light' | 'Dark' | 'System') {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitemradio', { name }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** Where the setup project saves each user's signed-in browser state. */
export function authFile(key: E2eUserKey): string {
  return fileURLToPath(new URL(`../.auth/${key}.json`, import.meta.url));
}

/** Signs in through Clerk with the testing helpers (about two seconds). */
async function signInWithClerk(page: Page, key: E2eUserKey) {
  await page.goto('/sign-in');
  await clerk.loaded({ page });
  await clerk.signIn({ page, emailAddress: E2E_USERS[key].email });
}

interface StorageState {
  cookies: Parameters<BrowserContext['addCookies']>[0];
  origins: { origin: string; localStorage: { name: string; value: string }[] }[];
}

/**
 * Signs a test user in and opens `path`. The setup project signs each user in once and saves the
 * browser state; this loads it into the test's browser, which is much faster than signing in every
 * time. `fresh: true` makes a new session instead, for a test that ends it (signing out).
 */
export async function signInAs(
  page: Page,
  key: E2eUserKey,
  path = '/app',
  options: { fresh?: boolean } = {},
) {
  await setupClerkTestingToken({ page });
  const file = authFile(key);
  if (!options.fresh && existsSync(file)) {
    const state = JSON.parse(readFileSync(file, 'utf8')) as StorageState;
    await page.context().addCookies(state.cookies);
    if (state.origins.length > 0) {
      await page.addInitScript((origins) => {
        const entries = origins.find((o) => o.origin === location.origin)?.localStorage ?? [];
        // The script runs on every navigation: only fill in what the page has not set itself, so
        // a value the app changed during the test (the remembered mode, say) is kept.
        for (const { name, value } of entries) {
          if (localStorage.getItem(name) === null) localStorage.setItem(name, value);
        }
      }, state.origins);
    }
  } else {
    await signInWithClerk(page, key);
  }
  await page.goto(path);
}

/** Signs a user in with Clerk and saves the browser state for `signInAs` (used by the setup project). */
export async function saveSignedInState(page: Page, key: E2eUserKey) {
  await setupClerkTestingToken({ page });
  await signInWithClerk(page, key);
  await page.goto('/app');
  await page.getByRole('button', { name: 'Account menu' }).waitFor();
  await page.context().storageState({ path: authFile(key) });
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
