import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BrowserWindow, app, ipcMain, session, shell } from 'electron';
import { IPC, appVersionSchema, type AppVersion } from '@videdoo/shared/desktop-bridge';
import { buildCsp } from './csp';
import { isAppUrl, isSafeExternalUrl } from './security';

const devServerUrl = process.env['ELECTRON_RENDERER_URL'];
const rendererFile = join(__dirname, '../renderer/index.html');
const urls = { devServerUrl, rendererFileUrl: pathToFileURL(rendererFile).toString() };

function getVersion(): AppVersion {
  return appVersionSchema.parse({ version: app.getVersion(), platform: process.platform });
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    title: 'videdoo',
    // Matches the dark --background so there is no white flash while the page loads.
    backgroundColor: '#0a0a0a',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // The window is often hidden behind other apps during a lesson; keep rendering at full speed.
      backgroundThrottling: false,
    },
  });

  win.once('ready-to-show', () => win.show());

  // Block every navigation away from our own page and never open new windows.
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url, urls)) event.preventDefault();
  });
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (devServerUrl) void win.loadURL(devServerUrl);
  else void win.loadFile(rendererFile);
  return win;
}

// Only one instance: a second launch focuses the running window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  void app.whenReady().then(() => {
    // Dev only: production pages carry the strict CSP in their <meta> tag.
    if (devServerUrl) {
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [buildCsp({ dev: true })],
          },
        });
      });
    }

    // Deny every permission request until a milestone needs one (camera and microphone come with the studio).
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) =>
      callback(false),
    );

    ipcMain.handle(IPC.version, () => getVersion());
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
