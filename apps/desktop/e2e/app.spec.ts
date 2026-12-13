import { join } from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';

const appDir = join(__dirname, '..');

let app: ElectronApplication;

test.beforeAll(async () => {
  app = await electron.launch({
    cwd: appDir,
    // The Chromium sandbox cannot start as root inside containers and CI images.
    args: [appDir, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
  });
});

test.afterAll(async () => {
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
