import type { Browser, Page } from '@playwright/test';
import { noAxeViolations } from './support/axe';
import { convexRun } from './support/clerk-users';
import { authTest as test, chooseTheme, expect, signInAs } from './support/fixtures';

/**
 * Payouts and the admin pages (M14). The admin test account is the teacher too, as in
 * completion.spec, so one account requests the payout and settles it.
 */
const teacherId = () => process.env['E2E_ADMIN_ID'];
const studentId = () => process.env['E2E_STUDENT_ID'];

async function seedPeople(browser: Browser, baseURL: string) {
  await convexRun('devTools:deleteUser', { clerkId: studentId() });
  await convexRun('devTools:deleteUser', { clerkId: teacherId() });
  for (const key of ['admin', 'student'] as const) {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await signInAs(page, key, '/app');
    await expect(page.locator('main h1')).toBeVisible();
    await context.close();
  }
  await convexRun('devTools:makeTeacher', {
    clerkId: teacherId(),
    headline: 'Friendly Turkish for travellers',
    lesson25Cents: 1000,
    lesson50Cents: 2000,
    alwaysAvailable: true,
  });
  // The account was made again, so it lost the admin role the setup project gave it.
  await convexRun('devTools:setRoles', {
    clerkId: teacherId(),
    roles: ['student', 'teacher', 'admin'],
  });
}

/** Fills the amount and asks; `confirm` answers the confirmation that states it. */
async function requestPayout(page: Page, credits: string, confirm = false) {
  await page.locator('#payout-credits').fill(credits);
  await page.getByTestId('payout-submit').click();
  if (confirm) {
    await expect(page.getByTestId('confirm-dialog')).toContainText(`${credits} credits`);
    await page.getByTestId('payout-request-confirm').click();
  }
}

test.describe('payouts and the admin pages', () => {
  test.setTimeout(240_000);

  test.beforeEach(async ({ browser, baseURL }) => {
    await seedPeople(browser, baseURL!);
    await convexRun('settings:setOverrides', { values: {} });
    await convexRun('devTools:creditWallet', {
      clerkId: teacherId(),
      cents: 10_000,
      key: `e2e-${Date.now()}`,
    });
  });

  test.afterAll(async () => {
    await convexRun('settings:setOverrides', { values: {} });
    // Leave no accounts behind: app.spec expects a freshly created admin account without roles.
    await convexRun('devTools:deleteUser', { clerkId: studentId() });
    await convexRun('devTools:deleteUser', { clerkId: teacherId() });
  });

  test('a teacher requests a payout and the admin pays one and rejects another', async ({
    page,
  }) => {
    await signInAs(page, 'admin', '/teach/earnings');
    await expect(page.getByTestId('earnings-balance')).toContainText('100');
    await noAxeViolations(page);
    await chooseTheme(page, 'Dark');
    await noAxeViolations(page);
    await chooseTheme(page, 'Light');

    // Below the minimum of 30 credits.
    await requestPayout(page, '29');
    await expect(page.getByText('The minimum is 30 credits.')).toBeVisible();
    await expect(page.getByTestId('no-payouts')).toBeVisible();

    await requestPayout(page, '40', true);
    await expect(page.getByTestId('payout-message')).toContainText('Payout requested');
    await expect(page.getByTestId('payout-row')).toHaveAttribute('data-status', 'requested');
    await expect(page.getByTestId('earnings-balance')).toContainText('60');
    await expect(page.getByTestId('earnings-requested')).toContainText('40');

    await page.goto('/admin/payouts');
    await expect(page.getByTestId('admin-payout')).toHaveCount(1);
    await expect(page.getByTestId('admin-payout')).toContainText('Ada Admin');
    await noAxeViolations(page);
    await chooseTheme(page, 'Dark');
    await noAxeViolations(page);
    await chooseTheme(page, 'Light');
    await page.getByTestId('mark-paid').click();
    await page.getByLabel('Payment reference (optional)').fill('BANK-123');
    await page.getByTestId('payout-confirm').click();
    await expect(page.getByTestId('payouts-empty')).toBeVisible();
    await page.goto('/admin/payouts?status=paid');
    await expect(page.getByTestId('admin-payout')).toHaveAttribute('data-status', 'paid');
    await expect(page.getByTestId('admin-payout')).toContainText('BANK-123');

    // A second request, rejected: the credits come back.
    await page.goto('/teach/earnings');
    await expect(page.getByTestId('earnings-paid')).toContainText('40');
    await requestPayout(page, '30', true);
    await expect(page.getByTestId('earnings-balance')).toContainText('30');
    await page.goto('/admin/payouts');
    await page.getByTestId('reject').click();
    await page.getByLabel('Reason for the teacher').fill('Bank details missing');
    await page.getByTestId('payout-confirm').click();
    await expect(page.getByTestId('payouts-empty')).toBeVisible();
    await page.goto('/teach/earnings');
    await expect(page.getByTestId('earnings-balance')).toContainText('60');
    const rows = page.getByTestId('payout-row');
    await expect(rows).toHaveCount(2);
    await expect(page.locator('[data-testid="payout-row"][data-status="rejected"]')).toContainText(
      'Bank details missing',
    );

    // The books still balance, and the audit log has both decisions.
    await page.goto('/admin/ledger');
    await expect(page.getByTestId('books-status')).toHaveAttribute('data-ok', 'true');
    await page.goto('/admin/audit');
    await expect(page.locator('[data-action="payout.paid"]')).toHaveCount(1);
    await expect(page.locator('[data-action="payout.rejected"]')).toHaveCount(1);
    await noAxeViolations(page);
  });

  test('the ledger lookup and a wallet correction', async ({ page }) => {
    await signInAs(page, 'admin', '/admin/ledger');
    await expect(page.getByTestId('books-status')).toHaveAttribute('data-ok', 'true');
    await noAxeViolations(page);
    await page.getByTestId('ledger-search').fill('Ada Admin');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByTestId('ledger-result').filter({ hasText: 'teacher:' }).click();
    await expect(page.getByTestId('ledger-balance')).toContainText('100');
    await noAxeViolations(page);
    await chooseTheme(page, 'Dark');
    await noAxeViolations(page);
    await chooseTheme(page, 'Light');

    await page.locator('#adjust-credits').fill('5');
    await page.locator('#adjust-reason').fill('Goodwill for a test');
    await page.getByTestId('adjust-submit').click();
    await expect(page.getByTestId('adjust-message')).toContainText('Correction posted');
    await expect(page.getByTestId('ledger-balance')).toContainText('105');
    await expect(
      page.locator('[data-testid="ledger-movements"] [data-type="admin_adjust"]').first(),
    ).toContainText('Goodwill for a test');

    // A wallet cannot go below zero, and a reason is needed.
    await page.locator('#adjust-credits').fill('-1000');
    await page.locator('#adjust-reason').fill('Too much');
    await page.getByTestId('adjust-submit').click();
    await expect(page.getByTestId('adjust-message')).toContainText('cannot go below zero');
    await page.locator('#adjust-credits').fill('1');
    await page.locator('#adjust-reason').fill('no');
    await page.getByTestId('adjust-submit').click();
    await expect(page.getByText('Write a reason of at least 5 characters.')).toBeVisible();
    await expect(page.getByTestId('ledger-balance')).toContainText('105');
  });

  test('the settings editor saves a change and refuses a wrong value', async ({ page }) => {
    await signInAs(page, 'admin', '/admin/settings');
    await expect(page.getByTestId('settings-form')).toBeVisible();
    await noAxeViolations(page);
    await chooseTheme(page, 'Dark');
    await noAxeViolations(page);
    await chooseTheme(page, 'Light');

    await page.locator('#setting-maxPackageDiscountPct').fill('150');
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-message')).toContainText('Some values are not valid');
    await expect(page.getByText('Too large.')).toBeVisible();

    await page.locator('#setting-maxPackageDiscountPct').fill('30');
    await page.locator('#setting-payoutMinCents').fill('5000');
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-message')).toContainText('Settings saved');
    await expect(page.getByTestId('settings-group-payoutMinCents')).toContainText('(changed)');

    // The teacher's page uses the new minimum.
    await page.goto('/teach/earnings');
    await expect(page.getByText('Whole credits, from 50 to 100.')).toBeVisible();
    await page.locator('#payout-credits').fill('40');
    await page.getByTestId('payout-submit').click();
    await expect(page.getByText('The minimum is 50 credits.')).toBeVisible();
  });

  test('users: suspend a student and the admin lessons page', async ({ page }) => {
    await signInAs(page, 'admin', '/admin/users');
    await noAxeViolations(page);
    await page.locator('#user-search').fill('Ela Student');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const card = page.getByTestId('admin-user').filter({ hasText: 'Ela Student' });
    await card.getByRole('button', { name: /Actions for/ }).click();
    await page.getByTestId('suspend-open').click();
    await page.getByLabel('Reason (kept in the audit log)').fill('Testing a suspension');
    await page.getByTestId('user-confirm').click();
    await expect(card).toHaveAttribute('data-status', 'suspended');
    await card.getByRole('button', { name: /Actions for/ }).click();
    await page.getByTestId('suspend-open').click();
    await page.getByLabel('Reason (kept in the audit log)').fill('Testing is over');
    await page.getByTestId('user-confirm').click();
    await expect(card).toHaveAttribute('data-status', 'active');

    // An admin cannot be suspended: there is no Suspend for the admin's own row.
    await page.locator('#user-search').fill('Ada Admin');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const own = page.getByTestId('admin-user').filter({ hasText: 'Ada Admin' });
    await expect(own).toBeVisible();
    // The menu (if the admin also teaches, it has Hide) never offers Suspend for an admin.
    const ownMenu = own.getByRole('button', { name: /Actions for/ });
    if ((await ownMenu.count()) > 0) {
      await ownMenu.click();
      await expect(page.getByTestId('suspend-open')).toHaveCount(0);
      await page.keyboard.press('Escape');
    }

    await page.goto('/admin/users?tab=reports');
    await expect(page.getByTestId('reports-empty')).toBeVisible();
    await noAxeViolations(page);

    const lessonId = (await convexRun('devTools:seedPaidLesson', {
      teacherClerkId: teacherId(),
      studentClerkId: studentId(),
    })) as string;
    await page.goto('/admin/lessons');
    await page.getByTestId('admin-lesson-row').first().click();
    await expect(page.getByTestId('lesson-detail')).toBeVisible();
    await expect(page.getByTestId('lesson-status')).toContainText('Awaiting confirmation');
    await expect(page.getByTestId('lesson-money')).toContainText('Lesson booked');
    expect(lessonId.length).toBeGreaterThan(5);
    await noAxeViolations(page);
    await chooseTheme(page, 'Dark');
    await noAxeViolations(page);
  });
});
