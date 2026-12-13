import type { Browser, Page } from '@playwright/test';
import { noAxeViolations } from './support/axe';
import { convexRun } from './support/clerk-users';
import { authTest as test, chooseTheme, expect, signInAs } from './support/fixtures';

/**
 * After a lesson (M13): confirming and rating, reporting a problem and settling it, the no-show
 * buttons, public reviews and their moderation. The admin test account is the teacher too, as in
 * call.spec.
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

async function seedLesson(options: Record<string, unknown> = {}) {
  return (await convexRun('devTools:seedPaidLesson', {
    teacherClerkId: teacherId(),
    studentClerkId: studentId(),
    ...options,
  })) as string;
}

interface Money {
  status: string;
  escrow: number;
  teacher: number;
  student: number;
  holdback: number;
  balanced: boolean;
}
const money = async (lessonId: string) =>
  (await convexRun('devTools:lessonMoney', {
    lessonId,
    teacherClerkId: teacherId(),
    studentClerkId: studentId(),
  })) as Money;

/** Picks an option of a Base UI select by its trigger id and the option's text. */
async function choose(page: Page, id: string, option: string) {
  await page.locator(`#${id}`).click();
  await page.getByRole('option', { name: option }).click();
}

const card = (page: Page) => page.getByTestId('lesson-card').first();
/** The status on the student's page of a finished lesson. */
const pageStatus = (page: Page) => page.getByTestId('lesson-page-status');

test.describe('after the lesson', () => {
  test.setTimeout(240_000);

  test.beforeEach(async ({ browser, baseURL }) => {
    await seedPeople(browser, baseURL!);
  });

  test('the student confirms and rates: the teacher is paid, the rating is private', async ({
    page,
  }) => {
    const lessonId = await seedLesson();
    await signInAs(page, 'student', `/lesson/${lessonId}`);
    await expect(pageStatus(page)).toHaveAttribute('data-status', 'awaiting_confirmation');
    await expect(page.getByTestId('confirm-panel')).toBeVisible();
    await noAxeViolations(page);
    await chooseTheme(page, 'Dark');
    await noAxeViolations(page);
    await chooseTheme(page, 'Light');

    await page.getByTestId('star-5').check({ force: true });
    await page.getByTestId('confirm-lesson').click();
    await expect(pageStatus(page)).toHaveAttribute('data-status', 'completed');
    // 20 credits: 420 fee, 100 held back until the recording is in, 1480 to the teacher.
    expect(await money(lessonId)).toMatchObject({
      status: 'completed',
      escrow: 0,
      student: 0,
      teacher: 1480,
      holdback: 100,
      balanced: true,
    });

    await signInAs(page, 'admin', '/teach/reviews');
    await expect(page.getByTestId('rating-average')).toHaveText('5.0');
    await noAxeViolations(page);
  });

  test('a problem is agreed between the two: part of the price comes back', async ({
    page,
    browser,
    baseURL,
  }) => {
    const lessonId = await seedLesson();
    await signInAs(page, 'student', `/lesson/${lessonId}`);
    await page.getByTestId('report-problem').click();
    await expect(page.getByTestId('issue-form')).toBeVisible();
    await noAxeViolations(page);
    await page
      .getByLabel('Note (optional)')
      .fill('The sound kept breaking up. Call me on +90 555 123 45 67');
    await page.getByTestId('issue-submit').click();
    await expect(pageStatus(page)).toHaveAttribute('data-status', 'in_issue');
    await expect(page.getByTestId('issue-proposal')).toContainText(
      'Refund part of the price (50%)',
    );
    await expect(page.getByTestId('issue-panel')).not.toContainText('555');
    await noAxeViolations(page);

    const teacherContext = await browser.newContext({ baseURL });
    const teacher = await teacherContext.newPage();
    try {
      await signInAs(teacher, 'admin', '/teach/lessons');
      await expect(teacher.getByTestId('issue-panel')).toBeVisible();
      await teacher.getByTestId('issue-accept').click();
      await expect(card(teacher)).toHaveAttribute('data-status', 'resolved');
    } finally {
      await teacherContext.close();
    }
    // Half back to the student; the other 1000: 210 fee, 50 held back, 740 to the teacher.
    expect(await money(lessonId)).toMatchObject({
      status: 'resolved',
      escrow: 0,
      student: 1000,
      teacher: 740,
      holdback: 50,
      balanced: true,
    });
    await expect(pageStatus(page)).toHaveAttribute('data-status', 'resolved');
    await expect(page.getByTestId('issue-resolution')).toContainText('agreed by both');
  });

  test('a counter-proposal can go to an admin, whose decision is final', async ({
    page,
    browser,
    baseURL,
  }) => {
    const lessonId = await seedLesson();
    await signInAs(page, 'student', `/lesson/${lessonId}`);
    await page.getByTestId('report-problem').click();
    await page.getByTestId('issue-submit').click();
    await expect(pageStatus(page)).toHaveAttribute('data-status', 'in_issue');

    const teacherContext = await browser.newContext({ baseURL });
    const teacher = await teacherContext.newPage();
    try {
      await signInAs(teacher, 'admin', '/teach/lessons');
      await teacher.getByTestId('issue-counter').click();
      await choose(teacher, `counter-${lessonId}-proposal`, 'Pay the teacher in full');
      await teacher.getByTestId('issue-submit').click();
      await expect(teacher.getByTestId('issue-panel')).toContainText('Counter-proposal made');
    } finally {
      await teacherContext.close();
    }

    await expect(page.getByTestId('issue-escalate')).toBeVisible();
    await page.getByTestId('issue-escalate').click();
    await expect(page.getByTestId('issue-panel')).toContainText('With an admin');

    await signInAs(page, 'admin', '/admin/issues');
    await expect(page.getByTestId('admin-issue')).toHaveCount(1);
    await expect(page.getByTestId('admin-issue')).toContainText('Ada Admin and Ela Student');
    await noAxeViolations(page);
    await choose(page, `decide-${await issueIdOf(page)}-proposal`, 'Refund the student in full');
    await page.getByTestId('issue-submit').click();
    await expect(page.getByTestId('issues-empty')).toBeVisible();
    expect(await money(lessonId)).toMatchObject({
      status: 'resolved',
      escrow: 0,
      student: 2000,
      teacher: 0,
      balanced: true,
    });
    await page.goto('/admin/issues?status=resolved');
    await expect(page.getByTestId('admin-issue-resolution')).toContainText('decided by an admin');
  });

  test('the student can report that the teacher did not come: the credits come back', async ({
    page,
  }) => {
    const lessonId = await seedLesson({ status: 'confirmed', startedAgoMin: 20 });
    await signInAs(page, 'student', '/app/lessons');
    await expect(card(page)).toHaveAttribute('data-status', 'confirmed');
    await page.getByTestId('report-absence').click();
    await expect(card(page)).toHaveAttribute('data-status', 'no_show_teacher');
    expect(await money(lessonId)).toMatchObject({
      escrow: 0,
      student: 2000,
      teacher: 0,
      balanced: true,
    });
  });

  test('the no-show button waits for 15 minutes after the start', async ({ page }) => {
    await seedLesson({ status: 'confirmed', startedAgoMin: 5 });
    await signInAs(page, 'student', '/app/lessons');
    await expect(card(page)).toHaveAttribute('data-status', 'confirmed');
    await expect(page.getByTestId('report-absence')).toHaveCount(0);
  });

  test('after three lessons a student writes a public review, which an admin can hide', async ({
    page,
    browser,
    baseURL,
  }) => {
    await seedLesson({ status: 'completed' });
    await seedLesson({ status: 'completed' });
    await signInAs(page, 'student', '/app/lessons');
    // Two lessons are not enough.
    await page.getByRole('link', { name: 'Ada Admin' }).first().click();
    await expect(page.getByTestId('review-locked')).toBeVisible();
    await expect(page.getByTestId('no-reviews')).toBeVisible();

    await seedLesson({ status: 'completed' });
    await page.reload();
    await expect(page.getByTestId('review-form')).toBeVisible();
    await page.getByTestId('star-4').check({ force: true });
    await page.getByLabel('Your review').fill('Patient and clear. Write me on teacher@example.com');
    await noAxeViolations(page);
    await page.getByTestId('review-submit').click();
    await expect(page.getByTestId('review-message')).toHaveText('Your review is saved.');
    await expect(page.getByTestId('review')).toContainText('Ela Student');
    await expect(page.getByTestId('review')).toContainText('Patient and clear.');
    await expect(page.getByTestId('review')).not.toContainText('example.com');
    await chooseTheme(page, 'Dark');
    await noAxeViolations(page);
    await chooseTheme(page, 'Light');

    const adminContext = await browser.newContext({ baseURL });
    const admin = await adminContext.newPage();
    try {
      await signInAs(admin, 'admin', '/teach/reviews');
      await expect(admin.getByTestId('review')).toContainText('Patient and clear.');
      await admin.goto('/admin/reviews');
      await expect(admin.getByTestId('admin-review')).toHaveCount(1);
      await noAxeViolations(admin);
      await admin.getByTestId('toggle-review').click();
      await expect(admin.getByTestId('admin-review')).toHaveAttribute('data-status', 'hidden');
    } finally {
      await adminContext.close();
    }
    await page.reload();
    await expect(page.getByTestId('no-reviews')).toBeVisible();
    await expect(page.getByText('An admin has hidden this review')).toBeVisible();
  });
});

/** The id of the issue on the admin page (its decision form is named after it). */
async function issueIdOf(page: Page): Promise<string> {
  const id = await page.locator('[id^="decide-"][id$="-proposal"]').first().getAttribute('id');
  return id!.replace(/^decide-/, '').replace(/-proposal$/, '');
}
