# 09. Milestones

Build order for Claude Code Web. Each milestone is about one session / one PR. Every milestone ends with `pnpm lint && pnpm typecheck && pnpm test` green and the docs in this repo updated if something changed. "Container check" = can be verified inside Claude Code Web. "Windows check" = Burak checks on a Windows PC.

Tip for each session: start the prompt with "Implement milestone Mx from docs/plan/09-milestones.md", and keep the plan docs in the monorepo's `docs/` folder so the agent can read them.

## M0. Monorepo skeleton

_Status: done. See [progress/M0.md](../progress/M0.md)._

- pnpm + Turborepo; `apps/web`, `apps/desktop`, `packages/{backend,shared,media,ui,i18n,config}` as in [01](01-monorepo-and-stack.md).
- TanStack Start hello page with Tailwind + shadcn/ui on Base UI (`shadcn init` in `packages/ui`), plus zustand, Zod, React Hook Form and `@hookform/resolvers` installed where [01](01-monorepo-and-stack.md#libraries-and-where-they-go) says; Electron app set up with electron-vite as in [06](06-desktop-app.md#starting-point-electron-vite-no-template-repo), opening a window that renders a React page from `apps/desktop/src/renderer`; Convex project in `packages/backend` with one query; Vitest, convex-test, Playwright set up.
- GitHub Actions: lint/typecheck/test on Linux; Windows job building an unsigned installer artifact.
- `CLAUDE.md` from [10](10-claude-md-template.md).
- Look (decisions U1, U2): theme provider in `packages/ui` with Light, Dark and System and no flash on load; the web hello page sits inside the `AppShell` (top bar, left nav, center column, right rail) from [08](08-web-app.md#look-and-layout) with placeholder items; the desktop window renders dark only.

Container check: all commands green; Playwright opens the web hello page, switches the theme and finds the `dark` class on `<html>`, and checks that the right rail hides below 1280 px; Playwright `_electron` launches the Linux build under `xvfb-run` and finds the window and `window.desktopBridge`. Windows check: installer installs and opens the window.

## M1. Auth, users, roles, i18n

_Status: done. See [progress/M1.md](../progress/M1.md)._

- Clerk in web; Convex auth config; `users.syncMe` creates/updates the user (roles, uiLanguage, timeZone, displayCurrency, 18+ checkbox at sign-up).
- i18next with TR/EN, header switcher, missing-key CI check.
- Role guards for `/app`, `/teach`, `/admin` (admin role set manually in Convex dashboard).
- Learning profile: `/app/welcome` after sign-up and the section in `/app/settings` (decision G4).
- `@axe-core/playwright` check on the pages built so far, kept in CI from here on (decision G6).

Container check: e2e with Clerk test mode (or mocked identity in convex-test); TR/EN switch test; axe finds no serious issues.

## M2. Ledger and wallet

_Status: done. See [progress/M2.md](../progress/M2.md)._

- `packages/shared/money.ts` (split, rounding), `currency.ts` (EUR/USD/TRY display), `policy.ts` (defaults), `settings` document.
- Ledger tables and a single `postTransaction` helper enforcing zero-sum, idempotency and no negative wallets.
- Simulated top-up page, wallet page with history, display-currency formatting.

Container check: exhaustive unit tests for money math; convex-test for idempotency, zero-sum, negative-balance rejection.

## M3. Teacher application, approval, profiles, search

**Status: done in the container. See [docs/progress/M3.md](../progress/M3.md).**

- Application wizard with R2 uploads (photo, intro video, credentials); admin queue; approve creates `teacherProfiles`.
- Pricing page with limits by type; package discounts.
- Public search and profile pages.

Container check: e2e apply → admin approve → profile visible in search.

## M4. Availability and booking

**Status: done in the container. See [docs/progress/M4.md](../progress/M4.md).**

- Availability editor (weekly rules + exceptions, time zone aware), `freeSlots` (pure function in shared, heavily tested incl. DST for student zones).
- Booking: trial/single, request-and-accept + instant toggle, escrow hold, request expiry job, accept/decline/propose time, student cancel (>24 h), teacher cancel, reschedule.
- Packages: buy, book from package, expiry job with re-pricing.
- Commission rate selection with campaigns (snapshotted); admin campaigns page.
- Reminder scheduling (in-app only for now).
- Booking note (contact filter applied) and learning snapshot on the lesson; both shown on the teacher's request card (decision G4).
- `/app/teachers` (My teachers) with Book again.

Container check: convex-test for every transition and its ledger entries; e2e book → accept → cancel paths.

## M5. Messaging and notifications

**Status: done in the container. See [docs/progress/M5.md](../progress/M5.md).**

- Conversations, messages, contact filter until first paid lesson, block/report.
- Notifications table + bell; Resend emails (TR/EN) with ICS for bookings; reminder emails.
- **Calendar feed** (decision G3): token on users, Convex HTTP action serving the `.ics`, settings UI with Copy / add to Google or Outlook / Reset.

Container check: filter unit tests; email rendering snapshot tests (Resend mocked); feed tests: a booked lesson appears, a reschedule changes the time and raises `SEQUENCE`, a cancellation sends `STATUS:CANCELLED`, a reset token returns 404.

## M6. Call core (browser only)

**Status: done in the container. See [docs/progress/M6.md](../progress/M6.md).**

- Signaling via Convex `signals`, perfect negotiation, TURN credentials action (Cloudflare API), reconnect with ICE restart.
- Student room page and a **teacher studio running in a browser tab** (mock desktop bridge).
- Fixed transceivers, screen-share-only mode, device check that never blocks, Join button for autoplay.
- Attendance pings and `verified` computation.
- Mic defaults and level meter in the device check.
- **Connection quality** (decision G2): stats-based indicator on both sides, automatic downgrade with `setParameters`, Audio only (`quality` message) and Rejoin, events in `attendanceEvents`.
- **Lesson timer** (decision G1): time left from server time, 5 and 1 min notices, end grace, room close and `endedAt`, End lesson button.
- Dev "test lesson".

Container check: Playwright with two browser contexts and fake media devices connects teacher ↔ student, exchanges data-channel messages, survives a simulated disconnect; attendance totals computed. Audio only stops incoming video frames on the student while audio and data-channel messages continue; Rejoin reconnects; with fake timers the room closes at end + grace and over-time doesn't count toward `verified`.

## M7. Program feed and studio UI

**Status: done in the container. See [docs/progress/M7.md](../progress/M7.md).**

- Compositor in a Worker (OffscreenCanvas), sources: slides (pdf.js), webcam, second camera, screen share, placeholder; layout presets + hotkeys; crop/rotate/contrast for cameras.
- WebAudio mix (mic, system audio, student audio for recording).
- Slide library (upload PDFs), slide sync over the data channel, annotation (perfect-freehand) with strokes over the data channel, rendered on the student's slide view.
- In-lesson chat saved to `lessonChat` (with the contact filter).
- Slide page sync and strokes keep working while audio only is on (decision G2).
- Board decks (blank/lined/squared pages, images) and image uploads in the slide library.
- **Student pen** (decision S1, [05](05-call-and-studio.md#student-pen)): "Let student draw" switch (hotkey `P`) sent in `state`; student drawing layer on the room's pdf.js view with pen/highlighter/eraser/undo in the student colour; student strokes drawn into the program feed on their own layer; "Clear student ink"; studio-side enforcement (switch off, wrong source or page, rate limit); pen hidden on phones and during screen share.

Container check: Playwright with fake devices verifies the outgoing track renders frames, layout switching, slide page sync and stroke messages reach the student page. With the pen allowed, a student stroke reaches the studio and changes program-feed pixels; with it off, the studio drops the student's strokes. Unit tests for the stroke protocol (both authors, clear scopes, undo). Chat survives a page reload.

## M8. Shared notes

**Status: done in the container. See [docs/progress/M8.md](../progress/M8.md).**

- `@convex-dev/prosemirror-sync` + Tiptap editor component in `packages/ui`; one doc per lesson; access rules; read-only after 24 h; panels in student room and studio; notes and saved chat on the lesson page afterwards.
- Pair **notebook** (second doc per teacher–student pair) with the Vocabulary/Corrections/Homework template, Notebook tab, "Add to notebook" from chat and notes, `/app/notebooks` and `/teach/students`.

Container check: two browser contexts editing the same doc converge; access denied for a third user; the notebook from lesson 1 is open in lesson 2 with the same pair.

## M9. Electron shell

**Status: done in the container (Windows checks pending). See [docs/progress/M9.md](../progress/M9.md).**

- Wrap the studio in Electron: `backgroundThrottling: false`, own screen/window picker via `setDisplayMediaRequestHandler` + `desktopCapturer` (with system audio loopback option), preload `desktopBridge`.
- Clerk deep-link sign-in (`videdoo://`), single-instance, tray with next-lesson reminders, hide-on-close, start at login, electron-updater wiring.
- Desktop home screen (today's lessons, "Start lesson").
- Tech check for teacher applications.

Container check: Linux build compiles; unit tests for main-process modules with mocked Electron APIs. Windows check: sign-in, tray, picker shows PowerPoint/Chrome windows, a 30-min test lesson with the studio window minimized keeps 30 fps on the student side.

## M10. Recording

**Status: done in the container (Windows checks pending). See [docs/progress/M10.md](../progress/M10.md).**

- WebCodecs + Mediabunny fragmented MP4 in a Worker; chunks written through `desktopBridge.recording`; finalize to fast-start MP4; disk space check; recording indicator for the student; `recordings.startedAt` set at the first frame (decision G5).

Container check: in Chromium with fake devices and the mock bridge (writes to memory/OPFS), record 60 s, finalize, verify the MP4 parses (Mediabunny input) with expected duration and tracks. Windows check: 60-min recording with window minimized; file plays in VLC and Chrome; A/V in sync.

## M11. Upload and deadline

**Status: done in the container (Windows checks pending). See [docs/progress/M11.md](../progress/M11.md).**

- Convex `startUpload/signParts/progress/completeUpload/abortUpload` with the R2 S3 API.
- Main-process uploader with persisted queue, 16 MiB parts, 3 parallel, resume, retries, pause during lessons, power-save blocker.
- Quit dialog with progress and deadline; first-close notification.
- `dueAt`, reminders, holdback release/penalty, `missed` state, metric.

Container check: uploader integration test against a local S3-compatible server (e.g. MinIO in Docker if available, else a mock) including kill-and-resume; convex-test for holdback ledger paths. Windows check: close window mid-upload (continues), quit (dialog), reboot mid-upload (resumes at login).

## M12. Playback, download, retention

**Status: done in the container (deploying the Worker and the real-browser checks pending). See [docs/progress/M12.md](../progress/M12.md).**

- Media Worker (Cloudflare) with signed tokens and Range support; `playbackUrl` query; player with watermark; download.
- Saved chat beside the player with clickable times from `recordings.startedAt` (decision G5; the studio sends `startedAt` in M10).
- Student delete (deferred physical delete), 7-day expiry cron, R2 lifecycle rule, local file cleanup in desktop.

Container check: Worker unit tests (token validation, Range); convex-test for expiry and deferred delete; e2e: clicking a chat message seeks the player to the right second.

## M13. Completion, issues, reviews, reliability

**Status: done in the container (real mailbox and real-lesson checks pending). See [docs/progress/M13.md](../progress/M13.md).**

- End-of-lesson → `awaiting_confirmation`, confirm/rate, auto-confirm jobs (24 h verified / 72 h), no-show buttons after 15 min.
- A lesson the teacher never joined (M6 moves it to `awaiting_confirmation` unverified) is refunded to the student, not auto-confirmed: the 72 h auto-confirm must not pay out a lesson without attendance by the teacher. Releasing the first paid lesson of a pair calls `markFirstPaidLesson` (M5), which lifts the contact filter.
- Issues flow with 3-day response and admin decision; resolutions as ledger transactions.
- Private ratings, public reviews after 3 lessons with moderation.
- Daily stats and visibility job (90-day rules); ranking score in search.

Container check: convex-test for every path with fake timers.

## M14. Payouts and admin completion

**Status: done in the container (Turkish text and real-mailbox checks pending). See [docs/progress/M14.md](../progress/M14.md).**

- Payout request (min 30), admin mark paid/reject.
- Admin lessons, issues, ledger lookup/adjust, users/reports, settings editor, audit log.

Container check: e2e admin flows.

## M15. Hardening before real users

**Status: hardening items done in the container (rate limits, error tracking, keyboard walk-through, signing setup). Legal pages, account deletion/export, the staging load run and a real signed installer are open. See [docs/progress/M15.md](../progress/M15.md).**

- Legal pages (TR/EN) and recording notices; account deletion/export.
- Error tracking (e.g. Sentry) in web and desktop; rate limits on signaling and messages.
- Load sanity: 20 concurrent test lessons on staging.
- Accessibility pass (decision G6): keyboard-only walk-through of sign-up, booking, the lesson room and the studio; contrast check in both web themes and the desktop dark theme; fix what axe and the walk-through find.
- Code signing for the Windows installer.
