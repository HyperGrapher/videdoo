import { convexRun } from './support/clerk-users';
import { authTest as test, chooseTheme, expect, signInAs } from './support/fixtures';
import { noAxeViolations } from './support/axe';

/**
 * Learning and teaching modes (design spec §7, phase D2). The admin test account is made a
 * teacher (student + teacher roles); the student account stays a student.
 */
test.describe('learning and teaching modes', () => {
  test.beforeEach(async () => {
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_STUDENT_ID'] });
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_ADMIN_ID'] });
  });

  test.afterAll(async () => {
    // Leave no teacher behind: other specs expect a freshly created admin account.
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_ADMIN_ID'] });
  });

  async function makeTeacher(page: Parameters<typeof signInAs>[0]) {
    await signInAs(page, 'admin', '/app');
    await expect(page.locator('main h1')).toBeVisible();
    await convexRun('devTools:makeTeacher', {
      clerkId: process.env['E2E_ADMIN_ID'],
      headline: 'Friendly Turkish for travellers',
      lesson25Cents: 1000,
      lesson50Cents: 2000,
      alwaysAvailable: true,
    });
    await convexRun('devTools:setRoles', {
      clerkId: process.env['E2E_ADMIN_ID'],
      roles: ['student', 'teacher'],
    });
    await page.reload();
    await expect(page.getByTestId('mode-pill')).toBeVisible();
  }

  test('a teacher switches between learning and teaching', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await makeTeacher(page);
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav.getByRole('link').first()).toHaveText('Home');
    await expect(page.getByTestId('mode-chip')).toHaveCount(0);

    // Learning → teaching with the pill: URL, tabs, the Teach chip and a toast.
    await expect(page.getByTestId('mode-pill')).toHaveText('Switch to teaching');
    await page.getByTestId('mode-pill').click();
    await expect(page).toHaveURL(/\/teach\/?$/);
    await expect(nav.getByRole('link')).toHaveText([
      'Dashboard',
      'Requests',
      'Lessons',
      'Calendar',
      'Students',
    ]);
    await expect(page.getByTestId('mode-chip')).toHaveText('Teach');
    await expect(page.getByTestId('toast')).toContainText("You're in teaching mode");

    // Settings opens inside teaching mode, with the Teaching section and no learning profile.
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/teach\/settings/);
    await expect(page.getByTestId('settings-teaching')).toBeVisible();
    await expect(page.getByLabel('Goals (optional)')).toHaveCount(0);
    await expect(page.getByTestId('mode-chip')).toBeVisible();

    // /home remembers teaching mode; search and the public profile stay in it.
    await page.goto('/home');
    await expect(page).toHaveURL(/\/teach\/?$/);
    await page.getByTestId('tab-more').click();
    await page.getByRole('menuitem', { name: 'My public profile' }).click();
    await expect(page).toHaveURL(/\/teachers\//);
    await expect(page.getByTestId('mode-chip')).toHaveText('Teach');

    // A link into learning mode (not the switch) says so.
    await page.goto('/app/lessons');
    await expect(page.getByTestId('toast')).toContainText('Switched to learning');
    await expect(page.getByTestId('mode-pill')).toHaveText('Switch to teaching');
    await page.goto('/home');
    await expect(page).toHaveURL(/\/app\/?$/);

    // The account menu row switches too.
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByTestId('mode-row-switch-teaching').click();
    await expect(page).toHaveURL(/\/teach\/?$/);
    await expect(page.getByTestId('toast').last()).toContainText("You're in teaching mode");
    await noAxeViolations(page);
    await chooseTheme(page, 'Dark');
    await noAxeViolations(page);
  });

  test('on a phone the switch is in the Menu sheet', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await makeTeacher(page);
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(page.getByTestId('mode-pill')).toBeHidden();
    await page
      .getByRole('navigation', { name: 'Main sections' })
      .getByRole('button', { name: 'Menu' })
      .click();
    await page.getByTestId('mode-card-switch-teaching').click();
    await expect(page).toHaveURL(/\/teach\/?$/);
    await expect(
      page.getByRole('navigation', { name: 'Main sections' }).getByRole('link'),
    ).toHaveText(['Dashboard', 'Requests', 'Lessons', 'Messages']);
  });

  test('a student sees "Become a teacher" and no switch', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await signInAs(page, 'student', '/app');
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.getByTestId('mode-pill')).toHaveCount(0);
    await page.getByRole('button', { name: 'Account menu' }).click();
    await expect(page.getByTestId('mode-row-switch-teaching')).toHaveCount(0);
    await page.getByRole('menuitem', { name: /Become a teacher/ }).click();
    await expect(page).toHaveURL(/\/become-a-teacher/);

    // A /teach address shows the role gate as an empty state with the same way in.
    await page.goto('/teach');
    await expect(page.getByTestId('no-access')).toBeVisible();
    await expect(
      page.getByTestId('no-access').getByRole('link', { name: 'Become a teacher' }),
    ).toBeVisible();
    await expect(page.getByTestId('toast')).toHaveCount(0);
    await page.goto('/home');
    await expect(page).toHaveURL(/\/app\/?$/);
  });
});
