import type { Browser, BrowserContext, Page } from '@playwright/test';
import { convexRun } from './support/clerk-users';
import { authTest as test, chooseTheme, expect, signInAs } from './support/fixtures';
import { noAxeViolations } from './support/axe';

interface TeacherOptions {
  instant?: boolean;
  trial?: boolean;
  alwaysAvailable?: boolean;
  admin?: boolean;
}

/**
 * The second browser session: the admin account becomes a listed teacher (24/7 schedule unless
 * told otherwise), and optionally keeps the admin role for the campaigns page.
 */
async function teacherSession(browser: Browser, baseURL: string, options: TeacherOptions = {}) {
  const context = await browser.newContext({ baseURL, colorScheme: 'light' });
  const page = await context.newPage();
  await signInAs(page, 'admin', '/app');
  await expect(page.locator('main h1')).toBeVisible();
  await convexRun('devTools:makeTeacher', {
    clerkId: process.env['E2E_ADMIN_ID'],
    headline: 'Friendly Turkish for travellers',
    lesson25Cents: 1000,
    lesson50Cents: 2000,
    alwaysAvailable: options.alwaysAvailable ?? true,
    instantBooking: options.instant ?? false,
    ...(options.trial ? { trial25Cents: 500 } : {}),
  });
  if (options.admin) {
    await convexRun('devTools:setRoles', {
      clerkId: process.env['E2E_ADMIN_ID'],
      roles: ['student', 'teacher', 'admin'],
    });
  }
  await page.goto(options.admin ? '/admin/campaigns' : '/teach/requests');
  return { page, context };
}

async function topUp(page: Page, credits: 25 | 50 | 100) {
  await page.goto(`/app/wallet/top-up?credits=${credits}`);
  await page.getByRole('button', { name: /^Pay / }).click();
  await expect(page).toHaveURL(/\/app\/wallet\?added=/);
  await expect(page.getByTestId('wallet-balance')).toContainText('credits');
}

const wallet = (page: Page) => page.getByTestId('wallet-badge');

/** Search → the teacher's profile (with the booking rail). */
async function openTeacher(page: Page) {
  await page.goto('/teachers');
  await page.getByRole('link', { name: 'Ada Admin', exact: true }).click();
  await expect(page.getByTestId('teacher-name')).toHaveText('Ada Admin');
  await expect(page.getByTestId('booking-panel')).toBeVisible();
}

/** Search → profile → the rail's button → the booking page (decision D4). */
async function openBooking(page: Page, kind: 'single' | 'trial' = 'single') {
  await openTeacher(page);
  await page.getByTestId(kind === 'trial' ? 'book-trial' : 'book-lesson').click();
  await expect(page).toHaveURL(/\/app\/book\//);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Book a lesson with Ada Admin' }),
  ).toBeVisible();
  await expect(page.getByTestId('booking-panel')).toBeVisible();
}

/** Picks "Single lesson", 50 minutes and the first free time, in the given week (0 = this one). */
async function pickSingle50(page: Page, week = 0) {
  const panel = page.getByTestId('booking-panel');
  const single = panel.getByRole('radio', { name: 'Single lesson' });
  if (await single.count()) await single.check();
  await panel.getByRole('button', { name: '50 minutes' }).click();
  for (let i = 0; i < week; i++) await panel.getByRole('button', { name: 'Next week' }).click();
  await panel.getByTestId('slot').first().click();
}

const CAMPAIGN_NAME = 'E2E welcome students';

test.describe('booking', () => {
  test.beforeEach(async () => {
    // Campaigns are not tied to an account; remove the one the campaign test creates.
    await convexRun('devTools:deleteCampaignsNamed', { name: CAMPAIGN_NAME });
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_STUDENT_ID'] });
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_ADMIN_ID'] });
  });

  test('request a lesson, the teacher accepts, the student cancels and gets the credits back', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await signInAs(page, 'student', '/app');
    await expect(page.locator('main h1')).toBeVisible();
    const teacher = await teacherSession(browser, baseURL!);
    await topUp(page, 100);

    await openBooking(page);
    await expect(page.getByText('The teacher has up to 48 hours to answer.')).toBeVisible();
    await pickSingle50(page, 1);
    await page.getByLabel('Note for the teacher (optional)').fill('I want to practise travel talk');
    await expect(page.getByTestId('booking-price')).toContainText('20 credits');
    await page.getByTestId('booking-submit').click();
    await expect(page.getByTestId('booking-done')).toContainText(
      'Your request was sent to Ada Admin',
    );
    await expect(wallet(page)).toHaveAccessibleName('Wallet balance: 80 credits');

    // The teacher sees the request with the note and accepts it.
    await teacher.page.reload();
    const request = teacher.page.getByTestId('lesson-card');
    await expect(request).toHaveCount(1);
    await expect(request.getByTestId('lesson-note')).toHaveText('I want to practise travel talk');
    await expect(request.getByTestId('lesson-status')).toHaveText('Requested');
    await request.getByTestId('accept').click();
    await expect(teacher.page.getByTestId('no-requests')).toBeVisible();
    await teacher.page.goto('/teach/lessons');
    await expect(teacher.page.getByTestId('lesson-status')).toHaveText('Confirmed');

    // The student sees it confirmed, then cancels (it is more than 24 hours away).
    await page.goto('/app/lessons');
    const lesson = page.getByTestId('lesson-card');
    await expect(lesson.getByTestId('lesson-status')).toHaveText('Confirmed');
    await expect(lesson).toContainText('Turkish with Ada Admin');
    // Cancel is in the row's menu; the dialog's title says what comes back.
    await lesson.getByTestId('lesson-menu').click();
    await page.getByTestId('cancel').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Cancel the lesson? 20 credits come back to your wallet.');
    await dialog.getByLabel('Reason (optional)').fill('Plans changed');
    await dialog.getByTestId('confirm-cancel').click();
    // The only lesson moved to the Cancelled tab, which the page now shows.
    await expect(page.getByTestId('tab-cancelled')).toHaveAttribute('aria-selected', 'true');
    await expect(lesson.getByTestId('lesson-status')).toHaveText('Cancelled by student');
    await expect(wallet(page)).toHaveAccessibleName('Wallet balance: 100 credits');

    // The slot is free again.
    await teacher.page.goto('/teach/lessons');
    await expect(teacher.page.getByTestId('lesson-status')).toHaveText('Cancelled by student');
    await teacher.context.close();
  });

  test('instant booking confirms at once; the teacher then shows under My teachers', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(150_000);
    await signInAs(page, 'student', '/app');
    await expect(page.locator('main h1')).toBeVisible();
    const teacher = await teacherSession(browser, baseURL!, { instant: true });
    await topUp(page, 50);

    await openBooking(page);
    await pickSingle50(page);
    await page.getByTestId('booking-submit').click();
    await expect(page.getByTestId('booking-done')).toContainText(
      'Your lesson with Ada Admin is booked',
    );

    await page.goto('/app/lessons');
    await expect(page.getByTestId('lesson-status')).toHaveText('Confirmed');
    // The teacher's name in the lesson title links to the profile.
    await page.getByTestId('lesson-card').getByRole('link', { name: 'Ada Admin' }).click();
    await expect(page.getByTestId('teacher-name')).toHaveText('Ada Admin');
    await page.goBack();
    // Within 24 hours the student cannot cancel; the page says so. (The first free time is soon.)
    await expect(page.getByTestId('cancel')).toHaveCount(0);
    await expect(page.getByText('cannot be cancelled within 24 hours')).toBeVisible();

    await page.goto('/app/teachers');
    const mine = page.getByTestId('my-teacher');
    await expect(mine).toContainText('Ada Admin');
    await expect(mine).toContainText('1 lesson');
    await mine.getByRole('heading', { name: 'Ada Admin' }).getByRole('link').click();
    await expect(page.getByTestId('teacher-name')).toHaveText('Ada Admin');
    await page.goBack();
    // Book again opens the booking page for that teacher.
    await mine.getByRole('link', { name: 'Book again' }).click();
    await expect(page).toHaveURL(/\/app\/book\//);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Ada Admin');

    // The teacher was told, and can cancel at any time with a full refund.
    await teacher.page.goto('/teach');
    await expect(teacher.page.getByTestId('notifications-card')).toContainText(
      'Ela Student booked a lesson',
    );
    await teacher.page.goto('/teach/lessons');
    // Cancel is in the row's menu, as on the student's list; the dialog says what goes back.
    await teacher.page.getByTestId('lesson-menu').click();
    await teacher.page.getByTestId('cancel').click();
    await expect(teacher.page.getByRole('alertdialog')).toContainText('Ela Student gets');
    await teacher.page.getByTestId('confirm-cancel').click();
    await expect(teacher.page.getByTestId('lesson-status')).toHaveText('Cancelled by teacher');
    await page.goto('/app');
    await expect(wallet(page)).toHaveAccessibleName('Wallet balance: 50 credits');
    await page.getByTestId('notifications-bell').click();
    await expect(page.getByRole('link', { name: /cancelled the lesson/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await teacher.context.close();
  });

  test('declining a request gives the credits back', async ({ page, browser, baseURL }) => {
    test.setTimeout(150_000);
    await signInAs(page, 'student', '/app');
    await expect(page.locator('main h1')).toBeVisible();
    const teacher = await teacherSession(browser, baseURL!);
    await topUp(page, 25);
    await openBooking(page);
    await pickSingle50(page);
    await page.getByTestId('booking-submit').click();
    await expect(page.getByTestId('booking-done')).toBeVisible();
    await expect(wallet(page)).toHaveAccessibleName('Wallet balance: 5 credits');

    await teacher.page.reload();
    // Decline asks first and takes an optional reason, which the student sees.
    await teacher.page.getByTestId('decline').click();
    const dialog = teacher.page.getByRole('alertdialog');
    await expect(dialog).toContainText('Decline the request from Ela Student?');
    await dialog.getByLabel('Reason (optional)').fill('Fully booked this week');
    await dialog.getByTestId('confirm-decline').click();
    await expect(teacher.page.getByTestId('no-requests')).toBeVisible();

    await page.goto('/app/lessons');
    await expect(page.getByTestId('lesson-status')).toHaveText('Declined');
    await expect(page.getByTestId('lesson-card')).toContainText('Fully booked this week');
    await expect(wallet(page)).toHaveAccessibleName('Wallet balance: 25 credits');
    await teacher.context.close();
  });

  test('the teacher proposes another time and the student accepts it', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(150_000);
    await signInAs(page, 'student', '/app');
    await expect(page.locator('main h1')).toBeVisible();
    const teacher = await teacherSession(browser, baseURL!);
    await topUp(page, 25);
    await openBooking(page);
    await pickSingle50(page);
    await page.getByTestId('booking-submit').click();
    await expect(page.getByTestId('booking-done')).toBeVisible();

    await teacher.page.reload();
    await teacher.page.getByTestId('propose').click();
    await teacher.page.getByRole('button', { name: 'Next week' }).click();
    await teacher.page.getByTestId('slot').first().click();
    await teacher.page.getByTestId('send-proposal').click();
    await expect(teacher.page.getByTestId('lesson-proposal')).toContainText('You proposed');

    await page.goto('/app/lessons');
    await expect(page.getByTestId('lesson-proposal')).toContainText('Ada Admin proposes');
    const before = await page.getByTestId('lesson-time').textContent();
    await page.getByRole('button', { name: 'Accept new time' }).click();
    await expect(page.getByTestId('lesson-status')).toHaveText('Confirmed');
    await expect(page.getByTestId('lesson-time')).not.toHaveText(before ?? '');
    await teacher.context.close();
  });

  test('without enough credits the summary says so and Add credits comes back to the booking', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(150_000);
    await signInAs(page, 'student', '/app');
    await expect(page.locator('main h1')).toBeVisible();
    const teacher = await teacherSession(browser, baseURL!);
    await openBooking(page);
    await expect(page.getByTestId('booking-insufficient')).toContainText(
      'You do not have enough credits.',
    );
    await pickSingle50(page);
    await expect(page.getByTestId('booking-insufficient')).toContainText(
      'You need 20 credits more',
    );
    await expect(page.getByTestId('booking-submit')).toBeDisabled();

    // Add credits keeps a return link: after paying the booking is back with its choices.
    await page.getByRole('link', { name: 'Add credits' }).last().click();
    await expect(page).toHaveURL(/\/app\/wallet\/top-up\?credits=25&return=/);
    await page.getByRole('button', { name: /^Pay / }).click();
    await expect(page).toHaveURL(/\/app\/book\/.*slot=/);
    await expect(page.getByTestId('booking-insufficient')).toHaveCount(0);
    await expect(page.getByTestId('wallet-after')).toContainText('Wallet after booking: 5 of 25');
    await expect(page.getByTestId('booking-submit')).toBeEnabled();
    await teacher.context.close();
  });

  test('a trial lesson is offered once per teacher', async ({ page, browser, baseURL }) => {
    test.setTimeout(150_000);
    await signInAs(page, 'student', '/app');
    await expect(page.locator('main h1')).toBeVisible();
    const teacher = await teacherSession(browser, baseURL!, { trial: true, instant: true });
    await topUp(page, 25);
    await openBooking(page, 'trial');
    const panel = page.getByTestId('booking-panel');
    await expect(panel.getByRole('radio', { name: 'Trial lesson' })).toBeChecked();
    await expect(page.getByTestId('booking-price')).toContainText('5 credits');
    await expect(panel.getByLabel('What would you like to work on?')).toBeVisible();
    await panel.getByTestId('slot').first().click();
    await page.getByTestId('booking-submit').click();
    await expect(page.getByTestId('booking-done')).toBeVisible();
    await expect(wallet(page)).toHaveAccessibleName('Wallet balance: 20 credits');

    // The page no longer offers a trial with this teacher (the server still refuses a second one:
    // see the `lessons.book` trial tests).
    await page.reload();
    await expect(panel.getByRole('radio', { name: 'Single lesson' })).toBeChecked();
    await expect(panel.getByRole('radio', { name: 'Trial lesson' })).toHaveCount(0);
    await teacher.context.close();
  });

  test('a teacher sets weekly hours and students only see those days', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(150_000);
    await signInAs(page, 'student', '/app');
    await expect(page.locator('main h1')).toBeVisible();
    const teacher = await teacherSession(browser, baseURL!, { alwaysAvailable: false });
    await teacher.page.goto('/teach/availability');
    await expect(
      teacher.page.getByRole('heading', { level: 1, name: 'Availability' }),
    ).toBeVisible();

    // No hours yet: nothing to book.
    await openTeacher(page);
    await expect(page.getByTestId('week-empty')).toBeVisible();

    const monday = teacher.page.getByTestId('day-1');
    await expect(monday).toContainText('Not available');
    await monday.getByRole('button', { name: 'Add hours on Monday' }).click();
    await monday.getByLabel('From').fill('09:00');
    await monday.getByLabel('To').fill('12:00');
    // Overlapping hours on one day are refused.
    await monday.getByRole('button', { name: 'Add hours on Monday' }).click();
    await teacher.page.getByTestId('availability-save').click();
    // The message shows next to the day and again in the save bar.
    await expect(
      teacher.page
        .getByRole('alert')
        .filter({ hasText: 'Windows on the same day cannot overlap.' }),
    ).toBeVisible();
    await monday.getByRole('button', { name: 'Remove hours on Monday' }).last().click();
    await teacher.page.getByTestId('availability-save').click();
    await expect(teacher.page.getByTestId('availability-saved')).toBeVisible();

    // A day off.
    await teacher.page.getByRole('button', { name: 'Add exception' }).click();
    const dialog = teacher.page.getByTestId('exception-dialog');
    await dialog.getByRole('combobox', { name: 'Type' }).click();
    await teacher.page.getByRole('option', { name: 'Not available' }).click();
    await dialog.getByLabel('From', { exact: true }).fill('2030-01-07T00:00');
    await dialog.getByLabel('To', { exact: true }).fill('2030-01-08T00:00');
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(teacher.page.getByTestId('exceptions')).toContainText('Not available');
    await teacher.page.getByTestId('exceptions').getByRole('button', { name: 'Remove' }).click();
    await expect(teacher.page.getByText('No days off or extra hours.')).toBeVisible();

    await openTeacher(page);
    await page.getByTestId('booking-panel').getByRole('button', { name: '50 minutes' }).click();
    await page.getByRole('button', { name: 'Next week' }).click();
    // One day with hours; 09:00 … 11:00 are the five starts of a 50-minute lesson.
    await expect(page.getByRole('list', { name: /^Mon/ })).toHaveCount(1);
    await expect(page.getByTestId('week-slot')).toHaveCount(5);
    // A time on the profile opens the booking with that time chosen.
    await page.getByTestId('week-slot').first().click();
    await expect(page).toHaveURL(/\/app\/book\/.*length=50.*slot=/);
    await expect(page.getByTestId('slot-chosen')).toBeVisible();
    await expect(page.getByTestId('slot').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('slot')).toHaveCount(5);
    await teacher.context.close();
  });

  test('buy a package and book a lesson from it', async ({ page, browser, baseURL }) => {
    test.setTimeout(150_000);
    await signInAs(page, 'student', '/app');
    await expect(page.locator('main h1')).toBeVisible();
    const teacher = await teacherSession(browser, baseURL!, { instant: true });
    await topUp(page, 100);
    await openBooking(page);

    const packages = page.getByTestId('package-purchase');
    const five = packages.getByRole('listitem').filter({ hasText: '5 lessons of 50 minutes' });
    await expect(five).toContainText('95 credits');
    await five.getByRole('button', { name: 'Buy package' }).click();
    await five.getByRole('button', { name: 'Pay 95 credits' }).click();
    await expect(page.getByTestId('package-message')).toContainText('Package bought');
    await expect(wallet(page)).toHaveAccessibleName('Wallet balance: 5 credits');

    // The booking panel now offers the package.
    const panel = page.getByTestId('booking-panel');
    await panel.getByRole('radio', { name: /From my package \(5 left\)/ }).check();
    // The package is for 50-minute lessons, so there is no length to choose.
    await expect(panel.getByRole('button', { name: '25 minutes' })).toHaveCount(0);
    await panel.getByTestId('slot').first().click();
    await expect(page.getByTestId('booking-price')).toContainText('19 credits');
    await page.getByTestId('booking-submit').click();
    await expect(page.getByTestId('booking-done')).toBeVisible();
    await expect(wallet(page)).toHaveAccessibleName('Wallet balance: 5 credits'); // paid from the package

    await page.goto('/app/lessons');
    await expect(page.getByTestId('packages-card')).toContainText(
      '4 of 5 lessons of 50 minutes left',
    );
    await expect(page.getByTestId('packages-card')).toContainText('Ada Admin');
    await page.getByRole('button', { name: 'Extend by 3 months' }).click();
    await expect(page.getByRole('button', { name: 'Extend by 3 months' })).toHaveCount(0);
    await teacher.context.close();
  });

  test('an admin creates and turns off a commission campaign', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await signInAs(page, 'student', '/app'); // the student account must exist before anything else
    const admin = await teacherSession(browser, baseURL!, { admin: true });
    const form = admin.page.getByTestId('campaign-form');
    await expect(admin.page.getByTestId('no-campaigns')).toBeVisible();

    // Both limits empty is refused.
    await form.getByLabel('Name').fill(CAMPAIGN_NAME);
    await form.getByLabel('First day').fill('2030-01-01');
    await form.getByLabel('Last day').fill('2030-03-01');
    await form.getByLabel('New students: registered within (days)').fill('');
    await form.getByTestId('campaign-create').click();
    await expect(form.getByText('Set at least one limit.')).toBeVisible();

    await form.getByLabel('New students: registered within (days)').fill('30');
    await form.getByLabel('Single lesson (default 21%)').fill('12');
    await form.getByTestId('campaign-create').click();
    const campaign = admin.page.getByTestId('campaign');
    await expect(campaign).toContainText(CAMPAIGN_NAME);
    await expect(campaign).toContainText('students registered within 30 days');
    await expect(campaign).toContainText('Single 12%');
    await expect(campaign).toContainText('Active');
    await campaign.getByRole('button', { name: 'Turn off' }).click();
    await expect(campaign).toContainText('Off');
    await admin.context.close();
  });

  test('students and teachers cannot open the other roles’ pages', async ({ page }) => {
    await signInAs(page, 'student', '/admin/campaigns');
    await expect(page.getByTestId('no-access')).toBeVisible();
    await page.goto('/teach/availability');
    await expect(page.getByTestId('no-access')).toBeVisible();
  });

  test.describe('accessibility', () => {
    for (const theme of ['Light', 'Dark'] as const) {
      test(`booking pages have no axe violations in the ${theme} theme`, async ({
        page,
        browser,
        baseURL,
      }) => {
        test.setTimeout(240_000);
        await page.setViewportSize({ width: 1280, height: 900 });
        await signInAs(page, 'student', '/app');
        await expect(page.locator('main h1')).toBeVisible();
        await chooseTheme(page, theme);
        const teacher = await teacherSession(browser, baseURL!, { instant: true, trial: true });
        await teacher.page.getByRole('button', { name: 'Account menu' }).click();
        await teacher.page.getByRole('menuitemradio', { name: theme }).click();
        await teacher.page.keyboard.press('Escape');
        await topUp(page, 100);

        await openTeacher(page);
        await noAxeViolations(page);
        await page.getByTestId('book-trial').click();
        await expect(page.getByTestId('booking-panel')).toBeVisible();
        // Next week, so the lesson is more than 24 hours away and can still be moved or cancelled.
        await page.getByTestId('booking-panel').getByRole('button', { name: 'Next week' }).click();
        await page.getByTestId('booking-panel').getByTestId('slot').first().click();
        await page.getByLabel('What would you like to work on?').fill('Travel');
        await noAxeViolations(page);
        await page.getByTestId('booking-submit').click();
        await expect(page.getByTestId('booking-done')).toBeVisible();
        await noAxeViolations(page);

        for (const path of ['/app/lessons', '/app/teachers', '/app']) {
          await page.goto(path);
          await expect(page.locator('main h1')).toBeVisible();
          await noAxeViolations(page);
        }
        await page.goto('/app/lessons');
        await page.getByTestId('lesson-menu').first().click();
        await page.getByTestId('propose').click();
        await expect(
          page.locator('[data-testid^="propose-"][data-testid$="-picker"]').first(),
        ).toBeVisible();
        await noAxeViolations(page);

        for (const path of ['/teach', '/teach/availability', '/teach/requests', '/teach/lessons']) {
          await teacher.page.goto(path);
          await expect(teacher.page.locator('main h1')).toBeVisible();
          await noAxeViolations(teacher.page);
        }
        await teacher.page.goto('/teach/lessons');
        await teacher.page.getByTestId('lesson-menu').first().click();
        await teacher.page.getByTestId('propose').click();
        await expect(
          teacher.page.locator('[data-testid^="propose-"][data-testid$="-picker"]').first(),
        ).toBeVisible();
        await noAxeViolations(teacher.page);

        await convexRun('devTools:setRoles', {
          clerkId: process.env['E2E_ADMIN_ID'],
          roles: ['student', 'teacher', 'admin'],
        });
        await teacher.page.goto('/admin/campaigns');
        await expect(teacher.page.locator('main h1')).toBeVisible();
        await noAxeViolations(teacher.page);
        await closeAll(teacher.context);
      });
    }
  });
});

async function closeAll(context: BrowserContext) {
  await context.close();
}
