import type { BrowserContext, Page } from '@playwright/test';
import { joinToFastStart } from '@videdoo/media/remux';
import { fragmentedOpus } from '@videdoo/media/test-fixtures';
import { handle, type R2BucketLike } from '@videdoo/media-worker';
import { BufferSource, BufferTarget } from 'mediabunny';
import { convexRun } from './support/clerk-users';
import { authTest as test, expect, signInAs } from './support/fixtures';
import { noAxeViolations } from './support/axe';

// The local backend (packages/backend/scripts/local-backend.mjs) signs links for this address
// with this secret. The test plays the part of the media Worker: it hands each request to the
// real Worker code with a bucket that holds a 30-second recording, so the link Convex made is
// checked by the code that checks it in production.
const MEDIA_BASE = 'http://media.e2e.test';
const MEDIA_SECRET = 'e2e-only-media-secret-for-the-throwaway-backend';
const VIDEO_SECONDS = 30;

let recording: Uint8Array;

function bucket(files: Map<string, Uint8Array>): R2BucketLike {
  return {
    async head(key) {
      const file = files.get(key);
      return file ? { size: file.length, httpEtag: '"e2e"' } : null;
    },
    async get(key, options) {
      const file = files.get(key);
      if (!file) return null;
      const slice = options
        ? file.slice(options.range.offset, options.range.offset + options.range.length)
        : file;
      return {
        size: file.length,
        httpEtag: '"e2e"',
        body: new Blob([slice as BlobPart]).stream() as ReadableStream<Uint8Array>,
      };
    },
  };
}

/** Serves `recording` under every key for the Worker, whatever the lesson id is. */
async function serveMedia(context: BrowserContext, lessonId: string) {
  const files = new Map([[`recordings/2026/12/${lessonId}.mp4`, recording]]);
  const requests: string[] = [];
  await context.route(`${MEDIA_BASE}/**`, async (route) => {
    const request = route.request();
    requests.push(request.url());
    const response = await handle(
      new Request(request.url(), { method: request.method(), headers: request.headers() }),
      { BUCKET: bucket(files), MEDIA_TOKEN_SECRET: MEDIA_SECRET },
    );
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    });
  });
  return requests;
}

const video = (page: Page) => page.getByTestId('recording-player').locator('video');
const position = (page: Page) => video(page).evaluate((el: HTMLVideoElement) => el.currentTime);

test.describe('recording playback', () => {
  test.setTimeout(180_000);
  let lessonId: string;
  let startedAt: number;

  test.beforeAll(async () => {
    const fragmented = await fragmentedOpus(VIDEO_SECONDS);
    const target = new BufferTarget();
    await joinToFastStart([new BufferSource(fragmented)], target);
    recording = new Uint8Array(target.buffer!);
  });

  test.beforeEach(async ({ browser, baseURL }) => {
    test.skip(process.env['E2E_R2_FAKE'] === undefined, 'needs the local backend’s media settings');
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_STUDENT_ID'] });
    await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_ADMIN_ID'] });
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
    startedAt = Date.now() - 20 * 60_000;
    await convexRun('devTools:seedReadyRecording', {
      lessonId,
      startedAt,
      durationSec: VIDEO_SECONDS,
    });
    await convexRun('devTools:seedChat', {
      lessonId,
      messages: [
        { author: 'teacher', text: 'Before the recording began', at: startedAt - 5_000 },
        { author: 'teacher', text: 'Say it slowly: merhaba', at: startedAt + 7_000 },
        { author: 'student', text: 'Merhaba, nasılsınız?', at: startedAt + 20_000 },
        { author: 'teacher', text: 'After the end of the file', at: startedAt + 600_000 },
      ],
    });
  });

  test('the student plays the recording, jumps to a chat message, and deletes it for both', async ({
    page,
    browser,
    baseURL,
  }) => {
    const requests = await serveMedia(page.context(), lessonId);
    await signInAs(page, 'student', `/lesson/${lessonId}`);
    const section = page.getByTestId('recording-section');
    await expect(section).toBeVisible();
    await expect(page.getByTestId('recording-status')).toContainText('Ready until');

    // The picture loads through the signed link, and the Worker accepted it.
    await expect
      .poll(async () => await video(page).evaluate((el: HTMLVideoElement) => el.duration))
      .toBeGreaterThan(VIDEO_SECONDS - 2);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests[0]).toMatch(
      /^http:\/\/media\.e2e\.test\/recordings\/2026\/12\/.+\.mp4\?exp=\d+&sig=[0-9a-f]{64}/,
    );
    await expect(page.getByTestId('recording-watermark')).toHaveText(/\S/);
    await expect(page.getByTestId('recording-download')).toHaveAttribute('href', /&download=1$/);

    // Two of the four messages are inside the file; each shows its place in the video.
    const seeks = page.getByTestId('chat-seek');
    await expect(seeks).toHaveCount(2);
    await expect(seeks.nth(0)).toHaveText('0:07');
    await expect(seeks.nth(1)).toHaveText('0:20');
    await expect(seeks.nth(1)).toHaveAccessibleName('Go to 0:20 in the recording');

    await seeks.nth(1).click();
    await expect.poll(() => position(page)).toBeGreaterThanOrEqual(19.5);
    await expect.poll(() => position(page)).toBeLessThan(24);
    await seeks.nth(0).click();
    await expect.poll(() => position(page)).toBeGreaterThanOrEqual(6.5);
    await expect.poll(() => position(page)).toBeLessThan(12);

    // The player is usable by keyboard and named.
    await expect(page.getByRole('slider', { name: 'Position in the recording' })).toBeVisible();
    await expect(page.getByLabel('Playback speed')).toBeVisible();
    await page.getByTestId('player-toggle').click();
    await expect(page.getByTestId('player-toggle')).toHaveAccessibleName(/Play|Pause/);

    await noAxeViolations(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await noAxeViolations(page);
    await page.emulateMedia({ colorScheme: 'light' });

    // The teacher sees the same recording, and cannot delete it.
    const teacherContext = await browser.newContext({ baseURL });
    const teacher = await teacherContext.newPage();
    await serveMedia(teacherContext, lessonId);
    await signInAs(teacher, 'admin', `/studio/${lessonId}`);
    await expect(teacher.getByTestId('recording-status')).toContainText('Ready until');
    await expect(teacher.getByTestId('recording-player')).toBeVisible();
    await expect(teacher.getByTestId('recording-delete')).toHaveCount(0);

    // The student deletes it: it is gone for both at once.
    await page.getByTestId('recording-delete').click();
    await page.getByTestId('recording-delete-confirm').click();
    await expect(page.getByTestId('recording-status')).toHaveText('Deleted');
    await expect(page.getByTestId('recording-player')).toHaveCount(0);
    await expect(page.getByTestId('chat-seek')).toHaveCount(0);
    await expect(teacher.getByTestId('recording-status')).toHaveText('Deleted');
    await expect(teacher.getByTestId('recording-player')).toHaveCount(0);
    await teacherContext.close();
  });

  test('says so when the recording has expired', async ({ page }) => {
    await convexRun('devTools:seedReadyRecording', {
      lessonId,
      startedAt,
      durationSec: VIDEO_SECONDS,
      expiresInDays: -1,
    });
    await signInAs(page, 'student', `/lesson/${lessonId}`);
    await expect(page.getByTestId('recording-status')).toContainText('Expired');
    await expect(page.getByTestId('recording-player')).toHaveCount(0);
    await expect(page.getByTestId('recording-delete')).toHaveCount(0);
    await expect(page.getByTestId('chat-seek')).toHaveCount(0);
    await noAxeViolations(page);
  });

  test('the lesson card of a finished lesson links to the recording', async ({ page }) => {
    await signInAs(page, 'student', '/app/lessons');
    const card = page.getByTestId('lesson-card').first();
    await card.getByTestId('open-record').click();
    await expect(page).toHaveURL(new RegExp(`/lesson/${lessonId}$`));
    await expect(page.getByTestId('recording-section')).toBeVisible();
  });
});
