import type { Page } from '@playwright/test';
import { closeRig, expectConnected, joinBoth, openRig } from './support/call-rig';
import { authTest as test, expect } from './support/fixtures';

/** What the page keeps of a lesson's recording (IndexedDB job, OPFS file), read from inside the page. */
interface Kept {
  job: {
    stage: string;
    bytesTotal: number;
    fileName: string | null;
    durationSec: number;
    error: string | null;
  } | null;
  fileSize: number | null;
  /** Order of the top-level boxes in the file's first 1 MB, e.g. ['ftyp', 'moov', 'mdat']. */
  boxes: string[];
  videoDuration: number | null;
}

async function kept(page: Page, lessonId: string): Promise<Kept> {
  return page.evaluate(async (id) => {
    const job = await new Promise<Kept['job']>((resolve, reject) => {
      const open = indexedDB.open('videdoo-recordings', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const get = open.result.transaction('jobs').objectStore('jobs').get(id);
        get.onsuccess = () => resolve((get.result as Kept['job']) ?? null);
        get.onerror = () => reject(get.error);
      };
    });
    if (!job?.fileName) return { job, fileSize: null, boxes: [], videoDuration: null };
    const root = await navigator.storage.getDirectory();
    const dir = await (await root.getDirectoryHandle('recordings')).getDirectoryHandle(id);
    const file = await (await dir.getFileHandle(job.fileName)).getFile();
    const head = new DataView(await file.slice(0, 1_000_000).arrayBuffer());
    const boxes: string[] = [];
    for (let at = 0; at + 8 <= head.byteLength && boxes.length < 6;) {
      const size = head.getUint32(at);
      boxes.push(String.fromCharCode(...[4, 5, 6, 7].map((i) => head.getUint8(at + i))));
      if (size < 8) break;
      at += size;
    }
    const url = URL.createObjectURL(file);
    const duration = await new Promise<number | null>((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => resolve(video.duration);
      video.onerror = () => resolve(null);
      video.src = url;
    });
    return { job, fileSize: file.size, boxes, videoDuration: duration };
  }, lessonId);
}

test.describe('teaching from the browser (plan/07 "Recording in a browser")', () => {
  test.setTimeout(240_000);

  test('the lesson is recorded in the tab, joined into a playable fast-start file and kept until it uploads', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!, { durationMin: 25 });
    try {
      // R2 is not reachable from the test page (no CORS rules), so the upload cannot finish: the
      // recording has to stay in the browser, with the reason.
      await rig.teacherContext.route(/\.r2\.cloudflarestorage\.com\//, (route) => route.abort());
      await joinBoth(rig);
      await expectConnected(rig.teacher);
      await expectConnected(rig.student);

      const status = rig.teacher.getByTestId('recording-status');
      await expect(status).toHaveAttribute('data-status', 'recording', { timeout: 30_000 });
      await expect(rig.student.getByText('Recording', { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      // Pieces reach the browser's storage while the lesson runs, not only at the end.
      await rig.teacher.waitForTimeout(8000);
      expect((await kept(rig.teacher, rig.lessonId)).job?.stage).toBe('recording');

      await rig.teacher.getByTestId('end-lesson').click();
      await rig.teacher.getByTestId('confirm-end').click();
      await expect(rig.teacher.getByTestId('call-ended')).toBeVisible();
      await expect(status).toHaveAttribute('data-status', 'saved', { timeout: 60_000 });

      const result = await kept(rig.teacher, rig.lessonId);
      expect(result.job?.stage).toBe('ready');
      expect(result.fileSize).toBe(result.job!.bytesTotal);
      expect(result.job!.durationSec).toBeGreaterThan(5);
      // Fast start: the metadata comes before the media, so the file seeks without a full download.
      expect(result.boxes.indexOf('moov')).toBeGreaterThan(-1);
      expect(result.boxes.indexOf('moov')).toBeLessThan(
        result.boxes.indexOf('mdat') === -1 ? 99 : result.boxes.indexOf('mdat'),
      );
      expect(result.videoDuration).toBeGreaterThan(5);

      // The upload could not finish, and the tab says so instead of dropping the recording.
      await expect(rig.teacher.getByTestId('browser-upload')).toBeVisible({ timeout: 30_000 });
      await expect
        .poll(async () => (await kept(rig.teacher, rig.lessonId)).job?.error ?? null, {
          timeout: 60_000,
        })
        .not.toBeNull();
      expect((await kept(rig.teacher, rig.lessonId)).job?.stage).toBe('ready');
    } finally {
      await closeRig(rig);
    }
  });

  test('a browser that cannot record does not let the teacher start the lesson', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!);
    try {
      await rig.teacherContext.addInitScript(() => {
        // @ts-expect-error simulating a browser without WebCodecs
        delete window.VideoEncoder;
      });
      await rig.teacher.goto(`/studio/${rig.lessonId}`);
      await expect(rig.teacher.getByTestId('recording-unsupported')).toBeVisible();
      await expect(rig.teacher.getByTestId('join-lesson')).toBeDisabled();
    } finally {
      await closeRig(rig);
    }
  });

  test('a lesson that has started offers the teacher both ways to start', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!);
    try {
      await rig.teacher.goto('/teach/lessons');
      await expect(rig.teacher.getByTestId('start-desktop').first()).toBeVisible();
      const browserStart = rig.teacher.getByTestId('start-browser').first();
      await expect(browserStart).toHaveText('Start in browser');
      await browserStart.click();
      await expect(rig.teacher).toHaveURL(new RegExp(`/studio/${rig.lessonId}`));
      await expect(rig.teacher.getByTestId('join-lesson')).toBeEnabled({ timeout: 20_000 });
    } finally {
      await closeRig(rig);
    }
  });
});
