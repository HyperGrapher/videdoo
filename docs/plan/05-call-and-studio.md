# 05. Call and studio

Everything in this doc lives in `packages/media` (browser code) and `packages/ui` (React), except the Electron-specific parts noted.

## Connection

- **Peers:** teacher studio ↔ student browser, one `RTCPeerConnection`, "perfect negotiation" pattern (teacher is impolite, student polite).
- **Signaling:** Convex `signals` table. Each side subscribes to `signals.forMe(lessonId)` and sends with `signals.send`. Only the two lesson participants can read or write a lesson's signals, and only from 10 min before start until the end + 15 min.
- **ICE servers:** a Convex action `turn.credentials(lessonId)` calls the Cloudflare TURN API to mint short-lived credentials (valid for the lesson + 1 h) and returns STUN + TURN URLs (UDP, TCP and TLS 443). Never ship static TURN credentials in the app.
- **Reconnect:** on `iceConnectionState` `disconnected` for more than 5 s, the impolite side does an ICE restart. Show "Reconnecting…" on both sides. The recording keeps running (it records the program feed, not the network).
- **Transceivers (fixed):** teacher sends 1 video (program feed) + 1 audio (program mix); student sends 1 video (camera) + 1 audio (mic). Always negotiate all four, even with no devices (`recvonly`/silent tracks), and attach devices later with `replaceTrack()`.

## As built (M6)

What the code does where it adds to or differs from the text above:

- **The student answers on the offer's transceivers.** The teacher creates the four (two per direction) and offers; a browser does not reuse transceivers a page added with `addTransceiver` for an incoming offer (found in the e2e run: the student's tracks were never sent). So the student adds none, takes the offer's, sets them to `sendrecv` before answering, and attaches its tracks with `replaceTrack`. The student never offers (perfect negotiation is kept for the glare rules, but the fixed transceivers never need a renegotiation from that side).
- **Sessions.** Each connection has a random session id carried in every signal (`s`, and `t` for the session it answers). Signals of a dead session are dropped, an offer from a new session replaces the connection, and the student sends a `ready` signal when it arrives, so a reload or Rejoin on either side recovers. The data channel is negotiated (`id: 0`), so neither side has to create it first.
- **Audio only works from either side.** The `quality` message can come from the teacher too, and the side that receives it stops its own video as well, so both directions stop. A rejoin keeps the switch.
- **The quality monitor** samples every 2 s; three weak or bad samples in a row (about 6 s) lower the video one step, three good ones raise it. Steps: 2.5 Mbit/s, 1.2 Mbit/s, 600 kbit/s at 1.5× smaller and 24 fps, 300 kbit/s at 2× smaller (360p) and 15 fps. Bad for 20 s suggests audio only.
- **Rejoin** is always on the controls; the link reports `failed` (with a banner) after 15 s without recovery.
- **The call numbers** are a `call` group in the settings (`roomOpenMin` 10, `endGraceMin` 5, `signalsAfterEndMin` 15, `verifiedShareBp` 5000, `pingIntervalSec` 30, `timerNoticeMin` 5 and 1), defaults in `packages/shared/src/policy.ts`.
- **ICE servers:** `turn.credentials` calls Cloudflare's `generate-ice-servers` with a TTL to an hour after the signaling window. Without `CF_TURN_KEY_ID` and `CF_TURN_API_TOKEN`, or when the call fails, it answers with public STUN and `turn: false`.
- **Where the code is:** `packages/media` (peer, quality, devices, clock, call store), `apps/web/src/call` (the hook, the room and the device check), routes `/lesson/:id` and `/studio/:id`. The call UI moves to `packages/ui` when the Electron studio needs it (M7+).

## Data channel protocol

One ordered, reliable channel `"lesson"`, JSON messages with a `type` and `v` (version):

| Type | From | Payload |
|---|---|---|
| `slide.open` | teacher | `deckId`, `page`, `pageCount` (`deckId` can be a board deck, see Whiteboard pages) |
| `slide.page` | teacher | `page` |
| `stroke.begin/points/end` | both (student only while the pen is allowed) | `id`, `author` (`teacher`/`student`), `tool` (pen/highlighter/eraser), `color`, `width`, `page` (a student always names it; the studio drops a mismatch), points `[x, y, pressure, t]` normalized 0–1 to the slide |
| `stroke.clear` | teacher | `page`, `scope` (`all`/`student`) |
| `stroke.undo` | both | `author`, `id` (removes that author's own stroke) |
| `chat` | both | `id`, `text`, `at` (the sender also saves it through `lessonChat.send`, so it survives a dropped call) |
| `state` | teacher | layout name, whether screen share is on, recording on (shown to student), `studentPen` (on/off) |
| `quality` | student | `mode`: `full` / `audio_only` (the student's Audio only switch, decision G2) |
| `ping` | both | latency check |

The student page renders strokes on its own pdf.js slide view, so slides stay sharp even when video quality drops. The student draws on that same view when the teacher allows it (see [Student pen](#student-pen)).

## Program feed (teacher)

A single canvas (1280×720 default, config) that is **both** sent to the student and recorded.

**Sources:** slide (pdf.js render of the current page + annotation layer), webcam, second camera, screen/window share, placeholder card (name + photo when there is no video).

**Layout presets** (hotkeys 1–6):

| Preset | Main | Overlay |
|---|---|---|
| Slides + face | Slide | Webcam PiP (corner, draggable) |
| Screen + face | Screen share | Webcam PiP |
| Notebook + face | Second camera | Webcam PiP |
| Face only | Webcam | — |
| Side by side | Slide or screen | Webcam half |
| Screen only | Screen share | — |

**Rendering loop:** drive frames from the main source's video frames (`requestVideoFrameCallback` / `MediaStreamTrackProcessor`), with a fallback timer at the target fps, and do the drawing in a Worker with `OffscreenCanvas`. Do **not** depend on `requestAnimationFrame` (it stops when the window is hidden). Output: `canvas.captureStream(30)` → WebRTC track + recorder.

**Mic defaults:** every `getUserMedia` audio request asks for `echoCancellation`, `noiseSuppression` and `autoGainControl` (all `true`); the device check shows a mic level meter on both sides.

**Audio mix (WebAudio):** teacher mic + optional system audio (screen share) → program audio sent to the student. Recording mix = program audio + student's incoming audio. With no mic: silent source so tracks always exist.

**Annotation:** pointer events on the slide or screen-share area in the studio, smoothed with perfect-freehand, drawn into the program feed and sent as strokes. Pen pressure works with pen tablets/displays plugged into the PC. The student's strokes (when allowed) are drawn into the same feed on their own layer. Strokes are not saved after the lesson (decision).

**Second camera:** a second `getUserMedia` with another `deviceId`. Crop, rotate and a contrast boost per camera source. Self-view mirrored, outgoing feed never mirrored. Device picker warns to use separate USB ports.

**Slides:** teacher uploads PDFs to their slide library (web or desktop) → R2. In a lesson, the teacher opens a deck; both sides fetch the PDF through a signed URL and render with pdf.js.

**Whiteboard pages** (decision L4): the teacher can open a **board** instead of a PDF: blank, lined or squared pages, added on the fly with "New page". Teachers can also upload **images or worksheets** (PNG/JPG), which become one-page decks in the slide library, and drop an image onto a board page. Boards and images use the same `slide.*` and `stroke.*` messages and render the same way on the student side, so they cost almost nothing extra. The student can draw on them too when the teacher allows it ([Student pen](#student-pen)); the board is in the recording and isn't saved as strokes.

**Screen share:** in Electron, the app's own picker (window/screen thumbnails from `desktopCapturer`, optional "Share system audio"); in a plain browser (dev), the standard `getDisplayMedia` picker.

## Student pen

Decision S1. The student can draw on slides, board pages and uploaded images when the teacher turns on **"Let student draw"**.

- **Switch:** in the studio toolbar, off by default at the start of every lesson, hotkey `P`. It goes to the student in the `state` message (`studentPen`). The student room shows a pen button only while it's on, with a short "Your teacher let you draw" notice the first time.
- **Where:** only when the main source is a slide, board page or image deck. The button hides during screen share, face-only and second-camera layouts, because the student only has video of those.
- **Student tools:** pen, highlighter, eraser and undo, all acting on the student's own strokes only. One fixed student colour (config, default blue) and two widths; the teacher's palette doesn't offer that colour, so the two are always told apart.
- **Teacher control:** "Clear page" clears both; "Clear student ink" (`stroke.clear` with `scope: "student"`) clears only the student's. Turning the switch off keeps what's drawn but stops new strokes.
- **Rendering:** the student draws locally first (no wait for the round trip) and sends `stroke.*` with `author: "student"`. The studio draws student strokes into the program feed on a separate layer above the slide and below the teacher's ink, so they're in the recording. Eraser and undo act per layer.
- **Enforcement:** the studio is the authority. It drops student stroke messages when the switch is off, the main source isn't a slide/board/image, or the page doesn't match the current page, and rate-limits points per second. A dropped stroke disappears from the student view after the next `state`.
- **Devices:** desktop and tablet browsers (pointer events, pen pressure on iPad/Android styluses). Hidden on phones (viewport under 768 px), like Preply's desktop-only board.
- **Not saved:** like the teacher's, student strokes exist only in the video (decision "Save strokes as data: No"). Saved boards and downloads are still later (L4).

## Shared notes document

Decision 9 adds a live document both sides can type into.

**Choice: Tiptap editor synced through Convex with `@convex-dev/prosemirror-sync`.** The component syncs a ProseMirror document between clients through a Tiptap extension and stores it in the Convex database ([component page](https://convex.dev/components/prosemirror-sync), [guide](https://stack.convex.dev/add-a-collaborative-document-editor-to-your-app)).

Why this over Yjs on the WebRTC data channel:

- It's saved as you type, so nothing is lost if the call drops, and it's there after the lesson as **lesson notes** without an extra save step.
- It works before and after the call (teacher can prepare notes; student can review later).
- Same React component in the web room and the Electron studio; no extra peer protocol.
- Text edits are small, so the extra Convex function calls are fine at launch scale (see the cost check in [01](01-monorepo-and-stack.md)).

Details:

- One document per lesson: `notesDocId = "lesson:<lessonId>"`, created at booking.
- Access: only the teacher and student of the lesson (checked in the component's auth callbacks). Editable from room open until 24 h after the end (config), read-only afterwards.
- Editor features: headings, bold/italic, lists, a "vocabulary" table, links (no images in v1). Show the other person's cursor if the component's presence support is enough; otherwise a "Teacher is typing" indicator.
- Kept as long as the lesson exists (text is tiny), unlike the 7-day video (decision A4).

**Where it sits next to the slides:**

- **Student room (desktop browser):** program feed on the left (~65%), right panel with tabs **Notes** | **Notebook** | **Chat**. A button swaps the layout to "Notes large" (notes ~60%, video smaller), useful for writing exercises.
- **Student room (phone):** video on top, Notes / Notebook / Chat tabs below.
- **Teacher studio:** program feed preview in the centre, student camera top-right, right panel tabs **Notes** | **Notebook** | **Chat** | **Slides**.
- The notes document is **not** drawn into the program feed or the recording; it's saved as text instead. A teacher who wants it on video can screen-share it.

## Notebook (across lessons)

Decision L2. Teachers on other platforms keep a shared Google Doc or Notion page per student for a running vocabulary list, corrections and homework. videdoo builds that in, so nothing needs to leave the platform.

- One **notebook per teacher–student pair**, a second prosemirror-sync document: `notebookDocId = "pair:<teacherId>:<studentId>"`, created at the pair's first booking.
- Both can edit it any time, in lessons and outside them. It's never read-only and is kept as long as both accounts exist.
- Starts from a template with three sections: **Vocabulary** (table: word, meaning, example), **Corrections**, **Homework** (checklist).
- In the room and the studio, the right panel gets a fourth tab: **Notes** (this lesson) | **Notebook** | **Chat** (| **Slides** for the teacher).
- **Add to notebook:** a button on any chat message and on a text selection in lesson notes appends it to the Vocabulary or Corrections section.
- Outside lessons: on the web, `/app/notebooks/:teacherId` for students and `/teach/students/:studentId` for teachers.

**As built (M8).** `packages/shared/src/notes.ts` holds the extensions and the notebook template; `convex/notes.ts` has the access rules and "add to notebook". Documents are created on first open (not at booking) and the notebook has no table of its own. See [progress/M8](../progress/M8.md) for the rest.

## Lesson chat

Decision L3. Chat messages go over the data channel for speed and are saved to Convex (`lessonChat`) by the sender. After the lesson they're shown on the lesson page with clickable links, next to the lesson notes. The contact filter from messaging applies to lesson chat too, so off-platform contact details are stripped the same way.

## Lesson timer and end of lesson

Decision G1.

- Both sides show **time left** in the top bar, computed from `startsAt`/`endsAt` and a server-time offset (from Convex at room load), so no data-channel message is needed and the two never drift apart.
- Gentle notices at **5 min** and **1 min** left (a banner and a soft sound the user can mute). The teacher's studio also shows the next lesson's start if it's within the buffer.
- At `endsAt` the timer turns to "Over time +m:ss". The call can continue for the **end grace** (default 5 min, a setting, capped at the teacher's buffer before their next lesson). At end + grace the room closes on both sides, the studio stops the recording, and the lesson moves to `awaiting_confirmation`; `lessons.endedAt` records when.
- The teacher can press **End lesson** at any time after `endsAt − 5 min`; earlier needs a confirm dialog ("The lesson isn't over yet").
- Over-time minutes never count toward attendance or verification ([03](03-lesson-lifecycle.md#attendance-and-verification)).

## Connection quality and audio only

Decision G2. Lessons can't move to Zoom or Skype (decision L1), so the call has to get through a weak connection on its own.

- **Quality indicator:** both sides read `RTCPeerConnection.getStats()` every 2 s (round-trip time, packet loss, available outgoing bitrate, frames received) and show **good / weak / bad** with a short tip ("Close other apps or tabs using the internet").
- **Automatic downgrade:** on sustained loss or low bandwidth (5 s window), the studio lowers the program feed with `RTCRtpSender.setParameters` (maxBitrate first, then `scaleResolutionDownBy`, floor 360p at 15 fps) and restores it when the line recovers. The student side asks the browser for a lower camera resolution the same way.
- **Audio only:** a button on both sides. The student's choice goes as a `quality` message; the studio then replaces its outgoing video with an empty track (`replaceTrack(null)`) for that student and keeps sending audio. The teacher's own choice stops both video directions. **Slides, board pages and strokes keep working**, because the student page renders them itself with pdf.js; only camera and screen-share video stop. The studio suggests audio only when the indicator stays "bad" for 20 s.
- **Rejoin:** a button that tears down and recreates the peer connection (new offer, new TURN credentials if needed) when ICE restart hasn't helped within 15 s. The recording keeps running throughout (it records the program feed, not the network).
- Audio-only on/off and rejoins are written to `attendanceEvents` as evidence for issues.

## Screen-share-only mode

- Device check never blocks; "Continue without camera/microphone".
- Program feed works with zero cameras (screen share or slides only, placeholder card otherwise).
- Fixed transceivers + silent audio keep the call and the recording valid; devices can be hot-plugged (`devicechange`).
- Student with no devices: receive-only. A **Join lesson** button unlocks audio playback (browser autoplay rules); `playsinline` on video.
- A dev-only "test lesson" connects the studio to a browser tab without a booking.

## Student room

`/lesson/:id` in the web app:

- Before start: countdown, device check (optional, with mic level meter), "Join lesson" (active from 10 min before).
- In the call: program feed, own camera preview, mute/camera toggles, Notes/Chat panel, pen button when the teacher allows drawing ([Student pen](#student-pen)), "Recording" indicator, lesson timer ([Lesson timer](#lesson-timer-and-end-of-lesson)), connection quality with **Audio only** and **Rejoin** ([Connection quality](#connection-quality-and-audio-only)), "Teacher didn't come" button after 15 min.
- **No download or record control during the call.** A small watermark with the student's name over the video (HTML overlay).
- After: confirm + rate, notes (read-only after 24 h), recording status → player.

### Room layout (design overhaul D9)
Visual restyle only; signaling, media, timers, recording, the student pen and the data channel are unchanged. The room (and the browser studio) is wrapped in a `dark` scope, so it keeps its dark look in both themes. Top strip (`room-chrome.tsx`): logo, title and date, REC pill with a pulsing dot, timer pill (`lesson-timer`, `data-tone` neutral, warning from 5 minutes, destructive from 1 minute and over time), connection pill with a word (`quality-badge`), Audio only (`audio-only`) and Rejoin (`rejoin`), the sound toggle. Banners slide in under the strip (5 minute notice with Dismiss, weak connection with Switch to audio only, reconnecting, connection lost, audio only). Floating dock at the bottom centre: Mute, Camera, then Leave (student) or End lesson (teacher, `end-lesson`), each with a tooltip; labels show from 1100 px. Side panel 360 px (sticky on wide screens) with tabs Notes · Notebook · Chat (the studio adds Slides); Chat shows an unread count for the other person's messages that arrived while another tab was open. On phones the panel stacks below the stage (no sheet yet).

## Tablet companion (later)

Not in v1. The design in [research/01](../research/01-teacher-writing-surface.md) (QR pairing, tablet as a second peer, strokes over a data channel) fits this protocol: tablet strokes use the same `stroke.*` messages with `author: "teacher"`.

## As built (M7)

- **Program feed.** `packages/media` `Compositor`: the page owns the `<canvas>` (it is the studio's preview and the source of `captureStream(30)`), a Worker owns its `OffscreenCanvas` and draws from `setInterval`. Sources reach the Worker as transferred `ReadableStream`s of `VideoFrame` (`MediaStreamTrackProcessor`, Chromium). `planLayout` (pure) decides the main source and the face overlay; a missing source becomes the placeholder card. Ink is drawn on the slide's rectangle, under the face overlay, student layer first.
- **Slides.** Both sides render a deck page with the same code (`DeckHandle`, pdf.js for PDFs) at 1600 px wide, and the room draws the ink itself on that bitmap, so it stays sharp when the video drops. The studio sends `slide.open` (deck id, page, page count), `slide.page` and the strokes; a board is the deck id `board:<kind>`, and "New page" sends `slide.open` again with a larger count.
- **Student pen.** The student draws locally first, then sends `stroke.*` with `author: "student"` and the page. The studio runs `acceptStudentMessage` (switch on, a slide is the main source, the page matches, 400 points a second) and only then draws it into the feed. The room hides the pen on screens under 768 px, during screen share and whenever the main source is not a slide.
- **When the data channel opens** (a join, a rejoin or a reload of either side) the studio sends `state` and, if a deck is open, `slide.open` plus the ink of every page (`snapshotMessages`).
- **Audio.** `ProgramAudio` mixes the microphone and a shared screen's system audio into the track that is sent; its second track (program audio plus the student's voice) is for the recorder in M10. Muting the microphone disables the raw track, so the mix goes silent.
- **Chat.** `lessonChat.send` saves and filters, the sender then sends the saved text as `chat` over the channel, and both sides merge the saved list and the live messages by `clientId`.
- **Where the code is:** `packages/media` (compositor, layouts, deck, audio-mix, stroke-input, stroke-render), `packages/shared` (strokes, slides, ink), `apps/web/src/call/studio`, `slides` and `chat`, `convex/slides.ts` and `lessonChat.ts`.
