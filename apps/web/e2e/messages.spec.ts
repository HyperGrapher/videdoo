import type { Browser, Page } from '@playwright/test';
import { convexRun } from './support/clerk-users';
import { authTest as test, chooseTheme, expect, signInAs } from './support/fixtures';
import { noAxeViolations } from './support/axe';

/** The admin account becomes a listed teacher ("Ada Admin") in a second browser session. */
async function teacherSession(browser: Browser, baseURL: string) {
  const context = await browser.newContext({ baseURL, colorScheme: 'light' });
  const page = await context.newPage();
  await signInAs(page, 'admin', '/app');
  await expect(page.locator('main h1')).toBeVisible();
  await convexRun('devTools:makeTeacher', {
    clerkId: process.env['E2E_ADMIN_ID'],
    headline: 'Friendly Turkish for travellers',
    lesson25Cents: 1000,
    lesson50Cents: 2000,
    alwaysAvailable: true,
    instantBooking: false,
  });
  await page.goto('/teach/messages');
  return { page, context };
}

const composer = (page: Page) => page.getByLabel('Write a message');
const thread = (page: Page) => page.getByTestId('thread');

async function writeMessage(page: Page, text: string) {
  await composer(page).fill(text);
  await page.getByRole('button', { name: 'Send' }).click();
}

test.describe('messages', () => {
  test.beforeEach(async () => {
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_STUDENT_ID'] });
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_ADMIN_ID'] });
  });

  test('a student writes from the profile, the teacher answers, and contact details are removed', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await signInAs(page, 'student', '/app');
    await expect(page.locator('main h1')).toBeVisible();
    const teacher = await teacherSession(browser, baseURL!);
    await expect(teacher.page.getByTestId('messages-empty')).toBeVisible();

    // From the profile.
    await page.goto('/teachers');
    await page
      .getByRole('link', { name: /Ada Admin/ })
      .first()
      .click();
    await page.getByTestId('message-button').click();
    await expect(page).toHaveURL(/\/app\/messages\?c=/);
    await expect(thread(page)).toContainText('Ada Admin');
    await expect(
      thread(page).getByRole('log', { name: 'Conversation with Ada Admin' }),
    ).toBeVisible();
    await expect(thread(page)).toContainText('Until your first paid lesson together');
    // "View profile" opens the teacher's public profile (it links to the profile, not the user).
    await thread(page).getByRole('link', { name: 'View profile' }).click();
    await expect(page.getByTestId('teacher-name')).toHaveText('Ada Admin');
    await page.goBack();
    await expect(thread(page)).toBeVisible();

    await writeMessage(page, 'Hello Ada, I want to practise travel talk');
    await expect(thread(page).getByRole('log')).toContainText('Hello Ada');
    await expect(composer(page)).toHaveValue('');

    // Contact details are taken out and the sender is told.
    await writeMessage(page, 'Mail me at ela@mail.org or call +90 555 123 45 67 please');
    await expect(page.getByTestId('composer-status')).toContainText('Contact details were removed');
    const log = thread(page).getByRole('log');
    await expect(log).toContainText('please');
    await expect(log).not.toContainText('ela@mail.org');
    await expect(log).not.toContainText('555');

    // A message with only contact details is refused.
    await writeMessage(page, 'ela@mail.org');
    await expect(page.getByRole('alert')).toContainText('only had contact details');

    // The teacher: unread badge on the top bar and in the list, then reads and answers.
    await teacher.page.goto('/teach');
    await expect(teacher.page.getByTestId('messages-link')).toHaveAccessibleName(
      'Messages, 2 unread',
    );
    await teacher.page.getByTestId('messages-link').click();
    const row = teacher.page.getByTestId('conversation-list').getByRole('link');
    await expect(row).toContainText('Ela Student');
    await expect(row).toContainText('2 unread messages');
    await row.click();
    await expect(thread(teacher.page).getByRole('log')).toContainText('Hello Ada');
    await expect(teacher.page.getByTestId('messages-link')).toHaveAccessibleName('Messages');
    await writeMessage(teacher.page, 'Hi Ela, happy to help!');

    // The student sees the answer without reloading, and the bell and badge show it.
    await expect(thread(page).getByRole('log')).toContainText('happy to help');
    await expect(page.getByTestId('messages-link')).toHaveAccessibleName('Messages');
    await page.goto('/app');
    await expect(page.getByTestId('notifications-bell')).toHaveAccessibleName(
      'Notifications, 1 unread',
    );
    await page.getByTestId('notifications-bell').click();
    await page.getByRole('link', { name: /Ada Admin sent you a message\./ }).click();
    await expect(page).toHaveURL(/\/app\/messages\?c=/);
    await expect(thread(page)).toBeVisible();

    await teacher.context.close();
  });

  test('blocking stops messages, and a message can be reported', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await signInAs(page, 'student', '/app');
    await expect(page.locator('main h1')).toBeVisible();
    const teacher = await teacherSession(browser, baseURL!);

    await page.goto('/teachers');
    await page
      .getByRole('link', { name: /Ada Admin/ })
      .first()
      .click();
    await page.getByTestId('message-button').click();
    await writeMessage(page, 'Hello Ada');
    await expect(thread(page).getByRole('log')).toContainText('Hello Ada');

    // The teacher reports the student's message, then blocks the student.
    await teacher.page.goto('/teach/messages');
    await teacher.page.getByTestId('conversation-list').getByRole('link').click();
    await teacher.page.getByRole('button', { name: 'Report' }).click();
    await teacher.page.getByLabel('What is wrong? (optional)').fill('Spam');
    await teacher.page.getByRole('button', { name: 'Send report' }).click();
    await expect(teacher.page.getByText('Thank you. We will look at it.')).toBeVisible();
    // Block and Report live in the thread's overflow menu.
    await teacher.page.getByTestId('thread-menu').click();
    await teacher.page.getByRole('menuitem', { name: 'Block' }).click();
    await expect(teacher.page.getByTestId('blocked-note')).toContainText(
      'You blocked Ela Student. Unblock to write again.',
    );
    await expect(composer(teacher.page)).toHaveCount(0);

    // The student cannot write any more.
    await expect(page.getByTestId('blocked-note')).toContainText('You cannot write to Ada Admin.');
    await expect(composer(page)).toHaveCount(0);

    // Unblocking brings the composer back on both sides.
    await teacher.page.getByTestId('thread-menu').click();
    await teacher.page.getByRole('menuitem', { name: 'Unblock' }).click();
    await expect(composer(teacher.page)).toBeVisible();
    await expect(composer(page)).toBeVisible();

    await teacher.context.close();
  });

  for (const theme of ['Light', 'Dark'] as const) {
    test(`the message list, a conversation and the bell have no axe violations in the ${theme.toLowerCase()} theme`, async ({
      page,
      browser,
      baseURL,
    }) => {
      test.setTimeout(180_000);
      await signInAs(page, 'student', '/app');
      await expect(page.locator('main h1')).toBeVisible();
      const teacher = await teacherSession(browser, baseURL!);
      await page.goto('/teachers');
      await page
        .getByRole('link', { name: /Ada Admin/ })
        .first()
        .click();
      await page.getByTestId('message-button').click();
      await writeMessage(page, 'Hello Ada');
      await expect(thread(page).getByRole('log')).toContainText('Hello Ada');
      await chooseTheme(page, theme);
      await noAxeViolations(page);

      await page.goto('/app/messages');
      await expect(page.getByTestId('conversation-list')).toBeVisible();
      await noAxeViolations(page);

      await page.getByTestId('notifications-bell').click();
      await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeVisible();
      await noAxeViolations(page);
      await teacher.context.close();
    });
  }
});

test.describe('e-mail and calendar settings', () => {
  test.beforeEach(async () => {
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_STUDENT_ID'] });
  });

  test('e-mails can be turned off, and the calendar link can be copied and reset', async ({
    page,
    context,
    request,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await signInAs(page, 'student', '/app/settings');
    const emails = page.getByRole('checkbox', {
      name: 'E-mail me about lessons, packages and new messages',
    });
    await expect(emails).toBeChecked();
    await emails.click();
    await expect(emails).not.toBeChecked();
    await page.reload();
    await expect(emails).not.toBeChecked();

    const url = page.getByLabel('Calendar link', { exact: true });
    await expect(url).toHaveValue(/\/calendar\/[0-9a-f]{64}\.ics$/);
    const first = await url.inputValue();
    expect((await request.get(first)).status()).toBe(200);
    const body = await (await request.get(first)).text();
    expect(body).toContain('BEGIN:VCALENDAR');

    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.getByTestId('calendar-status')).toHaveText('Link copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(first);

    await expect(page.getByRole('link', { name: 'Add to Google Calendar' })).toHaveAttribute(
      'href',
      /calendar\.google\.com.*webcal/,
    );
    await expect(page.getByRole('link', { name: 'Add to Outlook' })).toHaveAttribute(
      'href',
      /outlook\.live\.com.*addfromweb/,
    );

    // Reset asks first: the old link stops working.
    await page.getByRole('button', { name: 'Reset link' }).click();
    await page.getByTestId('calendar-reset-confirm').click();
    await expect(page.getByTestId('calendar-status')).toContainText('New link created');
    await expect(url).not.toHaveValue(first);
    expect((await request.get(first)).status()).toBe(404);
    expect((await request.get(await url.inputValue())).status()).toBe(200);
  });

  for (const theme of ['Light', 'Dark'] as const) {
    test(`the settings page has no axe violations in the ${theme.toLowerCase()} theme`, async ({
      page,
    }) => {
      await signInAs(page, 'student', '/app/settings');
      await expect(page.getByTestId('calendar-card')).toBeVisible();
      await chooseTheme(page, theme);
      await noAxeViolations(page);
    });
  }
});
