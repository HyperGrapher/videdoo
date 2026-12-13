import type { Browser, BrowserContext, Page } from '@playwright/test';
import { convexRun } from './clerk-users';
import { expect, signInAs } from './fixtures';

/** A studio (the admin user as teacher) and a room (the student) for one lesson that has started. */
export interface Rig {
  teacher: Page;
  student: Page;
  teacherContext: BrowserContext;
  studentContext: BrowserContext;
  lessonId: string;
}

export async function openRig(
  browser: Browser,
  baseURL: string,
  options: { startsInMin?: number; durationMin?: 25 | 50 } = {},
): Promise<Rig> {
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
  const lessonId = (await convexRun('devTools:createTestLesson', {
    teacherClerkId: process.env['E2E_ADMIN_ID'],
    studentClerkId: process.env['E2E_STUDENT_ID'],
    startsInMin: options.startsInMin ?? -1,
    durationMin: options.durationMin ?? 25,
  })) as string;
  return {
    teacher: teacher.page,
    student: student.page,
    teacherContext: teacher.context,
    studentContext: student.context,
    lessonId,
  };
}

export async function closeRig(rig: Rig) {
  await rig.teacherContext.close();
  await rig.studentContext.close();
}

export async function join(page: Page, path: string) {
  await page.goto(path);
  const button = page.getByTestId('join-lesson');
  await expect(button).toBeEnabled({ timeout: 20_000 });
  await button.click();
}

export const joinStudent = (rig: Rig) => join(rig.student, `/lesson/${rig.lessonId}`);
export const joinTeacher = (rig: Rig) => join(rig.teacher, `/studio/${rig.lessonId}`);

export async function joinBoth(rig: Rig) {
  await joinTeacher(rig);
  await joinStudent(rig);
}

export const detail = (page: Page, name: string) => page.getByTestId(`detail-${name}`);

export async function number(page: Page, name: string): Promise<number> {
  const text = (await detail(page, name).textContent()) ?? '0';
  return Number.parseInt(text, 10) || 0;
}

export async function expectConnected(page: Page) {
  await expect(detail(page, 'Link')).toHaveText('connected', { timeout: 30_000 });
}

export async function expectFramesFlowing(page: Page) {
  await expect
    .poll(() => page.getByTestId('remote-video').evaluate((v: HTMLVideoElement) => v.videoWidth), {
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
  const before = await number(page, 'Video frames received');
  await expect
    .poll(() => number(page, 'Video frames received'), { timeout: 15_000 })
    .toBeGreaterThan(before);
}
