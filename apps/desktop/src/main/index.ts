import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  app,
  desktopCapturer,
  dialog,
  ipcMain,
  nativeImage,
  powerSaveBlocker,
  safeStorage,
  session,
  shell,
} from 'electron';
import { autoUpdater } from 'electron-updater';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { createI18n, type Language } from '@videdoo/i18n';
import {
  IPC,
  appVersionSchema,
  type AppVersion,
  type UploadItem,
} from '@videdoo/shared/desktop-bridge';
import trayIcon from '../../resources/tray.png?asset';
import { AuthService } from './auth';
import { readConfig } from './config';
import { buildCsp } from './csp';
import { initErrorTracking } from './error-tracking';
import { DESKTOP_PROTOCOL, findDeepLinkArg, parseDeepLink } from './deep-link';
import { registerIpc } from './ipc';
import { RecordingFiles } from './recordings';
import { runUploadProbe } from './probe';
import { Lifecycle } from './lifecycle';
import { ReminderScheduler } from './reminders';
import { ScreenPicker } from './screens';
import { SecureStore } from './secure-store';
import { guardNavigation, isAppUrl, isSafeExternalUrl, restrictPermissions } from './security';
import { HIDDEN_ARG, SettingsStore, applyLoginItem } from './settings';
import { buildTrayMenu, trayTooltip } from './tray';
import { UpdateService } from './updater';
import { noticesFor, summarizeUploads } from './upload-notices';
import { ApiError, Uploader, type UploaderApi } from './uploader';
import {
  JsonQueueStore,
  fileSizeOf,
  putPartWithFetch,
  queueFile,
  readFilePart,
  removeLessonFolder,
} from './uploader-io';

const config = readConfig({
  VITE_CONVEX_URL: import.meta.env.VITE_CONVEX_URL,
  VITE_WEB_URL: import.meta.env.VITE_WEB_URL,
});
// Before anything else runs, so an error while starting up is reported too (off without a DSN).
initErrorTracking({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  environment:
    import.meta.env.VITE_APP_ENV ??
    (process.env['ELECTRON_RENDERER_URL'] ? 'development' : 'production'),
  release: app.getVersion(),
});
const devServerUrl = process.env['ELECTRON_RENDERER_URL'];
const rendererFile = join(__dirname, '../renderer/index.html');
const urls = { devServerUrl, rendererFileUrl: pathToFileURL(rendererFile).toString() };
const startHidden = process.argv.includes(HIDDEN_ARG);

const language: Language = app.getLocale().toLowerCase().startsWith('tr') ? 'tr' : 'en';
const i18n = createI18n(language);
const t = (key: string, options?: Record<string, unknown>): string =>
  (options ? i18n.t(key, options) : i18n.t(key)) as string;

const timeFormat = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' });
const deadlineFormat = new Intl.DateTimeFormat(language, {
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function getVersion(): AppVersion {
  return appVersionSchema.parse({ version: app.getVersion(), platform: process.platform });
}

let win: BrowserWindow | null = null;
let tray: Tray | null = null;

function showWindow(): void {
  if (!win || win.isDestroyed()) win = createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function send(channel: string, payload: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function createWindow(): BrowserWindow {
  const created = new BrowserWindow({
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

  // Started at login: stay in the tray until the teacher opens the window.
  created.once('ready-to-show', () => {
    if (!startHidden) created.show();
  });
  created.on('close', (event) => lifecycle.onWindowClose(event));

  // Block every navigation away from our own page and never open new windows.
  guardNavigation(created.webContents, urls);
  created.webContents.on('will-attach-webview', (event) => event.preventDefault());
  created.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (devServerUrl) void created.loadURL(devServerUrl);
  else void created.loadFile(rendererFile);
  return created;
}

// --- services ---------------------------------------------------------------------------------

const convex = new ConvexHttpClient(config.convexUrl || 'https://unset.invalid');
const dataDir = (): string => app.getPath('userData');
// Recordings stay on this computer until they are uploaded (M11) and for a week after.
const recordings = new RecordingFiles(join(app.getPath('userData'), 'recordings'));

const authService = new AuthService({
  backend: {
    exchange: (args) => convex.mutation(api.desktopAuth.exchange, args),
    token: (refreshToken) => convex.mutation(api.desktopAuth.token, { refreshToken }),
    signOut: async (refreshToken) => {
      await convex.mutation(api.desktopAuth.signOut, { refreshToken });
    },
  },
  store: {
    save: (secret) => secureStore().save(secret),
    load: () => secureStore().load(),
    clear: () => secureStore().clear(),
  },
  openExternal: (url) => shell.openExternal(url),
  webOrigin: config.webOrigin,
  deviceName: `${process.platform} ${app.getName()}`.slice(0, 100),
});

let secureStoreInstance: SecureStore | null = null;
function secureStore(): SecureStore {
  secureStoreInstance ??= new SecureStore(join(dataDir(), 'session.bin'), safeStorage);
  return secureStoreInstance;
}

let settingsInstance: SettingsStore | null = null;
const settings = (): SettingsStore =>
  (settingsInstance ??= new SettingsStore(join(dataDir(), 'settings.json')));

const picker = new ScreenPicker(desktopCapturer);

// --- recording uploads (M11) ----------------------------------------------------------------------

/** A Convex client that acts as the signed-in teacher: the app's own sign-in gives it a token. */
const uploadClient = new ConvexHttpClient(config.convexUrl || 'https://unset.invalid');
async function signedInClient(): Promise<ConvexHttpClient> {
  const token = await authService.getToken();
  if (!token) throw new ApiError('UNAUTHENTICATED');
  uploadClient.setAuth(token.token);
  return uploadClient;
}

const uploadApi: UploaderApi = {
  start: async (lessonId, bytesTotal) =>
    (await signedInClient()).action(api.recordings.startUpload, {
      lessonId: lessonId as Id<'lessons'>,
      bytesTotal,
    }),
  sign: async (lessonId, partNumbers) =>
    (await signedInClient()).action(api.recordings.signParts, {
      lessonId: lessonId as Id<'lessons'>,
      partNumbers,
    }),
  progress: async (lessonId, bytesUploaded) => {
    await (
      await signedInClient()
    ).mutation(api.recordings.progress, { lessonId: lessonId as Id<'lessons'>, bytesUploaded });
  },
  complete: async (lessonId, parts, durationSec) =>
    (await signedInClient()).action(api.recordings.completeUpload, {
      lessonId: lessonId as Id<'lessons'>,
      parts,
      ...(durationSec > 0 ? { durationSec } : {}),
    }),
  abort: async (lessonId) => {
    await (
      await signedInClient()
    ).action(api.recordings.abortUpload, {
      lessonId: lessonId as Id<'lessons'>,
    });
  },
};

let sleepBlocker: number | null = null;
let lastUploads = new Map<string, UploadItem>();
const announcedUploads = new Set<string>();

const uploader = new Uploader({
  api: uploadApi,
  readPart: readFilePart,
  putPart: (url, body, signal) => putPartWithFetch(url, body, signal),
  fileSize: fileSizeOf,
  removeLocal: (_lessonId, filePath) => removeLessonFolder(filePath),
  store: new JsonQueueStore(queueFile(app.getPath('userData'))),
  now: () => Date.now(),
  inLesson: () => lifecycle.inLesson,
  keepAwake: {
    start: () => {
      sleepBlocker ??= powerSaveBlocker.start('prevent-app-suspension');
    },
    stop: () => {
      if (sleepBlocker !== null) powerSaveBlocker.stop(sleepBlocker);
      sleepBlocker = null;
    },
  },
  onChange: (items) => {
    send(IPC.uploadsChanged, items);
    refreshTray();
    for (const notice of noticesFor(lastUploads, items, announcedUploads)) showUploadNotice(notice);
    lastUploads = new Map(items.map((item) => [item.lessonId, item]));
  },
});

function showUploadNotice(notice: ReturnType<typeof noticesFor>[number]): void {
  const note =
    notice.kind === 'started'
      ? new Notification({
          title: t('desktop.notify.uploadStartedTitle'),
          body: t('desktop.notify.uploadStartedBody', { time: timeFormat.format(notice.dueAt) }),
        })
      : notice.kind === 'done'
        ? new Notification({
            title: t('desktop.notify.uploadDoneTitle'),
            body: t(
              notice.late ? 'desktop.notify.uploadDoneLateBody' : 'desktop.notify.uploadDoneBody',
            ),
          })
        : new Notification({
            title: t('desktop.notify.uploadFailedTitle'),
            body: t('desktop.notify.uploadFailedBody'),
          });
  if (notice.kind === 'failed') note.on('click', showWindow);
  note.show();
}

/** Recordings on disk that are not in the queue (a crash, an older run): put them in it. */
async function restoreRecordings(): Promise<void> {
  for (const lessonId of await recordings.unfinished()) {
    const result = await recordings.recover(lessonId).catch(() => null);
    if (result) {
      uploader.enqueue({
        lessonId,
        filePath: result.path,
        bytesTotal: result.bytes,
        durationSec: result.durationSec,
      });
    }
  }
  for (const file of await recordings.finalized()) {
    if (!uploader.has(file.lessonId)) {
      uploader.enqueue({
        lessonId: file.lessonId,
        filePath: file.path,
        bytesTotal: file.bytes,
        durationSec: 0,
      });
    }
  }
}

const lifecycle = new Lifecycle({
  hideWindow: () => win?.hide(),
  notifyStillRunning: () => {
    new Notification({
      title: t('desktop.notify.stillRunningTitle'),
      body: t(
        summarizeUploads(uploader.list())
          ? 'desktop.notify.stillRunningUploadBody'
          : 'desktop.notify.stillRunningBody',
      ),
    }).show();
  },
  hasPendingUpload: () => summarizeUploads(uploader.list()) !== null,
  confirmLeaveUpload: async () => {
    const summary = summarizeUploads(uploader.list());
    if (!summary) return true;
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      buttons: [t('desktop.quitUpload.leave'), t('desktop.quitUpload.stay')],
      defaultId: 1,
      cancelId: 1,
      title: t('desktop.quitUpload.title'),
      message: t('desktop.quitUpload.message', {
        count: summary.count,
        percent: summary.percent,
        time: summary.dueAt ? deadlineFormat.format(summary.dueAt) : '-',
      }),
    });
    return response === 0;
  },
  confirmLeaveLesson: async () => {
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      buttons: [t('desktop.quit.leave'), t('desktop.quit.stay')],
      defaultId: 1,
      cancelId: 1,
      title: t('desktop.quit.title'),
      message: t('desktop.quit.message'),
    });
    return response === 0;
  },
  quit: () => app.quit(),
});

const reminders = new ReminderScheduler({
  enabled: () => settings().current.lessonReminders,
  notify: ({ lessonId, studentName, startsAt }) => {
    const note = new Notification({
      title: t('desktop.notify.reminderTitle', { name: studentName }),
      body: t('desktop.notify.reminderBody', { time: timeFormat.format(startsAt) }),
    });
    note.on('click', () => {
      showWindow();
      send(IPC.openLesson, lessonId);
    });
    note.show();
  },
});

// electron-builder writes `app-update.yml` next to the app only when the build has a publish
// target (`publish` in electron-builder.yml). Without it there is no feed to check.
const hasUpdateFeed = app.isPackaged && existsSync(join(process.resourcesPath, 'app-update.yml'));

const updates = new UpdateService({
  updater: autoUpdater,
  enabled: hasUpdateFeed,
  inLesson: () => lifecycle.inLesson,
});

// --- tray ---------------------------------------------------------------------------------------

function refreshTray(): void {
  if (!tray) return;
  const input = {
    signedIn: authService.status().signedIn,
    next: reminders.upcoming.find((lesson) => lesson.endsAt > Date.now()) ?? null,
    uploading: summarizeUploads(uploader.list()),
    t,
    formatTime: (ms: number) =>
      new Intl.DateTimeFormat(language, {
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(ms),
  };
  const items = buildTrayMenu(input, {
    open: showWindow,
    signOut: () => void authService.signOut(),
    quit: () => void lifecycle.requestQuit(),
  });
  tray.setContextMenu(
    Menu.buildFromTemplate(
      items.map((item) => (item.type === 'separator' ? { type: 'separator' as const } : item)),
    ),
  );
  tray.setToolTip(trayTooltip(input));
}

// --- deep links ---------------------------------------------------------------------------------

let pendingLink: string | null = findDeepLinkArg(process.argv);

async function handleDeepLink(raw: string): Promise<void> {
  const link = parseDeepLink(raw);
  if (!link) return;
  showWindow();
  // The tech check link only needs the window in front; the signed-in applicant lands there.
  if (link.type === 'tech-check') return;
  if (link.type === 'auth')
    await authService.handleAuthLink({ code: link.code, state: link.state });
  else send(IPC.openLesson, link.lessonId);
}

function registerProtocol(): void {
  // In development the OS has to start Electron with the app folder, not just the link.
  if (process.defaultApp && process.argv[1]) {
    app.setAsDefaultProtocolClient(DESKTOP_PROTOCOL, process.execPath, [resolve(process.argv[1])]);
  } else {
    app.setAsDefaultProtocolClient(DESKTOP_PROTOCOL);
  }
}

// Only one instance: a second launch (also a videdoo:// link) goes to the running one.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    showWindow();
    const link = findDeepLinkArg(argv);
    if (link) void handleDeepLink(link);
  });
  // macOS delivers links here instead.
  app.on('open-url', (event, url) => {
    event.preventDefault();
    if (app.isReady()) void handleDeepLink(url);
    else pendingLink = url;
  });

  void app.whenReady().then(async () => {
    registerProtocol();

    // Dev only: production pages carry the strict CSP in their <meta> tag.
    if (devServerUrl) {
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [
              buildCsp({
                dev: true,
                convexUrl: config.convexUrl,
                sentryDsn: import.meta.env.VITE_SENTRY_DSN,
              }),
            ],
          },
        });
      });
    }

    // The camera and microphone, and screen capture, for our own page only.
    restrictPermissions(session.defaultSession, urls);
    // Our own picker: a getDisplayMedia call gets only the source the teacher chose.
    session.defaultSession.setDisplayMediaRequestHandler(
      (request, callback) => {
        const url = request.frame?.url ?? '';
        if (!isAppUrl(url, urls)) return callback({});
        void picker.handleRequest(callback, async (id) => {
          const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
          return sources.find((source) => source.id === id);
        });
      },
      { useSystemPicker: false },
    );

    await settings().load();
    applyLoginItem(app, settings().current);
    await authService.init();

    registerIpc(
      ipcMain,
      {
        version: getVersion,
        auth: {
          status: () => authService.status(),
          signIn: () => authService.signIn(),
          getToken: () => authService.getToken(),
          signOut: () => authService.signOut(),
        },
        screens: {
          list: () => picker.list(),
          choose: (choice) => picker.choose(choice),
        },
        lessons: {
          setUpcoming: (lessons) => {
            reminders.update(lessons);
            refreshTray();
          },
          setActive: (active) => {
            lifecycle.setLessonActive(active);
            // The line is left to the call during a lesson; the upload goes on afterwards.
            if (active) uploader.pause();
            else uploader.kick();
          },
        },
        settings: {
          get: () => settings().current,
          set: async (patch) => {
            const next = await settings().update(patch);
            applyLoginItem(app, next);
            reminders.refresh();
            return next;
          },
        },
        updates: {
          status: () => updates.status,
          install: () => {
            if (updates.status.state === 'ready' && !lifecycle.inLesson) lifecycle.allowQuit();
            updates.install();
          },
        },
        techCheck: {
          uploadProbe: (request) =>
            runUploadProbe(request, {
              fetch: (url, init) => fetch(url, init),
              now: () => performance.now(),
            }),
        },
        recording: {
          open: (lessonId) => recordings.open(lessonId),
          write: (handle, bytes, position) => recordings.write(handle, bytes, position),
          finalize: async (handle) => {
            const result = await recordings.finalize(handle);
            // The finished file goes into the upload queue; it starts once the lesson is over.
            uploader.enqueue({
              lessonId: handle.lessonId,
              filePath: result.path,
              bytesTotal: result.bytes,
              durationSec: result.durationSec,
            });
            return result;
          },
          diskSpace: () => recordings.diskSpace(),
        },
        uploads: { list: () => uploader.list() },
        openExternal: (url) => {
          if (!isSafeExternalUrl(url)) return false;
          void shell.openExternal(url);
          return true;
        },
      },
      (url) => isAppUrl(url, urls),
    );

    authService.onChange((status) => {
      send(IPC.authChanged, status);
      refreshTray();
      // Uploads that waited for a sign-in go on.
      if (status.signedIn) uploader.retryNow();
    });
    updates.onChange((status) => send(IPC.updateChanged, status));

    tray = new Tray(nativeImage.createFromPath(trayIcon));
    tray.on('click', showWindow);
    refreshTray();

    win = createWindow();
    app.on('activate', showWindow);
    app.on('before-quit', (event) => lifecycle.onBeforeQuit(event));
    app.on('will-quit', () => {
      void uploader.shutdown();
      void recordings.closeAll();
    });
    updates.start();

    // Uploads that were in the queue, or recordings a crash left behind, continue.
    await uploader.load();
    await restoreRecordings();
    uploader.retryNow();
    void uploader.sweepLocal();
    setInterval(() => void uploader.sweepLocal(), 60 * 60_000).unref();

    if (pendingLink) {
      const link = pendingLink;
      pendingLink = null;
      await handleDeepLink(link);
    }
  });

  // A tray app: the window only hides, so this fires only while quitting. Electron does not go on
  // to `will-quit` by itself once a listener exists, so finish the quit here.
  app.on('window-all-closed', () => {
    if (lifecycle.isQuitting) app.quit();
  });
}
