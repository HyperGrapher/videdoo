# 03. Recording and background upload

> Research note from December 2026. Decisions are in [../decisions.md](../decisions.md) and the build plan in [../plan/](../plan/); where they differ from this note, the plan wins.

Requirements from Burak:

- Upload keeps going if the teacher closes the app; the main window can close but the upload continues until done.
- If the teacher tries to exit with an incomplete upload, show a notification.
- Teachers must upload each finished lesson within a set time after the lesson.
- Students can play back or download only once the upload is complete.

## Recording on disk

- The recorder writes **fragmented MP4** (Mediabunny supports this) in segments, for example a new file or fragment every 10–30 seconds, into an app data folder: `recordings/<lessonId>/`.
- A small local database (SQLite or a JSON manifest per lesson) tracks: lesson id, segment files, total size, duration, state (`recording`, `finalizing`, `queued`, `uploading`, `uploaded`, `failed`), and upload progress.
- After the lesson ends, the app **finalizes** one MP4 (remux the fragments, fast) so playback in the browser is simple. Keep the fragments until the final file is verified.
- Upload **never runs during a live lesson**, so the call has all the bandwidth. If an old upload is running when a lesson starts, pause it and resume afterwards.

## Upload design

### Run the upload outside the window

Run the uploader in **Electron's main process** (Node), not in the page. Reasons:

- It survives the window being closed or destroyed.
- It isn't throttled like a hidden page.
- Node requests aren't subject to CORS, so you don't need browser CORS rules on the bucket for uploads (you still need them for browser playback). https://developers.cloudflare.com/r2/buckets/cors

A separate Windows service or helper process is only needed if uploads must continue **after the user logs out of Windows**. For "after the window closes", a tray app is enough.

### Flow

1. App asks Convex: "start upload for lesson X" → Convex checks the teacher owns the lesson, calls R2 `CreateMultipartUpload`, stores `uploadId` and key, returns them.
2. App asks Convex for **presigned URLs** for batches of part numbers (e.g. 20 at a time, valid for a few hours).
3. App PUTs each part to R2 (2–4 in parallel), records each part's number and **ETag** on disk as it completes.
4. When all parts are done, app sends the part list to Convex → Convex calls `CompleteMultipartUpload`, checks the object size, marks the recording `ready`, and the student can watch.

### R2 limits that shape this

- Parts: **5 MiB minimum** (last part can be smaller), 5 GiB maximum, up to 10,000 parts.
- **All parts except the last must be the same size.** So cut the final MP4 into fixed parts (e.g. 16 MiB), not one part per recording segment. A 60-minute lesson at ~2.5 Mbps is roughly 1.1 GB, so about 70 parts of 16 MiB.
- R2 **aborts incomplete multipart uploads after 7 days** by default. Your upload deadline must be shorter, or the app must restart the upload from scratch.
- Presigned URLs: 1 second to 7 days expiry; they only work on the S3 API endpoint, not a custom domain; Content-Type is part of the signature.

Sources: https://developers.cloudflare.com/r2/objects/multipart-objects ; https://developers.cloudflare.com/r2/buckets/object-lifecycles ; https://developers.cloudflare.com/r2/api/s3/presigned-urls/

To verify with a quick test before building on it: presigning `UploadPart` and calling `ListParts` on R2 (both expected from S3 compatibility, not explicitly confirmed in R2 docs).

### Resume after crash, reboot, or network loss

- Persist `uploadId`, key, part size, and every completed part's number + ETag.
- On start, read that state (and optionally `ListParts` from R2) and upload only missing parts.
- Retry failed parts with exponential backoff; pause on no network; resume automatically.
- Auto-start the app at login (minimized to tray) so an interrupted upload resumes after a reboot.

## Closing the window vs quitting

| Teacher action | What happens |
|---|---|
| Clicks the window's X | Window hides, app stays in the tray. First time only: a notification "videdoo is still running in the tray to finish your upload". |
| Tray menu → Quit, with no pending upload | App quits. |
| Tray menu → Quit, with a pending upload | Quit is cancelled; a dialog: "Your lesson with Ayşe is 62% uploaded. It's due in 21 hours. If you quit, the upload pauses until you open videdoo again." Buttons: **Keep uploading** (default) / **Quit anyway**. |
| Windows shutdown or restart | Electron's quit events don't fire on shutdown. Windows gives apps about 5 s; apps without a visible window can't block it. Don't try to block shutdown; rely on resume at next login. Optionally show a reason with `ShutdownBlockReasonCreate` if a window is visible. |
| Laptop goes to sleep | While uploading, use `powerSaveBlocker.start('prevent-app-suspension')` so Windows doesn't idle-sleep. It can't stop a user closing the lid; upload resumes on wake. |

Sources: Electron app events (and that they don't fire on OS shutdown): https://electronjs.org/docs/latest/api/app ; power save blocker: https://electronjs.org/docs/latest/api/power-save-blocker ; Windows shutdown behaviour: https://learn.microsoft.com/en-us/windows/win32/shutdown/shutdown-changes-for-windows-vista , https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-shutdownblockreasoncreate ; sleep: https://learn.microsoft.com/windows/win32/api/winbase/nf-winbase-setthreadexecutionstate

## The upload deadline

Suggested rules (adjust after deciding the policy):

- **Deadline:** e.g. 24 hours after the scheduled end of the lesson. Must be under R2's 7-day multipart expiry; 24–48 h is typical for a requirement like this.
- **Server is the source of truth:** Convex stores `recordingDueAt` per lesson and the recording state. The desktop app only reports progress.
- **Reminders:**
  - Tray notification right after the lesson: "Uploading lesson…".
  - If not uploaded: email (Resend) + web banner at 50% of the window and 2 hours before the deadline.
- **What happens when it's missed** (decided: see ../decisions.md). Options:
  - Mark "recording missing", visible to admin and counted in a teacher reliability metric.
  - Hold the teacher's earnings for that lesson in escrow until the recording arrives (strong incentive, works well with the credit system in doc 06).
  - Let the student file a "lesson issue" (doc 07).
- **What the student sees:** "Recording processing (teacher's app is uploading)" → "Ready to watch" → or "Recording not available" after the deadline.

## Local copies

Keep the local file for N days after a confirmed upload (e.g. 7), then delete automatically to save disk space. Show disk usage in settings.
