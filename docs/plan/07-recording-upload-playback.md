# 07. Recording, upload and playback

## Recording (desktop renderer)

- Starts automatically when the call connects (decision 19: every lesson recorded, with a notice). The student sees a "Recording" indicator; the booking page and room show the notice text (see [08](08-web-app.md#legal-texts)).
- Inputs: program feed canvas track + recording audio mix (program audio + student audio).
- Encoder: WebCodecs `VideoEncoder` H.264 (`avc1`, 1280×720, 30 fps, ~1.5–2 Mbps, keyframe every 2 s) and `AudioEncoder` AAC 48 kHz ~96 kbps (Opus as fallback if AAC fails), run in a Worker.
- Muxer: **Mediabunny** writing **fragmented MP4**; each fragment is passed to `desktopBridge.recording.writeChunk` and appended to `recordings/<lessonId>/recording.part.mp4` on disk, so a crash loses at most a few seconds.
- Pausing: if the call drops and reconnects, keep recording the program feed (shows the reconnecting card); don't split files.
- Stop: at the end of the call or when the teacher presses End. Then `finalize` remuxes into a normal MP4 with the `moov` box at the start (fast start) → `recordings/<lessonId>/lesson.mp4`. Keep the fragments until the final file is checked (duration > 0, playable header).
- Disk check before the lesson: at least 2 GB free (config), warn otherwise.

### As built (M10)

Details and what is unverified: [progress/M10.md](../progress/M10.md).

- **Where:** `packages/media/src/recorder.ts` + `recorder.worker.ts` (encode and mux), `packages/call/src/studio/use-recording.ts` (when to start and stop), `apps/desktop/src/main/recordings.ts` (files, join, check), `packages/media/src/remux.ts` (the join, no DOM). The browser studio has no bridge and does not record.
- **Codecs:** the Worker asks the browser what it can encode: H.264 (`avc`), then VP9, then AV1; AAC, then Opus.
- **Files:** `recordings/<lessonId>/recording.part.mp4` (more parts are numbered `recording.part.2.mp4`, …). `finalize` joins every part, and an earlier `lesson.mp4`, into a new `lesson.mp4` with the metadata at the start (the packets are copied, not decoded), checks it and removes the parts. Free space is `fs.statfs`; the studio warns below 2 GB before the lesson.
- **`startedAt`:** `recordings.markStarted` (teacher, room open, first call wins) creates the `recordings` row with `dueAt = endsAt + 24 h`.

### As built (M12)

Details, differences and what is unverified: [progress/M12.md](../progress/M12.md).

- **Links:** `packages/shared/src/media-token.ts` signs `<key>\n<expiry>` with HMAC-SHA256; `recordings.view` returns `url` and `downloadUrl` (the Worker's when `R2_PUBLIC_MEDIA_BASE` and `MEDIA_TOKEN_SECRET` are set, otherwise presigned R2 reads) plus the status. It is called `view`, not `playbackUrl`.
- **Worker:** `apps/media-worker` (deploy with `npx wrangler deploy`; steps in M12.md). Only `recordings/` keys, signature checked before the bucket is read, single `Range`, `?download=1` for `Content-Disposition`.
- **Retention:** `recordings.sweepRecordings` (hourly) deletes the object and marks the row `deleted`; a student's delete (`requestDelete`) hides the recording at once and the file goes when the lesson has left `awaiting_confirmation` and `in_issue`. An expired file of a lesson that is `in_issue` is kept.
- **Page:** `RecordingSection` and `RecordingPlayer` in `packages/call/src/notes`, at the top of the page a lesson shows after it ends; chat messages inside the file show a time button that seeks the video.

### As built (M11)

Details, differences and what is unverified: [progress/M11.md](../progress/M11.md).

- **Server:** `recordings.ts` has the five upload functions of the table below (`startUpload` also returns `dueAt`; `completeUpload` takes an optional `durationSec`), `processDeadlines` (cron, every 10 minutes: `missed`, penalty, the 12 h and 2 h reminders) and `myPending` (web banner). `lib/r2Multipart.ts` has the S3 calls; `lib/holdback.ts` has `settleHoldback`, the single place that releases or takes the holdback, safe to call at any time (M13's escrow release calls it right after funding the holdback account).
- **Client:** `apps/desktop/src/main/uploader.ts` (queue and Effect program), `uploader-io.ts` (disk and network), `upload-notices.ts` (tray summary and notifications). The queue is `uploads.json` in the app's data folder.
- **Checked against the real bucket:** presigned `UploadPart`, create, complete, `HEAD`, abort and delete work (`devTools:r2MultipartProbe`). `ListParts` is not used; the saved ETags and `completeUpload` are the check.

## Recording in a browser (decisions W1 to W3)

A teacher can teach from `/studio/:lessonId` instead of the desktop app. The recorder, the compositor and the room are the same code; only where the pieces go differs. `packages/call` asks its host for a `RecordingBackend` (`open`, `writeChunk`, `finalize`, optional `diskSpace`); the desktop app's bridge is one, `apps/web/src/lib/browser-recording/` is the other. A page that runs inside the desktop app always uses the bridge.

- **Support check:** `VideoEncoder`, `AudioEncoder`, `Worker`, IndexedDB, and OPFS with `createWritable` (current Chrome and Edge). Without them the studio shows "This browser cannot record the lesson…" and the join button stays off (`recordingUnsupported` in the host).
- **While recording:** every piece goes into IndexedDB (`videdoo-recordings`, store `chunks`, keyed by lesson, part and sequence) before the recorder is told it is written. A `jobs` store keeps the state of each lesson's recording (`recording`, `ready`, `done`). A Web Lock `videdoo-recording-<lessonId>` is held for as long as a tab records, so another tab can tell a live recording from a dead one.
- **Stop:** `finalize` assembles the parts (a piece that starts earlier replaces what follows, a hole ends the part), joins them with `joinToFastStart` (the same function the desktop main process uses) into `recordings/<lessonId>/lesson-<time>.mp4` in OPFS, checks that it is not empty, and only then deletes the pieces. A second visit to the same lesson joins the new parts after the earlier file.
- **Upload:** `uploader.ts` mirrors the desktop uploader: `startUpload`, then 16 MiB parts, three at a time, `fetch` PUT to the signed URLs with up to four tries each, the part's ETag saved in the job after every part, `progress` every 5 s, `completeUpload`. The job holds the server's `uploadId` and the finished parts, so a resume sends only what is missing. `SIZE_MISMATCH`, `INVALID_PARTS` and `UPLOAD_NOT_STARTED` abort the server upload and start it again once. A server refusal (`FORBIDDEN`, `WRONG_STATUS`, `R2_NOT_CONFIGURED`, ...) marks the job `failed` and it is not retried by itself; a network problem is retried every 30 s and when the browser comes back online.
- **When it runs:** `BrowserUploads` (teaching shell and the browser studio) runs one pass at a time across tabs (Web Lock `videdoo-upload-runner`). A pass joins recordings whose tab died, and uploads the ready ones, never while any tab is recording. A small status at the bottom left shows finishing, uploading with a percentage, waiting or failed; closing the tab while a recording is on this computer asks first.
- **R2 CORS:** the page reads each part's `ETag` from the response, so the bucket's CORS rule needs `"ExposeHeaders": ["ETag"]` and `PUT` for the web origins (see [01](01-monorepo-and-stack.md#environments)). Without it the upload stops with `etag-hidden`.
- **Limits:** the recording stays in the browser's storage until it is on the server, so clearing site data before the upload ends loses it, and a private window or a full disk can refuse the pieces (the studio then says the recording stopped, as in the desktop app). Disk space is checked from `navigator.storage.estimate()` with the same 2 GB warning.

## Upload (desktop main process)

### Server side (Convex actions, `packages/backend/convex/recordings.ts`)

| Function | Does |
|---|---|
| `startUpload(lessonId, bytesTotal)` | Teacher-only. Creates/returns the multipart upload (`CreateMultipartUpload`), stores `uploadId`, `r2Key = recordings/<yyyy>/<mm>/<lessonId>.mp4`, `partSizeBytes` (16 MiB). Idempotent: returns the existing upload if already started |
| `signParts(lessonId, partNumbers[])` | Returns presigned `UploadPart` URLs (valid 6 h) |
| `progress(lessonId, bytesUploaded)` | Updates `bytesUploaded` for the web status |
| `completeUpload(lessonId, parts[{n, etag}])` | `CompleteMultipartUpload`, `HeadObject` to verify size, sets `ready`, `uploadedAt`, `expiresAt = +7 days`, `late = now > dueAt`, triggers `holdback_release` if on time, notifies the student |
| `abortUpload(lessonId)` | For a broken upload; next `startUpload` begins again |

R2 rules to respect: all parts the same size except the last (5 MiB minimum), max 10,000 parts; unfinished multipart uploads are aborted by R2 after 7 days (our deadline is 24 h, so this only matters for very late uploads, which restart). Before building on it, run a quick test that presigned `UploadPart` and `ListParts` work against R2 (expected from S3 compatibility).

### Client side (main process)

Written with Effect (see [01](01-monorepo-and-stack.md#libraries-and-where-they-go)): the queue, parallel parts, retry schedule and quit-time cancellation are Effect programs, run from the Electron main process.


- Upload queue persisted in local state: `lessonId, filePath, bytesTotal, uploadId, partSize, completedParts[{n, etag}]`.
- Starts after `finalize`, **never during a live lesson** (pauses if a lesson starts, resumes after).
- 3 parts in parallel, read with `fs.createReadStream({ start, end })`, PUT to presigned URLs with Node `fetch` (no CORS involved), retry with backoff, refresh URLs when they expire.
- Saves each ETag as it completes; on restart, resumes from saved parts (optionally checks `ListParts`).
- `powerSaveBlocker.start('prevent-app-suspension')` while uploading.
- Progress → tray tooltip/menu, renderer, and `recordings.progress` every ~5 s.
- After `ready`: keep the local file 7 days (config), then delete it.

## Deadline and penalty

- `dueAt = endsAt + 24h`, set when the lesson ends.
- Reminders to the teacher if not `ready`: tray notification right after the lesson, email + web banner at `dueAt − 12h` and `dueAt − 2h`.
- At `dueAt`: if not `ready` → `status = missed`, `holdback_penalty` (5% of price, doc 04), on-time upload metric drops. A later upload still completes and is shown to the student (`late = true`).

## Playback and download (web)

- Student and teacher of the lesson can watch and download while `ready` (decisions 18, 20).
- Signed access: Convex query `recordings.playbackUrl(lessonId)` returns a short-lived URL (2 h). Use a small **Cloudflare Worker** on our media domain that checks a signed token (HMAC with `MEDIA_TOKEN_SECRET`, see [01](01-monorepo-and-stack.md#environments)) and streams from an R2 binding with HTTP Range support (R2 presigned URLs only work on the S3 API domain, not a custom domain). Download = same URL with `?download=1` → `Content-Disposition: attachment`.
- Player: native `<video>` with custom controls, `controlsList="nodownload"`, name watermark overlay (deterrent only; see [research/05](../research/05-student-playback.md) on why recording can't be fully prevented).
- **Chat linked to the video** (decision G5): the saved chat sits beside the player; each message shows its time in the recording (`createdAt − recordings.startedAt`) and clicking it seeks the video there. Messages sent before the recording started show no time.
- Status shown on the lesson page: "Uploading (62%)" → "Ready until {date}" → "Expired" / "Deleted" / "Not uploaded".

## Retention and deletion

- **7 days after upload**, an hourly cron deletes the R2 object and sets `deleted`. An R2 lifecycle rule on `recordings/` deleting objects after 8 days is a safety net.
- **Student delete:** "Delete recording" on the lesson page (confirm dialog). It disappears for both student and teacher at once (UI), but the R2 object is removed only after the issue window has closed and no issue is open, so it's still available as evidence for a dispute (decision A3).
- Teacher keeps their local copy per the local retention setting.
- Shared notes are kept (text), see [05](05-call-and-studio.md#shared-notes-document).
