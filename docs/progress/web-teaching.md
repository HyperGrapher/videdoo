# Teaching from the browser

Request (14 December 2026): teachers can use the web UI for lessons if they wish, instead of the desktop app. Decisions W1 to W3 in [decisions.md](../decisions.md#teaching-from-the-browser-december-14-2026); the design is in [plan/07](../plan/07-recording-upload-playback.md#recording-in-a-browser-decisions-w1-to-w3).

## What was built

- **`packages/call`:** a `RecordingBackend` interface (`lib/recording-backend.ts`). `use-recording.ts` and the disk-space notice use the host's backend (`useRecordingBackend`); a page inside the desktop app still uses its bridge. New host flags `recording` and `recordingUnsupported`; a teacher on a browser that cannot record sees the notice and the join button stays off (`joinBlocked` on `RoomView`).
- **`apps/web/src/lib/browser-recording/`:** IndexedDB chunk and job stores, OPFS file store, in-memory stores for tests (`browser-stores.ts`, `memory-stores.ts`); `assemble.ts` (pieces to a part); `join.ts` (parts to a fast-start MP4 with the same `joinToFastStart` as the desktop app); `backend.ts` (the studio's backend, Web Lock per recording); `uploader.ts` (multipart upload with resume and retries); `runner.ts` (one pass: join dead recordings, upload ready ones, never while recording).
- **UI:** `/studio/:lessonId` is a real teacher page (it was test-only) and passes `teacher` to `WebCallHost`. **Start in browser** sits next to **Start in desktop app** in the lesson row and the dashboard's Today card (`start-browser`, `today-start-browser`). `BrowserUploads` (bottom left status, `browser-upload`) runs in the teaching shell and the studio; closing the tab with a recording on this computer asks first.
- **Strings:** `teachLessons.startBrowser`, `dashboard.today.startBrowser`, `call.studio.recording.unsupported`, `browserUpload.*` in en and tr.
- **No backend change.** The browser calls the same `startUpload`, `signParts`, `progress`, `completeUpload` and `abortUpload` as the desktop app.

## Needs a change outside the code

The R2 bucket's CORS rule needs `"ExposeHeaders": ["ETag"]` for the web origins (and `PUT`, already there). Without it the upload stops with `etag-hidden` and the recording stays in the browser. See plan/01.

## Checks run

- Unit tests (`browser-recording.test.ts`, 9): assembly (overlap, hole, order), recording into the stores and joining with real Opus fragments (the joined file is one fast-start MP4 of the right length, a second visit adds to it), the upload (parts, a retried part, resume without resending, hidden ETag), and a pass that joins a dead recording but uploads nothing while another lesson is recorded.
- e2e `browser-teaching.spec.ts`, run locally: a real lesson in two Chromium contexts with fake media. The tab records, pieces appear in IndexedDB during the lesson, after End lesson the OPFS file has `moov` before `mdat`, loads in a `<video>` with the right duration, and the job stays `ready` with an error code when R2 is unreachable; a browser without `VideoEncoder` cannot start; the lesson list offers both start buttons.

## Not verified

- **The real upload to R2.** The container has no R2 credentials and the test page cannot reach R2 (no CORS rules), so the parts, the ETag header and `completeUpload` were only run against fakes. This needs one real lesson from a browser on a deployment with the CORS change above.
- **Other browsers.** Only Chromium was run. Edge should match; Firefox and Safari are treated as unsupported unless they have all the pieces (OPFS `createWritable` and the encoders).
- **A long lesson.** Memory and storage use for a 50-minute lesson (about 700 MB) was not measured; the joined file is written to OPFS, not held in memory, but the join was only run on short fixtures and a few seconds of real recording.
- **Crash recovery by hand.** Closing the tab mid-lesson and reopening is covered by the recovery pass in a unit test, not in a browser.
- **How it looks.** The status line and the two start buttons were not looked at.
