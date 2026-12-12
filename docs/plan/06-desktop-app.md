# 06. Desktop app (Electron, Windows)

Why Electron: see [research/02](../research/02-desktop-app.md). The deciding reason is a supported switch to keep rendering and recording at full speed while the window is hidden behind PowerPoint (`backgroundThrottling: false`), with the same Chromium everywhere.

## Starting point: electron-vite, no template repo

`apps/desktop` is set up with **electron-vite** (one `electron.vite.config.ts` with `main`, `preload` and `renderer` sections, renderer HMR, hot reload for main and preload). Scaffold it with `pnpm create @quick-start/electron` using the `react-ts` template, then move the result into `apps/desktop` and point the renderer at the shared workspace packages (`@videdoo/media`, `@videdoo/ui`, `@videdoo/shared`). Packaging stays electron-builder.

Why not a template repo:

- **cawa-93/vite-electron-builder** is a good, security-minded template, but it is its own npm-workspaces monorepo (`packages/main`, `packages/preload`, build-helper packages, a separate renderer package). Dropped into our pnpm + Turborepo repo it would mean a monorepo inside a monorepo, or taking it apart to merge its packages and custom dev script into ours. Its maintainer also says support time is limited. Ideas worth borrowing are listed below.
- **Electron Forge's Vite template** still marks Vite support as experimental, with breaking changes possible in minor releases, and Forge would replace electron-builder, which the update and installer plan relies on.

Borrowed from vite-electron-builder:

- Security defaults: `contextIsolation`, `sandbox`, no `nodeIntegration`, only `contextBridge` APIs, block `will-navigate` and new windows to anything but our own pages, set a strict Content-Security-Policy.
- A Playwright test that launches the **built** app with `_electron.launch()` (runs on Linux in the container under `xvfb-run`) and checks the window opens, the bridge is exposed and Node isn't.
- Auto-update from GitHub Releases via electron-updater (already in this plan).

## Look

Dark theme only (decision U1): the renderer always sets the `dark` class, uses the same shadcn dark tokens as the web app, and has no theme toggle. The studio and home use their own layouts, not the web shell.

## Responsibilities

| Area | Desktop app does | Web app does |
|---|---|---|
| Sign-in | Clerk deep-link OAuth (`videdoo://` scheme), token in OS secure storage (`safeStorage`) | Clerk |
| Home | Today's and upcoming lessons, "Start lesson", upload status, links to web pages | Full dashboard |
| Studio | Device check, program feed, live call, slides, annotation, second camera, screen share picker, notes, chat | — |
| Recording | WebCodecs encode, write fragmented MP4 to disk, finalize | — |
| Upload | Background multipart upload to R2, resume, quit warning, deadline countdown | Shows status |
| Tray | Always running; next-lesson reminders; upload progress; Open / Quit | — |
| Tech check | Device, network, TURN, upload speed test for teacher applications | Starts the application |
| Local files | List local recordings, open folder, delete after upload + 7 days | — |
| Everything else | Deep-link into the web app (profile, availability, prices, wallet, messages, reviews) | Owns it |

## Processes

- **Main process** (`apps/desktop/src/main`): app lifecycle, windows, tray, notifications, auto-update, deep links, single-instance lock, screen-capture source handler, file writing, **uploader** (Effect), power-save blocker, local state (SQLite via `better-sqlite3` or a JSON store).
- **Renderer** (`apps/desktop/src/renderer`): React studio using `packages/media` and `packages/ui`. `webPreferences: { backgroundThrottling: false, contextIsolation: true, sandbox: true, nodeIntegration: false }`.
- **Preload**: exposes a typed `desktopBridge` (interface in `packages/shared/desktop-bridge.ts`):

```ts
interface DesktopBridge {
  getScreenSources(): Promise<ScreenSource[]>;          // for our own picker
  recording: {
    open(lessonId: string): Promise<RecordingHandle>;    // creates recordings/<lessonId>/
    writeChunk(h: RecordingHandle, bytes: ArrayBuffer, position?: number): Promise<void>;
    finalize(h: RecordingHandle): Promise<{ path: string; bytes: number; durationSec: number }>;
  };
  uploads: {
    list(): Promise<UploadState[]>;
    onProgress(cb: (s: UploadState) => void): () => void;
  };
  notify(title: string, body: string): void;
  openExternal(url: string): void;                       // web app pages
  getAuthToken(): Promise<string | null>;
  appInfo(): Promise<{ version: string; platform: string }>;
}
```

A mock implementation (`packages/media/mock-bridge.ts`) lets the studio run in Chrome and in Playwright tests.

## Window and quit behaviour

| Action | Result |
|---|---|
| Close the main window (X) | Window hides; app keeps running in the tray. First time: notification "videdoo is still running to finish your upload" |
| Tray → Quit, nothing pending | Quit |
| Tray → Quit, upload pending | Quit is cancelled (`before-quit` → `preventDefault`); dialog: "Your lesson with {student} is {pct}% uploaded. It's due in {time}. If you quit, the upload pauses until you open videdoo again." **Keep uploading** (default) / **Quit anyway** |
| Quit during a live lesson | Dialog: "You're in a lesson. Leave and stop recording?" |
| Windows shutdown/restart | Can't be blocked reliably; upload resumes at next login |
| Login | App starts minimized to the tray (`setLoginItemSettings`), resumes uploads |
| Second instance / deep link | Single-instance lock focuses the running app and passes the URL |

## Updates and packaging

- electron-builder → NSIS installer, `latest.yml` on GitHub Releases or an R2 bucket; `electron-updater`.
- Never install an update during a lesson or while uploading; install on next quit or prompt the teacher.
- Code signing: needed before real teachers (SmartScreen warnings otherwise). Options: Azure Trusted Signing or an OV/EV certificate. Unsigned builds are fine for Burak's own testing.
- CI: GitHub Actions `windows-latest` job builds the installer on tags.

## macOS later

Electron makes macOS a build target later. Needed then: Developer ID signing and notarization; Info.plist `NSCameraUsageDescription`, `NSMicrophoneUsageDescription`, `NSAudioCaptureUsageDescription`; screen-recording permission flow.
