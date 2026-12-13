import { createHash, randomBytes } from 'node:crypto';
import { convexRun } from './support/clerk-users';
import { authTest as test, expect, signInAs } from './support/fixtures';
import { noAxeViolations } from './support/axe';

/** What the desktop app does before opening the browser (apps/desktop/src/main/auth.ts). */
function pkce() {
  const verifier = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const state = randomBytes(24).toString('base64url');
  return { verifier, challenge, state };
}

test.describe('desktop sign-in page', () => {
  test.beforeEach(async () => {
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_STUDENT_ID'] });
  });

  test('hands a one-time code to the app that only its verifier can exchange', async ({ page }) => {
    const { verifier, challenge, state } = pkce();
    await signInAs(page, 'student', `/desktop/sign-in?challenge=${challenge}&state=${state}`);
    const open = page.getByRole('link', { name: 'Open videdoo' });
    await expect(open).toBeVisible();
    const link = new URL((await open.getAttribute('href')) ?? '');
    expect(link.protocol).toBe('videdoo:');
    expect(link.host).toBe('auth');
    expect(link.searchParams.get('state')).toBe(state);
    const code = link.searchParams.get('code') ?? '';
    expect(code.length).toBeGreaterThan(20);
    await noAxeViolations(page);

    // A stolen code does not help without the verifier, and it is burned by the attempt.
    expect(
      await convexRun('desktopAuth:exchange', {
        code,
        verifier: randomBytes(48).toString('base64url'),
        deviceName: 'thief',
      }),
    ).toBeNull();
    expect(
      await convexRun('desktopAuth:exchange', { code, verifier, deviceName: 'app' }),
    ).toBeNull();
  });

  test('the real code and verifier give the app a session', async ({ page }) => {
    const { verifier, challenge, state } = pkce();
    await signInAs(page, 'student', `/desktop/sign-in?challenge=${challenge}&state=${state}`);
    const href =
      (await page.getByRole('link', { name: 'Open videdoo' }).getAttribute('href')) ?? '';
    const code = new URL(href).searchParams.get('code') ?? '';
    const session = (await convexRun('desktopAuth:exchange', {
      code,
      verifier,
      deviceName: 'e2e',
    })) as { refreshToken: string } | null;
    expect(session?.refreshToken.length).toBeGreaterThan(20);
    const token = (await convexRun('desktopAuth:token', {
      refreshToken: session?.refreshToken,
    })) as { token: string };
    expect(token.token.split('.')).toHaveLength(3);
    await convexRun('desktopAuth:signOut', { refreshToken: session?.refreshToken });
  });

  test('refuses a link with a missing or malformed challenge', async ({ page }) => {
    await signInAs(page, 'student', '/desktop/sign-in?challenge=short&state=x');
    await expect(page.getByRole('alert')).toContainText('Start the sign-in again');
    await expect(page.getByRole('link', { name: 'Open videdoo' })).toHaveCount(0);
  });

  test('a signed-out visitor signs in first and comes back with the parameters', async ({
    page,
  }) => {
    const { challenge, state } = pkce();
    await page.goto(`/desktop/sign-in?challenge=${challenge}&state=${state}`);
    await expect(page).toHaveURL(/\/sign-in\?redirect=/);
    expect(decodeURIComponent(new URL(page.url()).searchParams.get('redirect') ?? '')).toBe(
      `/desktop/sign-in?challenge=${challenge}&state=${state}`,
    );
  });
});
