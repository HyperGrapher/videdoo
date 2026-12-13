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
| Sign-in | System browser on the web app's `/desktop/sign-in` page (Clerk), a one-time code back through `videdoo://auth`, PKCE exchange for a refresh token in OS secure storage (`safeStorage`); short Convex tokens signed by the deployment (see "As built (M9)") | Clerk |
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
- Code signing: needed before real teachers (SmartScreen warnings otherwise). Options: Azure Trusted Signing or an OV/EV certificate. Unsigned builds are fine for Burak's own testing. **As built (M15):** `electron-builder.signed.yml` and `pnpm dist:win:signed` sign with a certificate from `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` (on Windows); the account or certificate itself is still to be bought, and the signature is unverified.
- CI: GitHub Actions `windows-latest` job builds the installer on tags.

## macOS later

Electron makes macOS a build target later. Needed then: Developer ID signing and notarization; Info.plist `NSCameraUsageDescription`, `NSMicrophoneUsageDescription`, `NSAudioCaptureUsageDescription`; screen-recording permission flow.

## As built (M9)

Details and what is unverified: [progress/M9.md](../progress/M9.md).

- **The studio is the shared `@videdoo/call` package**, not a copy. The renderer wraps `CallRoom side="teacher"` in `CallHostProvider` (back button, our screen picker).
- **Sign-in** is own, not Clerk-in-Electron (Clerk does not support a packaged `file://` page). Flow: the app makes a PKCE verifier/challenge and a `state`, opens `<web>/desktop/sign-in?challenge&state`; the signed-in web page calls `desktopAuth.start` and opens `videdoo://auth?code&state`; the app calls `desktopAuth.exchange` (code lives 2 min, works once) and keeps the 30-day **refresh token** in `safeStorage` (main process only); `desktopAuth.token` returns a 10-minute Convex JWT signed by the deployment (`customJwt`, audience `videdoo-desktop`); the renderer's Convex client asks the bridge for it. Sessions are rows in `desktopSessions` (hashed), at most 10 per account, ended by sign out or when the account is suspended.
- **Bridge** (`packages/shared/src/desktop-bridge.ts`): `version`, `auth`, `screens`, `lessons`, `settings`, `updates`, `techCheck`, `openExternal`. Every IPC handler checks the sender's frame URL and validates arguments with zod; the preload validates results again. `recording` (M10: `open`, `writeChunk`, `finalize`, `diskSpace`) and `uploads` (M11: `list`, `onProgress`) are in. Quitting while a recording uploads asks first (progress and deadline); the upload continues the next time the app starts.
- **Screen picker:** `screens.list()` (thumbnails, icons), `screens.choose({id, systemAudio})`; `setDisplayMediaRequestHandler` answers the next `getDisplayMedia` with that source only (`useSystemPicker: false`).
- **Permissions:** camera, microphone and display capture only for our own page.
- **Deep links:** `videdoo://auth`, `videdoo://lesson/<id>`, `videdoo://tech-check`. A link arrives as a second launch (Windows) or `open-url` (macOS) and is parsed with strict patterns.
- **Quit:** `before-quit` is cancelled until the lifecycle agrees; `window-all-closed` completes an agreed quit (Electron does not reach `will-quit` otherwise once a listener exists). Updates install only through the lifecycle, never in a lesson.
- **Updates:** `electron-updater` is wired, and on only when the build has an `app-update.yml` (a `publish` target in `electron-builder.yml`, still `null`).
- **Tech check** for applicants: `convex/techCheck.ts` (`begin`, `save`), `shared/tech-check.ts` (the verdict), the renderer's `tech-check` screen; the upload probe runs in the main process.
