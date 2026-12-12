# 05. Student playback and recording protection

> Research note from December 2026. Decisions are in [../decisions.md](../decisions.md) and the build plan in [../plan/](../plan/); where they differ from this note, the plan wins.

Requirement: students can't save during the stream, but can play back or download from the web UI once the recording is fully uploaded.

## Be honest about what's possible

- **A web page can't stop screen recording of a live WebRTC call.** Any student can run OBS, the Windows Snipping Tool's recorder, a phone pointed at the screen, etc. There's no flag to mark a WebRTC stream as protected. https://groups.google.com/g/discuss-webrtc/c/TVY-q0NYyss
- **DRM (EME / Widevine) doesn't apply to live WebRTC.** It only protects playback of encrypted media files, and even then only hardware-level DRM (Widevine L1, PlayReady SL3000) reliably blocks capture; desktop Chrome/Firefox generally only have Widevine L3. https://docs.axinom.com/services/drm/technical-articles/drm-protection-and-screen-recording/

So "can't save during the stream" means: **the app offers no save/record button and no download until upload is complete.** That's the realistic and normal level: italki, Preply and Cambly don't try to block screen capture either.

## What you can do

| Measure | Purpose |
|---|---|
| No record/save control in the student UI; the video element has no download menu (`controlsList="nodownload"`, custom controls) | Removes the easy path |
| **Visible watermark** with the student's name or email, moving slowly across the live feed and playback | Deters sharing; makes a leak traceable |
| Recordings served only through **short-lived signed URLs** or a Cloudflare Worker that checks the session | Links can't be passed around |
| Burn the watermark into the **downloaded** file (optional, costs processing) | Traceable downloads |
| Terms of use: lesson recordings are for personal study, not for publishing (Cambly tells students not to post lesson videos without the tutor's permission: https://studentsupport.cambly.com/hc/en-us/articles/360000312686-Download-a-lesson-video) | Legal basis to act on leaks |

Note: burning a watermark into the file needs re-encoding, which means a server job (cost) or doing it in the teacher app before upload (the teacher app knows the student's name, so it can draw the watermark onto the program feed during recording, for free). The live watermark on the student side is just an HTML overlay.

## Playback and download flow

1. Recording state in Convex: `pending_upload` → `uploading` (progress %) → `ready` → (`expired` after retention).
2. Student's lesson page shows the state. When `ready`: a player + a Download button.
3. **Playback:** the page asks Convex for a signed GET URL valid for e.g. 2 hours. R2 presigned URLs work only on the S3 API domain; to use your own domain (e.g. `media.videdoo.app`), serve through a small Worker that verifies a token and streams from an R2 binding, supporting HTTP Range requests for seeking. https://developers.cloudflare.com/r2/api/s3/presigned-urls/
4. **Download:** same signed URL with `response-content-disposition=attachment`.
5. MP4 must have the `moov` box at the start ("fast start") so the browser can play before the whole file downloads. Mediabunny can write it that way when finalizing.
6. R2 has no egress fees, so playback and downloads cost only operations, not bandwidth.

## Retention (needs a decision)

- How long are recordings kept? Options: forever while the account is active; 6–12 months; or tied to a storage quota.
- R2 storage is about $0.015 per GB-month (check current pricing). At ~1 GB per hour lesson, 1,000 hours of lessons ≈ 1 TB ≈ $15/month. Retention policy matters as you grow.
- Consider a lower recording bitrate (e.g. 720p, 1.5–2 Mbps): slides and handwriting compress very well.

## Consent and privacy

Every lesson is recorded by default, which is stricter than italki and Preply (both: audio only, both sides opt in) and similar to Cambly (video recorded, students can download). See doc 08 and doc 09 for the KVKK/GDPR notes: you'll need a clear notice before the first lesson, a stated purpose and retention period, and legal advice before real users.
