import { mkdtempSync } from 'node:fs';
import { open, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fragmentedOpus } from '@videdoo/media/test-fixtures';
import { layoutOf, readTopLevelBoxes, summarizeRecording } from '@videdoo/media/remux';
import { FilePathSource } from 'mediabunny';
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';

const appDir = join(__dirname, '..');

let app: ElectronApplication;

test.beforeAll(async () => {
  app = await electron.launch({
    cwd: appDir,
    // The Chromium sandbox cannot start as root inside containers and CI images.
    args: [
      appDir,
      // A fresh user-data folder: the upload queue of an earlier run must not leak into this one.
      `--user-data-dir=${mkdtempSync(join(tmpdir(), 'videdoo-e2e-'))}`,
      ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    ],
  });
});

/**
 * Quitting with a recording still to upload asks first (M11). A test run cannot click a native
 * dialog, so it answers "Quit anyway" in the main process before the app is closed.
 */
async function answerQuitDialog(response: 0 | 1) {
  await app.evaluate(({ dialog }, answer) => {
    const shown: { title?: string; message?: string; buttons?: string[] }[] = [];
    (globalThis as { __quitDialogs?: typeof shown }).__quitDialogs = shown;
    dialog.showMessageBox = (async (...args: unknown[]) => {
      shown.push(args.at(-1) as (typeof shown)[number]);
      return { response: answer, checkboxChecked: false };
    }) as typeof dialog.showMessageBox;
  }, response);
}

test.afterAll(async () => {
  await answerQuitDialog(0);
  await app.close();
});

test('opens a window that renders the React page', async () => {
  const page = await app.firstWindow();
  // Signed out: the sign-in screen. A build without VITE_CONVEX_URL says so instead.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sign in to videdoo' }).or(page.getByRole('alert')),
  ).toBeVisible();
  expect(await app.windows()).toHaveLength(1);
});

test('exposes window.desktopBridge and its version() call works', async () => {
  const page = await app.firstWindow();
  expect(await page.evaluate(() => typeof window.desktopBridge)).toBe('object');
  expect(await page.evaluate(() => Object.keys(window.desktopBridge ?? {}))).toEqual([
    'version',
    'auth',
    'screens',
    'lessons',
    'settings',
    'updates',
    'techCheck',
    'recording',
    'uploads',
    'openExternal',
  ]);

  const info = await page.evaluate(() => window.desktopBridge?.version());
  expect(info?.version).toMatch(/^\d+\.\d+\.\d+/);
  expect(info?.platform).toBe(process.platform);
  // Signed out, so no token and no session.
  expect(await page.evaluate(() => window.desktopBridge?.auth.status())).toEqual({
    signedIn: false,
    pending: false,
  });
  expect(await page.evaluate(() => window.desktopBridge?.auth.getToken())).toBeNull();
});

test('Node and Electron are not exposed in the renderer', async () => {
  const page = await app.firstWindow();
  const exposed = await page.evaluate(() => ({
    require: typeof (window as unknown as { require?: unknown }).require,
    process: typeof (window as unknown as { process?: unknown }).process,
    buffer: typeof (window as unknown as { Buffer?: unknown }).Buffer,
    global: typeof (window as unknown as { global?: unknown }).global,
    ipcRenderer: typeof (window as unknown as { ipcRenderer?: unknown }).ipcRenderer,
  }));
  expect(exposed).toEqual({
    require: 'undefined',
    process: 'undefined',
    buffer: 'undefined',
    global: 'undefined',
    ipcRenderer: 'undefined',
  });
});

test('window security settings', async () => {
  const prefs = await app.evaluate(({ BrowserWindow }) => {
    const [win] = BrowserWindow.getAllWindows();
    // Not in Electron's type definitions, but available at runtime.
    const wc = win?.webContents as unknown as
      { getLastWebPreferences(): Record<string, unknown> } | undefined;
    const wp = wc?.getLastWebPreferences();
    return {
      contextIsolation: wp?.contextIsolation,
      sandbox: wp?.sandbox,
      nodeIntegration: wp?.nodeIntegration,
    };
  });
  expect(prefs).toEqual({
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
  });
});

test('dark only: the dark class is set and nothing offers a theme toggle', async () => {
  const page = await app.firstWindow();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.getByRole('button', { name: /theme|light|dark/i })).toHaveCount(0);
});

test('strict CSP: inline scripts do not run', async () => {
  const page = await app.firstWindow();
  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(csp).toContain("script-src 'self'");
  const ran = await page.evaluate(() => {
    const el = document.createElement('script');
    el.textContent = 'window.__inlineRan = true';
    document.head.appendChild(el);
    return (window as unknown as { __inlineRan?: boolean }).__inlineRan === true;
  });
  expect(ran).toBe(false);
});

test('navigation away from the app page is blocked', async () => {
  const page = await app.firstWindow();
  const before = page.url();
  await page.evaluate(() => {
    window.location.href = 'https://example.com/';
  });
  await page.waitForTimeout(1000);
  expect(page.url()).toBe(before);
});

test('window.open is denied', async () => {
  const page = await app.firstWindow();
  await page.evaluate(() => window.open('about:blank'));
  await page.waitForTimeout(500);
  expect(app.windows()).toHaveLength(1);
});

test('recording: the studio writes pieces through the bridge and finalize leaves a fast-start MP4', async () => {
  const page = await app.firstWindow();
  const lessonId = `e2erec${Date.now()}`;
  const bytes = await fragmentedOpus(6);
  const base64 = Buffer.from(bytes).toString('base64');
  let finalPath = '';
  try {
    const result = await page.evaluate(
      async ([id, data]) => {
        const recording = window.desktopBridge!.recording;
        const space = await recording.diskSpace();
        const raw = Uint8Array.from(atob(data!), (c) => c.charCodeAt(0));
        const handle = await recording.open(id!);
        // The studio writes a piece every couple of seconds; here, five pieces in order.
        const piece = Math.ceil(raw.byteLength / 5);
        for (let at = 0; at < raw.byteLength; at += piece) {
          await recording.writeChunk(handle, raw.slice(at, at + piece), at);
        }
        // A hole in the file is refused.
        const hole = await recording
          .writeChunk(handle, new Uint8Array(4), raw.byteLength + 100)
          .then(
            () => 'accepted',
            () => 'refused',
          );
        return { space, hole, done: await recording.finalize(handle) };
      },
      [lessonId, base64],
    );
    finalPath = result.done.path;

    expect(result.space.freeBytes === null || result.space.freeBytes > 0).toBe(true);
    expect(result.hole).toBe('refused');
    expect(result.done.durationSec).toBeCloseTo(6, 1);
    expect(finalPath.endsWith(join(lessonId, 'lesson.mp4'))).toBe(true);
    const { size } = await stat(finalPath);
    expect(result.done.bytes).toBe(size);

    // On disk: the metadata is at the start and the file is not fragmented any more.
    const file = await open(finalPath, 'r');
    try {
      const boxes = await readTopLevelBoxes(async (position, length) => {
        const buffer = new Uint8Array(length);
        const { bytesRead } = await file.read(buffer, 0, length, position);
        return buffer.subarray(0, bytesRead);
      }, size);
      expect(layoutOf(boxes)).toEqual({ fastStart: true, fragmented: false });
    } finally {
      await file.close();
    }
    const summary = await summarizeRecording(new FilePathSource(finalPath));
    expect(summary.durationSec).toBeCloseTo(6, 1);
    expect(summary.audio?.codec).toBe('opus');

    // The finished file went into the upload queue. Nobody is signed in, so it waits for that.
    await expect
      .poll(async () => {
        const list = await page.evaluate(() => window.desktopBridge!.uploads.list());
        const item = list.find((entry) => entry.lessonId === lessonId);
        return item ? { state: item.state, error: item.error, bytes: item.bytesTotal } : null;
      })
      .toEqual({ state: 'waiting', error: 'signed-out', bytes: size });
  } finally {
    if (finalPath) await rm(dirname(finalPath), { recursive: true, force: true });
  }
});

test('recording: lesson ids that point out of the folder are refused', async () => {
  const page = await app.firstWindow();
  const outcome = await page.evaluate(() =>
    window.desktopBridge!.recording.open('../outside').then(
      () => 'opened',
      () => 'refused',
    ),
  );
  expect(outcome).toBe('refused');
});

test('quit: with a recording waiting to upload the app asks first, and stays when told to', async () => {
  const page = await app.firstWindow();
  const lessonId = `e2equit${Date.now()}`;
  const base64 = Buffer.from(await fragmentedOpus(2)).toString('base64');
  let finalPath = '';
  try {
    finalPath = await page.evaluate(
      async ([id, data]) => {
        const recording = window.desktopBridge!.recording;
        const raw = Uint8Array.from(atob(data!), (c) => c.charCodeAt(0));
        const handle = await recording.open(id!);
        await recording.writeChunk(handle, raw, 0);
        return (await recording.finalize(handle)).path;
      },
      [lessonId, base64],
    );
    // Nobody is signed in, so the upload waits: it is still something a quit would interrupt.
    await expect
      .poll(async () => {
        const list = await page.evaluate(() => window.desktopBridge!.uploads.list());
        return list.find((entry) => entry.lessonId === lessonId)?.state;
      })
      .toBe('waiting');

    await answerQuitDialog(1); // "Keep uploading"
    await app.evaluate(({ app: electronApp }) => electronApp.quit());
    await expect
      .poll(() =>
        app.evaluate(
          () =>
            (globalThis as { __quitDialogs?: { title?: string }[] }).__quitDialogs?.at(-1)?.title,
        ),
      )
      .toBe('A recording is still uploading');
    // The app is still there.
    expect(await page.evaluate(() => typeof window.desktopBridge)).toBe('object');
  } finally {
    if (finalPath) await rm(dirname(finalPath), { recursive: true, force: true });
  }
});
