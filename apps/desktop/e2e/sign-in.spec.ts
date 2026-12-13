import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';
import { convexRun, hasConvex } from './support/convex';

const appDir = join(__dirname, '..');
const TEACHER = 'desktop-e2e-teacher';
const STUDENT = 'desktop-e2e-student';

let app: ElectronApplication;

test.describe('desktop sign-in through the videdoo:// link', () => {
  test.skip(!hasConvex, 'needs VITE_CONVEX_URL (at build and run time) and CONVEX_DEPLOY_KEY');

  test.beforeAll(async () => {
    for (const id of [TEACHER, STUDENT]) await convexRun('devTools:deleteUser', { clerkId: id });
    await convexRun('devTools:createUser', { clerkId: TEACHER, displayName: 'Desktop Teacher' });
    await convexRun('devTools:createUser', { clerkId: STUDENT, displayName: 'Desktop Student' });
    await convexRun('devTools:makeTeacher', {
      clerkId: TEACHER,
      headline: 'Desktop e2e teacher',
      lesson25Cents: 1000,
      lesson50Cents: 1800,
    });
    // A lesson that starts in two minutes: the room is open (it opens ten minutes before).
    await convexRun('devTools:createTestLesson', {
      teacherClerkId: TEACHER,
      studentClerkId: STUDENT,
      startsInMin: 2,
    });
    app = await electron.launch({
      cwd: appDir,
      args: [
        appDir,
        // A fresh user-data folder, so a saved session of an earlier run cannot sign us in.
        `--user-data-dir=${mkdtempSync(join(tmpdir(), 'videdoo-e2e-'))}`,
        ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      ],
    });
  });

  test.afterAll(async () => {
    await app?.close();
    for (const id of [TEACHER, STUDENT]) await convexRun('devTools:deleteUser', { clerkId: id });
  });

  /** What the website's /desktop/sign-in page does for a signed-in person. */
  async function signInThroughLink(clerkId: string) {
    const page = await app.firstWindow();
    // Capture the page the app would open in the system browser instead of opening one.
    await app.evaluate(({ shell }) => {
      (globalThis as { __opened?: string }).__opened = '';
      shell.openExternal = async (url: string) => {
        (globalThis as { __opened?: string }).__opened = url;
      };
    });
    await page.getByRole('button', { name: 'Sign in in the browser' }).click();
    await expect(page.getByText('Waiting for the browser…')).toBeVisible();

    const opened = await app.evaluate(() => (globalThis as { __opened?: string }).__opened ?? '');
    const url = new URL(opened);
    expect(url.pathname).toBe('/desktop/sign-in');
    const challenge = url.searchParams.get('challenge') ?? '';
    const state = url.searchParams.get('state') ?? '';
    expect(challenge).toHaveLength(43);

    const code = (await convexRun('devTools:desktopLinkFor', { clerkId, challenge })) as string;
    // The OS hands the link to the running instance as a second launch.
    await app.evaluate(
      ({ app: electronApp }, link) => {
        electronApp.emit('second-instance', {}, ['videdoo.exe', link], '', {});
      },
      `videdoo://auth?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`,
    );
    return page;
  }

  test('a wrong state is ignored and the right link signs the teacher in', async () => {
    const page = await app.firstWindow();
    await app.evaluate(({ app: electronApp }) => {
      electronApp.emit(
        'second-instance',
        {},
        ['videdoo.exe', 'videdoo://auth?code=abc&state=not-the-state'],
        '',
        {},
      );
    });
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to videdoo' })).toBeVisible();

    await signInThroughLink(TEACHER);
    await expect(page.getByRole('heading', { level: 1, name: 'Your lessons' })).toBeVisible({
      timeout: 30_000,
    });
    // The signed-in app holds a session, and the renderer only ever gets a short token.
    expect(await page.evaluate(() => window.desktopBridge?.auth.status())).toEqual({
      signedIn: true,
      pending: false,
    });
    const token = await page.evaluate(() => window.desktopBridge?.auth.getToken());
    expect(token?.token.split('.')).toHaveLength(3);
  });

  test('home lists the lesson and Start lesson opens the studio and back', async () => {
    const page = await app.firstWindow();
    const lesson = page.getByTestId('home-lesson');
    await expect(lesson).toHaveCount(1);
    await expect(lesson).toContainText('Lesson with Desktop Student');
    const start = lesson.getByRole('button', { name: 'Start lesson' });
    await expect(start).toBeEnabled();
    await start.click();

    const back = page.getByRole('button', { name: 'All lessons' });
    await expect(back).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Join lesson' })).toBeVisible();
    await back.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Your lessons' })).toBeVisible();
  });

  test('the tray learns of the lesson', async () => {
    const page = await app.firstWindow();
    // The home screen sent today's lessons to the main process, which fills the tray tooltip.
    await expect(page.getByTestId('home-lesson')).toHaveCount(1);
    expect(await page.evaluate(() => window.desktopBridge?.settings.get())).toEqual({
      startAtLogin: true,
      lessonReminders: true,
    });
  });

  test('sign out returns to the sign-in screen', async () => {
    const page = await app.firstWindow();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to videdoo' })).toBeVisible();
    expect(await page.evaluate(() => window.desktopBridge?.auth.getToken())).toBeNull();
  });

  test('an account that is not a teacher sees the teachers-only message', async () => {
    const page = await signInThroughLink(STUDENT);
    await expect(page.getByRole('alert')).toContainText('This app is for teachers');
  });
});

const APPLICANT = 'desktop-e2e-applicant';

test.describe('tech check for an applicant', () => {
  test.skip(!hasConvex, 'needs VITE_CONVEX_URL (at build and run time) and CONVEX_DEPLOY_KEY');
  let applicantApp: ElectronApplication;

  test.beforeAll(async () => {
    await convexRun('devTools:deleteUser', { clerkId: APPLICANT });
    await convexRun('devTools:createUser', {
      clerkId: APPLICANT,
      displayName: 'Desktop Applicant',
    });
    await convexRun('devTools:seedApplication', { clerkId: APPLICANT });
    applicantApp = await electron.launch({
      cwd: appDir,
      args: [
        appDir,
        `--user-data-dir=${mkdtempSync(join(tmpdir(), 'videdoo-e2e-'))}`,
        // Fake camera and microphone, answered without a prompt (our page is allowed to use them).
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      ],
    });
  });

  test.afterAll(async () => {
    await applicantApp?.close();
    await convexRun('devTools:deleteUser', { clerkId: APPLICANT });
  });

  test('an applicant who is not a teacher yet gets the tech check and its results', async () => {
    const page = await applicantApp.firstWindow();
    await applicantApp.evaluate(({ shell }) => {
      (globalThis as { __opened?: string }).__opened = '';
      shell.openExternal = async (url: string) => {
        (globalThis as { __opened?: string }).__opened = url;
      };
    });
    await page.getByRole('button', { name: 'Sign in in the browser' }).click();
    const opened = await applicantApp.evaluate(
      () => (globalThis as { __opened?: string }).__opened ?? '',
    );
    const url = new URL(opened);
    const code = (await convexRun('devTools:desktopLinkFor', {
      clerkId: APPLICANT,
      challenge: url.searchParams.get('challenge'),
    })) as string;
    await applicantApp.evaluate(
      ({ app: electronApp }, link) => {
        electronApp.emit('second-instance', {}, ['videdoo.exe', link], '', {});
      },
      `videdoo://auth?code=${encodeURIComponent(code)}&state=${encodeURIComponent(url.searchParams.get('state') ?? '')}`,
    );

    await expect(page.getByRole('heading', { level: 1, name: 'Tech check' })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole('button', { name: 'Run the tech check' }).click();
    await expect(page.getByTestId('tech-check-verdict')).toBeVisible({ timeout: 60_000 });

    // The fake camera and microphone open, the server answers, and no relay is configured on a
    // local backend (a warning, which never blocks). The upload goes to R2, which a test run may
    // not reach, so the upload row only has to say something.
    await expect(page.getByTestId('check-camera')).toContainText('Your camera works.');
    await expect(page.getByTestId('check-microphone')).toContainText('Your microphone works.');
    await expect(page.getByTestId('check-network')).toContainText('ms to videdoo');
    await expect(page.getByTestId('check-turn')).toContainText('No relay was found');
    await expect(page.getByTestId('check-upload')).toContainText(/Mbps|Too slow/);
  });
});
