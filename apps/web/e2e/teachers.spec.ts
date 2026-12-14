import type { Browser, Page } from '@playwright/test';
import { convexRun } from './support/clerk-users';
import { hasAuthEnv } from './support/env';
import { authTest as test, chooseTheme, expect, signInAs } from './support/fixtures';
import { noAxeViolations } from './support/axe';

// 1x1 transparent PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const ABOUT = Array.from({ length: 70 }, (_, i) => `lesson${i}`).join(' ');

/**
 * The bucket has no CORS rules yet (docs/progress/M3.md), so a browser cannot PUT to R2 from the
 * test origin. The page's calls to R2 are answered here; the real signing is checked against the
 * real bucket in "R2 round trip" below.
 */
async function mockR2(page: Page) {
  await page.route(/\.r2\.cloudflarestorage\.com\//, (route) => {
    const request = route.request();
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,PUT,HEAD,OPTIONS',
      'access-control-allow-headers': '*',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (request.method() === 'GET') {
      return route.fulfill({
        status: 200,
        headers: { ...cors, 'content-type': 'image/png' },
        body: PNG,
      });
    }
    return route.fulfill({ status: 200, headers: cors, body: '' });
  });
}

/** A second browser session, signed in as the admin (the role is granted on the server). */
async function adminPage(browser: Browser, baseURL: string, path: string) {
  const context = await browser.newContext({ baseURL, colorScheme: 'light' });
  const page = await context.newPage();
  await mockR2(page);
  await signInAs(page, 'admin', '/app');
  await expect(page.locator('main h1')).toBeVisible();
  await convexRun('devTools:setRoles', {
    clerkId: process.env['E2E_ADMIN_ID'],
    roles: ['student', 'admin'],
  });
  await page.goto(path);
  return { page, context };
}

async function continueStep(page: Page) {
  await page.getByRole('button', { name: 'Continue' }).click();
}

/** Fills the wizard from the first step to the review step. */
async function fillWizard(
  page: Page,
  { type, withAxe = false }: { type: 'community' | 'professional'; withAxe?: boolean },
) {
  await expect(page.getByTestId('apply-step')).toContainText('Step 1 of');
  await page
    .getByRole('radio', {
      name: type === 'community' ? 'Community teacher' : 'Professional teacher',
    })
    .check();
  await page.getByRole('checkbox', { name: 'Turkish' }).check();
  if (withAxe) await noAxeViolations(page);
  await continueStep(page);

  await expect(page.getByTestId('apply-step')).toContainText('Step 2 of');
  await page.getByLabel('Headline').fill('Friendly Turkish for travellers');
  await page.getByLabel('About you').fill(ABOUT);
  await expect(page.getByTestId('about-count')).toHaveText('70 words');
  await page.getByRole('checkbox', { name: 'Conversation' }).check();
  if (withAxe) await noAxeViolations(page);
  await continueStep(page);

  await expect(page.getByTestId('apply-step')).toContainText('Step 3 of');
  const files = page.locator('input[type=file]');
  await files.nth(0).setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId('upload-status-photo')).toHaveText('Uploaded: me.png');
  await files
    .nth(1)
    .setInputFiles({ name: 'hello.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(2048) });
  await expect(page.getByTestId('upload-status-introVideo')).toHaveText('Uploaded: hello.mp4');
  if (withAxe) await noAxeViolations(page);
  await continueStep(page);

  if (type === 'professional') {
    await expect(page.getByTestId('apply-step')).toContainText('Step 4 of 5');
    await continueStep(page);
    await expect(page.getByText('Add at least one document.')).toBeVisible();
    await page.locator('input[type=file]').setInputFiles({
      name: 'diploma.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.alloc(4096),
    });
    await expect(page.getByTestId('upload-status-credential')).toHaveText('Uploaded: diploma.pdf');
    await expect(page.getByRole('list', { name: 'Uploaded documents' })).toContainText(
      'diploma.pdf',
    );
    if (withAxe) await noAxeViolations(page);
    await continueStep(page);
  }
  await expect(page.getByRole('heading', { name: 'Check your application' })).toBeVisible();
  if (withAxe) await noAxeViolations(page);
}

test.describe('teachers', () => {
  // Fresh accounts for every test (applications, profiles and prices go with them); the admin
  // account is created again, with its role, by adminPage().
  test.beforeEach(async () => {
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_STUDENT_ID'] });
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_ADMIN_ID'] });
  });

  test('apply, get approved, set prices and be found in search', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await mockR2(page);
    await signInAs(page, 'student', '/become-a-teacher');
    await page.getByRole('link', { name: 'Start your application' }).first().click();
    await expect(page).toHaveURL(/\/teach\/apply/);
    // The page is outside the teacher area: a student can open it and keeps the student navigation.
    await expect(
      page.getByRole('heading', { level: 1, name: 'Teacher application' }),
    ).toBeVisible();

    await fillWizard(page, { type: 'community', withAxe: true });
    await expect(page.getByTestId('apply-review')).toContainText('Friendly Turkish for travellers');
    // The desktop app's tech check has not been done: the review says so and links to the app.
    const techNote = page.getByTestId('tech-check-note');
    await expect(techNote).toContainText('Not done yet');
    await expect(techNote.getByRole('link', { name: 'Open the desktop app' })).toHaveAttribute(
      'href',
      'videdoo://tech-check',
    );
    await page.getByRole('button', { name: 'Submit application' }).click();
    await expect(page.getByTestId('apply-submitted')).toBeVisible();

    // Not a teacher yet: no pricing page, nothing in search.
    await page.goto('/teach/pricing');
    await expect(page.getByTestId('no-access')).toBeVisible();
    await page.goto('/teachers');
    await expect(page.getByTestId('teachers-empty')).toBeVisible();

    // The admin sees it in the queue and approves.
    const admin = await adminPage(browser, baseURL!, '/admin/applications');
    await expect(admin.page.getByTestId('applications-list')).toContainText('Ela Student');
    await admin.page
      .getByTestId('applications-list')
      .getByRole('link', { name: /Review/ })
      .first()
      .click();
    await expect(admin.page.getByRole('heading', { level: 1, name: 'Ela Student' })).toBeVisible();
    await expect(admin.page.getByTestId('application-status')).toContainText('Waiting for review');
    await noAxeViolations(admin.page);
    await admin.page.getByRole('button', { name: 'Approve' }).click();
    await expect(admin.page.getByTestId('application-status')).toContainText('Approved');
    await admin.page.goto('/admin/applications?status=approved');
    await expect(admin.page.getByTestId('applications-list')).toContainText('Ela Student');
    await admin.context.close();

    // The student is a teacher now, but is listed only after the first lesson price is saved.
    await page.goto('/teach/apply');
    await expect(page.getByTestId('apply-approved')).toBeVisible();
    await page.getByRole('link', { name: 'Set your prices' }).click();
    await expect(page).toHaveURL(/\/teach\/pricing/);
    await expect(page.getByTestId('pricing-listed')).toContainText('once you save a lesson price');

    await page.getByLabel('25-minute lesson').fill('8');
    await page.getByLabel('5 lessons: discount (%)', { exact: true }).fill('10');
    await expect(
      page.getByText('Students pay 36 credits for 5 lessons of 25 minutes'),
    ).toBeVisible();
    await page.getByLabel('50-minute lesson').fill('15');
    await page.getByRole('button', { name: 'Save prices' }).click();
    await expect(page.getByTestId('pricing-status')).toHaveText('Prices saved.');
    await expect(page.getByTestId('pricing-listed')).toContainText('visible in teacher search');
    await noAxeViolations(page);

    // Limits are explained next to the field and enforced.
    await page.getByLabel('25-minute lesson').fill('0.5');
    await page.getByRole('button', { name: 'Save prices' }).click();
    await expect(page.getByText(/^At least /)).toBeVisible();

    // Search and profile, as a signed-in student and as a visitor.
    await page.goto('/teachers');
    const card = page.getByRole('link', { name: 'Ela Student', exact: true });
    await expect(card).toBeVisible();
    await expect(page.getByTestId('teacher-count')).toHaveAttribute('data-count', '1');
    await card.click();
    await expect(page.getByTestId('teacher-name')).toHaveText('Ela Student');
    // Her own profile: the banner instead of the booking rail.
    await expect(page.getByTestId('own-profile-banner')).toContainText(
      'This is how students see you',
    );
    await expect(page.getByTestId('booking-panel')).toHaveCount(0);
    const profilePath = new URL(page.url()).pathname;

    const visitor = await browser.newContext({ baseURL: baseURL!, colorScheme: 'light' });
    const visitorPage = await visitor.newPage();
    await mockR2(visitorPage);
    await visitorPage.goto('/teachers');
    await expect(visitorPage.getByRole('link', { name: 'Ela Student', exact: true })).toBeVisible();
    await expect(visitorPage.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await visitorPage.goto(profilePath);
    await expect(visitorPage.getByTestId('teacher-name')).toHaveText('Ela Student');
    const prices = visitorPage.getByTestId('teacher-prices');
    await expect(prices).toContainText('25-minute lesson');
    await expect(prices).toContainText('8 credits');
    await visitorPage.getByRole('button', { name: '50 minutes' }).click();
    await expect(prices).toContainText('50-minute lesson');
    await expect(prices).toContainText('15 credits');
    await visitorPage.goto('/teachers/not-a-real-id');
    await expect(visitorPage.getByTestId('teacher-not-found')).toBeVisible();
    await visitor.close();
  });

  test('a professional adds a credential; a rejection shows its reason and can be fixed', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await mockR2(page);
    await signInAs(page, 'student', '/teach/apply');
    await fillWizard(page, { type: 'professional' });
    await page.getByRole('button', { name: 'Submit application' }).click();
    await expect(page.getByTestId('apply-submitted')).toBeVisible();

    const admin = await adminPage(browser, baseURL!, '/admin/applications');
    await admin.page
      .getByTestId('applications-list')
      .getByRole('link', { name: /Review/ })
      .first()
      .click();
    await expect(admin.page.getByTestId('application-credentials')).toContainText('diploma.pdf');
    const link = admin.page.getByRole('link', { name: 'diploma.pdf' });
    await expect(link).toHaveAttribute('href', /X-Amz-Signature=/);
    await admin.page.getByRole('button', { name: 'Reject' }).click();
    await admin.page.getByLabel('Reason for the applicant').fill('Please upload a clearer scan.');
    await admin.page.getByRole('button', { name: 'Send rejection' }).click();
    await expect(admin.page.getByTestId('application-status')).toContainText('Rejected');

    await page.reload();
    await expect(page.getByTestId('apply-rejected')).toContainText('Please upload a clearer scan.');
    await page.getByRole('button', { name: 'Edit and submit again' }).click();
    // The draft is kept: go on to the review and submit again.
    for (let i = 0; i < 4; i++) await continueStep(page);
    await page.getByRole('button', { name: 'Submit application' }).click();
    await expect(page.getByTestId('apply-submitted')).toBeVisible();

    await admin.page.goto('/admin/applications');
    await expect(admin.page.getByTestId('applications-list')).toContainText('Ela Student');
    await admin.context.close();
  });

  test('the wizard checks each step and refuses wrong files', async ({ page }) => {
    test.setTimeout(90_000);
    await mockR2(page);
    await signInAs(page, 'student', '/teach/apply');
    await continueStep(page);
    await expect(page.getByText('Choose a teacher type.')).toBeVisible();
    await expect(page.getByText(/^Choose one to \d languages\.$/)).toBeVisible();
    await expect(page.getByTestId('apply-step')).toContainText('Step 1 of');

    await page.getByRole('radio', { name: 'Community teacher' }).check();
    for (const language of ['Turkish', 'German', 'French']) {
      await page.getByRole('checkbox', { name: language }).check();
    }
    // At most three teaching languages.
    await expect(page.getByRole('checkbox', { name: 'Spanish' })).toBeDisabled();
    await continueStep(page);

    await page.getByLabel('Headline').fill('Short');
    await page.getByLabel('About you').fill('Too few words');
    await continueStep(page);
    await expect(page.getByText('Write 10 to 100 characters.')).toBeVisible();
    await expect(page.getByText('Write at least 60 words.')).toBeVisible();
    await expect(page.getByText('Choose at least one focus.')).toBeVisible();
    await expect(page.getByTestId('apply-step')).toContainText('Step 2 of');

    await page.getByLabel('Headline').fill('Friendly Turkish for travellers');
    await page.getByLabel('About you').fill(ABOUT);
    await page.getByRole('checkbox', { name: 'Grammar' }).check();
    await continueStep(page);

    const files = page.locator('input[type=file]');
    await files
      .nth(0)
      .setInputFiles({ name: 'doc.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(100) });
    await expect(page.getByTestId('upload-status-photo')).toHaveText(
      'This kind of file is not allowed here.',
    );
    await files.nth(0).setInputFiles({
      name: 'huge.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
    });
    await expect(page.getByTestId('upload-status-photo')).toHaveText('This file is too large.');
    await continueStep(page);
    await expect(page.getByText('Add a profile photo.')).toBeVisible();
    await expect(page.getByText('Add an introduction video.')).toBeVisible();

    // The draft survives a reload: step 1 and 2 are filled in.
    await page.reload();
    await expect(page.getByRole('radio', { name: 'Community teacher' })).toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'German' })).toBeChecked();
    await continueStep(page);
    await expect(page.getByLabel('Headline')).toHaveValue('Friendly Turkish for travellers');
  });

  test('the review shows a passed tech check from the desktop app', async ({ page }) => {
    await mockR2(page);
    await signInAs(page, 'student', '/teach/apply');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Teacher application' }),
    ).toBeVisible();
    await convexRun('devTools:seedApplication', {
      clerkId: process.env['E2E_STUDENT_ID'],
      passedTechCheck: true,
    });
    await page.reload();
    await fillWizard(page, { type: 'community' });
    await expect(page.getByTestId('tech-check-note')).toContainText('Passed on');
    await expect(page.getByTestId('tech-check-note')).toContainText('12.5 Mbps');
    await expect(page.getByRole('link', { name: 'Open the desktop app' })).toHaveCount(0);
  });

  test('search filters and sorting', async ({ page, browser, baseURL }) => {
    test.setTimeout(120_000);
    await mockR2(page);
    await signInAs(page, 'student', '/app');
    await expect(page.locator('main h1')).toBeVisible();
    // Both accounts exist now: make two listed teachers (no application, no files).
    const admin = await adminPage(browser, baseURL!, '/app');
    await admin.context.close();
    await convexRun('devTools:makeTeacher', {
      clerkId: process.env['E2E_ADMIN_ID'],
      headline: 'Exam coaching in Turkish',
      lesson25Cents: 2000,
      lesson50Cents: 3500,
    });
    await convexRun('devTools:makeTeacher', {
      clerkId: process.env['E2E_STUDENT_ID'],
      headline: 'Patient Turkish for beginners',
      lesson25Cents: 800,
      lesson50Cents: 1500,
    });

    await page.goto('/teachers');
    await expect(page.getByTestId('teacher-count')).toHaveAttribute('data-count', '2');
    const names = page
      .getByRole('list', { name: 'Find a teacher' })
      .getByRole('heading', { level: 2 });

    await page.goto('/teachers?language=de');
    await expect(page.getByTestId('teachers-empty')).toBeVisible();
    await page.goto('/teachers?language=tr&sort=priceDesc');
    await expect(names).toHaveText(['Ada Admin', 'Ela Student']);
    await page.goto('/teachers?language=tr&sort=priceAsc');
    await expect(names).toHaveText(['Ela Student', 'Ada Admin']);
    await page.goto('/teachers?maxPrice=10');
    await expect(names).toHaveText(['Ela Student']);

    // The filters write the address; each active one is a chip that removes it.
    await page.goto('/teachers');
    await page.getByLabel('Highest price (credits)').fill('10');
    await page.getByLabel('Highest price (credits)').press('Enter');
    await expect(page).toHaveURL(/maxPrice=10/);
    await expect(page.getByTestId('teacher-count')).toHaveAttribute('data-count', '1');
    const chips = page.getByRole('list', { name: 'Active filters' });
    await expect(chips).toContainText('up to 10 credits');
    await chips.getByRole('button', { name: /Remove filter/ }).click();
    await expect(page).not.toHaveURL(/maxPrice/);
    await expect(page.getByTestId('teacher-count')).toHaveAttribute('data-count', '2');
    await page.getByLabel('Highest price (credits)').fill('10');
    await page.getByLabel('Highest price (credits)').press('Enter');
    await expect(page.getByTestId('teacher-count')).toHaveAttribute('data-count', '1');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByTestId('teacher-count')).toHaveAttribute('data-count', '2');

    // The search field keeps ?q=, types after a pause and sorts with the segmented control.
    await page.getByRole('searchbox', { name: 'Search teachers' }).fill('Exam');
    await expect(page).toHaveURL(/q=Exam/);
    await expect(names).toHaveText(['Ada Admin']);
    await page.getByRole('searchbox', { name: 'Search teachers' }).fill('');
    await expect(page).not.toHaveURL(/q=/);
    await page.getByRole('button', { name: 'Price ↑' }).click();
    await expect(page).toHaveURL(/sort=priceAsc/);
    await expect(names).toHaveText(['Ela Student', 'Ada Admin']);

    // No match: the empty state with the filter as a removable chip.
    await page.goto('/teachers?language=de&specialty=exam');
    await expect(page.getByTestId('teachers-empty')).toContainText('No teachers match');
    await page
      .getByTestId('teachers-empty')
      .getByRole('button', { name: /Remove filter: German/ })
      .click();
    await expect(page).not.toHaveURL(/language=/);

    // The top-bar search is gone (design spec §6.1); /teachers?q= still filters by name and specialty.
    await expect(page.getByRole('banner').getByRole('searchbox')).toHaveCount(0);
    await page.goto('/teachers?q=Exam');
    await expect(names).toHaveText(['Ada Admin']);
  });

  test.describe('accessibility', () => {
    for (const theme of ['Light', 'Dark'] as const) {
      test(`search, profile and pricing have no axe violations in the ${theme} theme`, async ({
        page,
      }) => {
        await mockR2(page);
        await page.setViewportSize({ width: 1280, height: 800 });
        await signInAs(page, 'student', '/app');
        await expect(page.locator('main h1')).toBeVisible();
        await convexRun('devTools:makeTeacher', {
          clerkId: process.env['E2E_STUDENT_ID'],
          headline: 'Patient Turkish for beginners',
          lesson25Cents: 800,
          lesson50Cents: 1500,
        });
        await page.goto('/teachers');
        await expect(page.getByTestId('teacher-count')).toBeVisible();
        await chooseTheme(page, theme);
        await noAxeViolations(page);

        await page.getByRole('link', { name: 'Ela Student', exact: true }).click();
        await expect(page.getByTestId('teacher-name')).toBeVisible();
        await noAxeViolations(page);

        await page.goto('/teach/pricing');
        await expect(page.getByLabel('25-minute lesson')).toBeVisible();
        await noAxeViolations(page);

        await page.goto('/become-a-teacher');
        await expect(
          page.getByRole('heading', { level: 1, name: 'Teach on videdoo' }),
        ).toBeVisible();
        await noAxeViolations(page);
      });
    }

    test('the wizard has no axe violations in the dark theme', async ({
      page,
      browser,
      baseURL,
    }) => {
      test.setTimeout(180_000);
      await mockR2(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await signInAs(page, 'student', '/teach/apply');
      await chooseTheme(page, 'Dark');
      await fillWizard(page, { type: 'professional', withAxe: true });
      await page.getByRole('button', { name: 'Submit application' }).click();
      await expect(page.getByTestId('apply-submitted')).toBeVisible();
      await noAxeViolations(page);

      const admin = await adminPage(browser, baseURL!, '/admin/applications');
      await chooseTheme(admin.page, 'Dark');
      await expect(admin.page.getByTestId('applications-list')).toBeVisible();
      await noAxeViolations(admin.page);
      await admin.page
        .getByTestId('applications-list')
        .getByRole('link', { name: /Review/ })
        .first()
        .click();
      await expect(admin.page.getByTestId('application-credentials')).toBeVisible();
      await noAxeViolations(admin.page);
      await admin.context.close();
    });
  });
});

test.describe('R2 round trip', () => {
  test('a signed URL accepts the signed file, refuses another size, and the file can be read and deleted', async () => {
    test.skip(!hasAuthEnv(), 'needs CONVEX_DEPLOY_KEY');
    test.skip(
      process.env['E2E_R2_FAKE'] === '1',
      'the local backend has dummy R2 settings; set the R2_* variables to run this round trip',
    );
    const name = `e2e-${Date.now()}.txt`;
    const probe = (await convexRun('devTools:r2Probe', { name, size: 11 })) as {
      put: { url: string; headers: Record<string, string> };
      get: string;
      delete: string;
    } | null;
    test.skip(probe === null, 'R2 is not configured on this deployment');

    const put = (body: string) =>
      fetch(probe!.put.url, {
        method: 'PUT',
        headers: { 'Content-Type': probe!.put.headers['Content-Type']! },
        body,
      });
    expect((await put('hello world')).status).toBe(200);
    expect((await put('hello world!')).status).toBe(403);
    const read = await fetch(probe!.get);
    expect(read.status).toBe(200);
    expect(await read.text()).toBe('hello world');
    expect((await fetch(probe!.delete, { method: 'DELETE' })).status).toBe(204);
    expect((await fetch(probe!.get)).status).toBe(404);
  });
});
