import type { Page } from '@playwright/test';
import { convexRun } from './support/clerk-users';
import { authTest as test, chooseTheme, expect, signInAs } from './support/fixtures';
import { noAxeViolations } from './support/axe';

/** The teacher's upload banner (plan/07 "Deadline and penalty"): 12 hours before, and after a miss. */
test.describe('recording upload banner', () => {
  let lessonId: string;

  test.beforeEach(async ({ browser, baseURL }) => {
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_STUDENT_ID'] });
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_ADMIN_ID'] });
    // The first sign-in creates each account; the admin account is the teacher, as in call.spec.
    for (const key of ['admin', 'student'] as const) {
      const context = await browser.newContext({ baseURL });
      const page = await context.newPage();
      await signInAs(page, key, '/app');
      await expect(page.locator('main h1')).toBeVisible();
      await context.close();
    }
    await convexRun('devTools:makeTeacher', {
      clerkId: process.env['E2E_ADMIN_ID'],
      headline: 'Friendly Turkish for travellers',
      lesson25Cents: 1000,
      lesson50Cents: 2000,
      alwaysAvailable: true,
    });
    lessonId = (await convexRun('devTools:createTestLesson', {
      teacherClerkId: process.env['E2E_ADMIN_ID'],
      studentClerkId: process.env['E2E_STUDENT_ID'],
      startsInMin: -30,
      durationMin: 25,
    })) as string;
  });

  const open = async (page: Page) => {
    await signInAs(page, 'admin', '/teach/lessons');
    await expect(page.locator('main h1')).toBeVisible();
  };

  test('shows nothing until the deadline is within 12 hours', async ({ page }) => {
    await convexRun('devTools:seedRecording', { lessonId, dueInMin: 20 * 60 });
    await open(page);
    await expect(page.getByTestId('recording-banner')).toHaveCount(0);

    await convexRun('devTools:seedRecording', { lessonId, dueInMin: 3 * 60 });
    await page.reload();
    const banner = page.getByTestId('recording-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('is due by');
    await expect(banner).toContainText('Keep it running');
  });

  test('says so after the deadline passed without an upload', async ({ page }) => {
    await convexRun('devTools:seedRecording', { lessonId, dueInMin: -5 });
    await convexRun('recordings:processDeadlines', {});
    await open(page);
    const banner = page.getByTestId('recording-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('is late');
    const info = (await convexRun('devTools:recordingInfo', { lessonId })) as { status: string };
    expect(info.status).toBe('missed');
  });

  for (const theme of ['Light', 'Dark'] as const) {
    test(`has no axe violations in the ${theme} theme`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await convexRun('devTools:seedRecording', { lessonId, dueInMin: 3 * 60 });
      await open(page);
      await expect(page.getByTestId('recording-banner')).toBeVisible();
      await chooseTheme(page, theme);
      await noAxeViolations(page);
    });
  }
});
