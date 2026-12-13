import type { Browser, BrowserContext, Page } from '@playwright/test';
import { convexRun } from './support/clerk-users';
import { authTest as test, expect, signInAs } from './support/fixtures';
import { expectGoodWalk, tabThrough } from './support/keyboard';

/**
 * Keyboard-only walk-through (decision G6, plan/09 M15): sign-up, the app pages, booking, the
 * lesson room and the studio. Tab from the top of each page, and every stop must be on screen,
 * named and show the focus; the walk must end (no keyboard trap). Colour contrast in both web
 * themes is checked by the axe tests of every page; the desktop dark theme by studio.spec.
 */
test.describe('keyboard only', () => {
  test.setTimeout(240_000);

  test('the walk-through finds a missing focus indicator, a missing name and a trap', async ({
    page,
  }) => {
    await page.setContent(`
      <style>button { outline: none; box-shadow: none } a:focus { outline: 2px solid blue }</style>
      <button id="plain">No ring</button>
      <button id="empty"></button>
      <a href="#" id="good">Good link</a>`);
    const stops = await tabThrough(page);
    expect(stops.map((stop) => [stop.indicator, stop.name === ''])).toEqual([
      [false, false],
      [false, true],
      [true, false],
    ]);
    expect(() => expectGoodWalk(stops, { min: 1 })).toThrow();
    // A page that keeps focus on itself never ends the walk early: the tab limit is what stops it.
    await page.setContent(
      `<a href="#" id="a" style="outline:2px solid" onblur="setTimeout(() => this.focus())">Trap</a>`,
    );
    const trapped = await tabThrough(page, 10);
    expect(trapped.length).toBeLessThanOrEqual(1);
  });

  test('the public pages, with a teacher in the list', async ({ browser, baseURL }) => {
    // A listed teacher, so /teachers has a card to walk through (a card shows its focus on the card).
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_ADMIN_ID'] });
    const signedIn = await browser.newContext({ baseURL });
    const first = await signedIn.newPage();
    await signInAs(first, 'admin', '/app');
    await expect(first.locator('main h1')).toBeVisible();
    await signedIn.close();
    await convexRun('devTools:makeTeacher', {
      clerkId: process.env['E2E_ADMIN_ID'],
      headline: 'Friendly Turkish for travellers',
      lesson25Cents: 1000,
      lesson50Cents: 2000,
      alwaysAvailable: true,
    });
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    try {
      for (const path of ['/', '/sign-in', '/sign-up', '/teachers']) {
        await page.goto(path);
        await expect(page.locator('main')).toBeVisible();
        // The list comes from Convex after the first paint: wait for the card before walking.
        if (path === '/teachers') await expect(page.getByText('Ada Admin').first()).toBeVisible();
        const stops = await tabThrough(page);
        if (path === '/teachers') {
          expect(stops.some((stop) => stop.where.includes('Ada Admin'))).toBe(true);
        }
        expectGoodWalk(stops, { skipLink: true });
      }
    } finally {
      await context.close();
      await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_ADMIN_ID'] });
    }
  });

  test('sign-up: the adult checkbox is reached and toggled with the keyboard', async ({ page }) => {
    await page.goto('/sign-up');
    const checkbox = page.getByRole('checkbox');
    await expect(checkbox).toBeVisible();
    for (let tabs = 0; tabs < 15; tabs += 1) {
      await page.keyboard.press('Tab');
      if (await checkbox.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(checkbox).toBeFocused();
    await page.keyboard.press('Space');
    await expect(checkbox).toBeChecked();
    // The sign-up form only appears after this, and it can be reached without the mouse.
    await expect(page.locator('.cl-rootBox').first()).toBeVisible({ timeout: 15_000 });
  });

  test('the signed-in pages of a student', async ({ page }) => {
    await signInAs(page, 'student', '/app');
    for (const path of ['/app', '/app/wallet', '/app/settings', '/app/lessons', '/app/messages']) {
      await page.goto(path);
      await expect(page.locator('main h1').first()).toBeVisible();
      expectGoodWalk(await tabThrough(page), { skipLink: true });
    }
  });

  test('the admin pages', async ({ page }) => {
    await signInAs(page, 'admin', '/admin');
    await convexRun('devTools:setRoles', {
      clerkId: process.env['E2E_ADMIN_ID'],
      roles: ['student', 'teacher', 'admin'],
    });
    for (const path of ['/admin', '/admin/payouts', '/admin/ledger', '/admin/settings']) {
      await page.goto(path);
      await expect(page.locator('main h1').first()).toBeVisible();
      expectGoodWalk(await tabThrough(page), { skipLink: true });
    }
  });
});

async function openRig(browser: Browser, baseURL: string) {
  await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_STUDENT_ID'] });
  await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_ADMIN_ID'] });
  const make = async (key: 'admin' | 'student') => {
    const context = await browser.newContext({
      baseURL,
      colorScheme: 'light',
      permissions: ['camera', 'microphone'],
    });
    const page = await context.newPage();
    await signInAs(page, key, '/app');
    await expect(page.locator('main h1')).toBeVisible();
    return { context, page };
  };
  const teacher = await make('admin');
  const student = await make('student');
  await convexRun('devTools:makeTeacher', {
    clerkId: process.env['E2E_ADMIN_ID'],
    headline: 'Friendly Turkish for travellers',
    lesson25Cents: 1000,
    lesson50Cents: 2000,
    alwaysAvailable: true,
  });
  await convexRun('devTools:setRoles', {
    clerkId: process.env['E2E_ADMIN_ID'],
    roles: ['student', 'teacher', 'admin'],
  });
  const lessonId = (await convexRun('devTools:createTestLesson', {
    teacherClerkId: process.env['E2E_ADMIN_ID'],
    studentClerkId: process.env['E2E_STUDENT_ID'],
    startsInMin: -1,
    durationMin: 25,
  })) as string;
  return { teacher, student, lessonId };
}

async function closeAll(contexts: BrowserContext[]) {
  for (const context of contexts) await context.close();
}

async function join(page: Page, path: string) {
  await page.goto(path);
  const button = page.getByTestId('join-lesson');
  await expect(button).toBeEnabled({ timeout: 20_000 });
  return button;
}

test.describe('keyboard only: lesson room and studio', () => {
  test.setTimeout(240_000);

  test('the room before and after joining, and the studio', async ({ browser, baseURL }) => {
    const rig = await openRig(browser, baseURL!);
    try {
      // The room's lobby: device check and the join button.
      const studentJoin = await join(rig.student.page, `/lesson/${rig.lessonId}`);
      expectGoodWalk(await tabThrough(rig.student.page));
      // The join button is reachable and starts the call from the keyboard.
      await studentJoin.focus();
      await rig.student.page.keyboard.press('Enter');
      await expect(rig.student.page.getByTestId('lesson-timer')).toBeVisible({ timeout: 30_000 });
      expectGoodWalk(await tabThrough(rig.student.page));

      const teacherJoin = await join(rig.teacher.page, `/studio/${rig.lessonId}`);
      expectGoodWalk(await tabThrough(rig.teacher.page));
      await teacherJoin.focus();
      await rig.teacher.page.keyboard.press('Enter');
      await expect(rig.teacher.page.getByTestId('lesson-timer')).toBeVisible({ timeout: 30_000 });
      expectGoodWalk(await tabThrough(rig.teacher.page));
    } finally {
      await closeAll([rig.teacher.context, rig.student.context]);
    }
  });
});
