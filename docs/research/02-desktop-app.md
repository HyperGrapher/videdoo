# 02. Desktop app: shell choice and responsibilities

> Research note from December 2026. Decisions are in [../decisions.md](../decisions.md) and the build plan in [../plan/](../plan/); where they differ from this note, the plan wins.

## The core constraint

During a lesson the teacher will often share another app (PowerPoint, a browser, a PDF reader). Your app's window is then **covered or minimized for most of the lesson**. The compositor (program feed canvas), the WebRTC sender and the WebCodecs recorder must keep running at full frame rate in that state. Browser engines throttle hidden windows (timers slow to about 1 per second, `requestAnimationFrame` stops). So the shell must let you **turn background throttling off**, reliably, on every OS you ship.

The second constraint is media: `getDisplayMedia` (screen share), two cameras, system audio, and WebCodecs H.264/AAC encoding must behave the same everywhere.

## Options compared (December 2026)

| Shell | Engine | Background throttling off | Screen share / permissions | Status | Size |
|---|---|---|---|---|---|
| **Electron** | Bundled Chromium on every OS | `backgroundThrottling: false` and `webContents.setBackgroundThrottling(false)`, Windows + macOS | `setDisplayMediaRequestHandler` lets you build your own window/screen picker; system audio via `audio: 'loopback'` | v43 stable (Chromium 150), very mature | Large: ~100–300 MB on disk |
| **Tauri v2** | WebView2 (Windows), WKWebView (macOS), WebKitGTK (Linux) | Option works **only on macOS 14+**; docs say "Unsupported" on Windows | Media permission handler since 2.12 (Sep 2026); macOS screen-share bugs still open (wry #1195) | 2.13 stable | Small: ~10–60 MB |
| **Tauri v3 + CEF** | Bundled Chromium | Should behave like Chromium | Like Chromium | **v3.0.0-alpha.0 only** | Large (Chromium) |
| **Wails v3** | WebView2 / WKWebView / WebKitGTK | No documented control | Permissions map covers camera/mic but **not display capture** | v3.0.0 just released | Small |
| **Electrobun** | System webview, optional bundled CEF | Not documented | A reviewer had to bundle CEF because the system webview lacked `getDisplayMedia` | v1 (Feb 2026) | ~14 MB, ~100 MB with CEF |
| **Neutralinojs** | System webview | No | No media-permission controls | v6.11 | Small |

Sources:

- Electron v43: https://releases.electronjs.org/release/v43.0.0 ; throttling fix in v42.9.2/v43.4.1: https://releases.electronjs.org/pr/52844 ; screen capture API: https://www.electronjs.org/docs/latest/api/desktop-capturer
- Tauri releases: https://v2.tauri.app/release/tauri/ ; permission handler: https://v2.tauri.app/release/tauri-runtime-wry/ ; throttling option (macOS 14+ only): https://docs.rs/tauri-utils/2.9.3/tauri_utils/config/struct.WindowConfig.html ; macOS media bug: https://github.com/tauri-apps/wry/issues/1195
- Tauri v3 CEF alpha: https://newreleases.io/project/github/tauri-apps/tauri/release/tauri-v3.0.0-alpha.0
- Wails v3: https://newreleases.io/project/github/wailsapp/wails/release/v3.0.0 ; permissions: https://v3.wails.io/features/windows/permissions
- Electrobun: https://electrobun.dev/blog/electrobun-v1/ ; https://blackboard.sh/electrobun/docs/apis/bundling-cef
- Size/benchmark comparison: https://betterstack.com/community/guides/scaling-nodejs/tauri-vs-electron-vs-deno-vs-electrobun/
- WebView2 throttles hidden views (~1000 ms timers): https://github.com/MicrosoftEdge/WebView2Feedback (ThrottlingControlScript spec); browser flags are dev-only: https://learn.microsoft.com/microsoft-edge/webview2/concepts/webview-features-flags
- WebCodecs only fully in Safari 26+: https://caniuse.com/webcodecs ; AAC encode support: https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection ; known encoder bugs: https://www.remotion.dev/docs/mediabunny/webcodecs-bugs

## Recommendation: Electron

I know you wanted to avoid Electron, but for this app it is the only option where every hard requirement is documented and supported today:

1. **Background throttling off on Windows and macOS** with one setting. This is the requirement that decides it.
2. **Same Chromium on both OSes**, so WebCodecs H.264 + AAC, WebRTC and two-camera capture behave identically. No Safari 26 floor on Mac, no WKWebView bugs.
3. **Your own screen/window picker** (show thumbnails of PowerPoint, Chrome etc. inside your UI) and **system audio loopback** for sharing a video with sound.
4. **Tray, cancellable quit, auto-start at login, single instance, deep links, auto-update, power-save blocker**: all built in.
5. **Clerk has an official Electron OAuth deep-link flow** (`@clerk/electron`, beta): sign-in opens in the system browser and returns to the app. There's no Tauri guide. https://clerk.com/docs/guides/configure/auth-strategies/oauth-deep-links

The cost is installer and disk size (~100+ MB) and memory. For a teacher tool that runs during paid lessons, reliability matters more than size.

**If size is a hard veto:** Tauri v2 on **Windows only**, because WebView2 is Chromium so the media APIs match. Before committing, run a one-day test: record a 60-minute lesson with the window minimized and covered, and check frame rate and audio sync. Tauri's throttling switch doesn't work on Windows, so you'd rely on workarounds (see the next section). Plan any Mac version around Tauri v3's CEF runtime once it is stable, not WKWebView.

Not recommended: Wails, Electrobun, Neutralino (missing display-capture permission or throttling control).

### Design so the shell can be swapped

Whatever you pick, keep the shell thin:

- All media logic (compositor, WebRTC, recorder, annotation) is plain TypeScript that also runs in Chrome. You can develop and test it in a browser tab.
- Drive the compositor from **incoming video frames** (`MediaStreamTrackProcessor` / `requestVideoFrameCallback` on the camera or screen track) and run encoding in a **Worker**, instead of `requestAnimationFrame`. rAF stops when hidden; this cuts your dependence on the shell's throttling setting. (Design advice, not from a source.)
- The shell only provides: file system, upload process, tray, notifications, deep links, screen picker, updates. Put these behind one small interface (`desktopBridge`), so moving to Tauri later means rewriting that bridge, not the app.

## What the desktop app is responsible for

The desktop app is the teacher's **studio**. The web app is where everything else (profile, calendar settings, bookings, wallet, messages, reviews) lives. The desktop app shows a light version of some web pages but doesn't own them.

### Owns (desktop only)

| Area | Responsibility |
|---|---|
| **Pre-lesson check** | Pick camera(s), mic, speakers; level meter; network test (TURN reachable, upload speed); disk space check for the recording |
| **Studio / program feed** | Compose slides (pdf.js), webcam PiP, second camera, screen/window share, tablet strokes, annotations into one canvas; layout presets and hotkeys; mix teacher mic + student audio + optional system audio with WebAudio |
| **Live call** | WebRTC with the student (send program feed, receive student cam/mic), data channel for slide page, strokes, chat, "raise hand" etc.; reconnect on network drops (ICE restart) |
| **Slides** | Load PDFs from the teacher's library (synced from the web), render, send page changes |
| **Recording** | Encode program feed + mixed audio with WebCodecs, write MP4 fragments to disk continuously, so a crash loses seconds, not the lesson |
| **Upload** | Background multipart upload to R2 after the lesson; resume after crash/reboot; keep going after the window closes; warn on quit; deadline countdown (doc 03) |
| **Tray presence** | Runs in the tray; upload progress; next-lesson reminder ("Lesson with Ayşe in 10 min"); opens the studio |
| **Tablet pairing** | Show QR code, accept the tablet peer, merge its strokes (doc 01) |
| **Local recordings** | List local files, show upload state, delete after confirmed upload (keep N days as safety) |
| **Auth** | Sign in through Clerk deep link; keep the session token securely (OS keychain) |
| **Updates** | Auto-update with signed builds; block an update from restarting the app during a lesson or an upload |

### Shows, but the web app owns

- Today's and upcoming lessons (read from Convex), with a "Start lesson" button that opens the studio.
- Past lessons and recordings (link to web playback).
- Unread messages count (link to web).

### Not in the desktop app

- Booking rules, availability editing, pricing, wallet/earnings, reviews, profile editing, admin. Keep those in the web app so there is one place to maintain them. Deep-link from the desktop app into the web pages.

## Code signing and distribution notes

- Windows: sign the installer (an OV/EV certificate or Azure Trusted Signing) or SmartScreen will warn teachers. Use Squirrel/NSIS via electron-builder or Electron Forge.
- macOS later: Developer ID signing + notarization; Info.plist entries for camera, microphone and (macOS 14.2+) `NSAudioCaptureUsageDescription` for system audio; screen recording permission is granted in System Settings.
- Auto-start at login (`setLoginItemSettings`) so pending uploads resume after a reboot.
