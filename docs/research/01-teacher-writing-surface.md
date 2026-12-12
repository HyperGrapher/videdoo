# 01. Teacher writing surface: second camera or tablet

> Research note from December 2026. Decisions are in [../decisions.md](../decisions.md) and the build plan in [../plan/](../plan/); where they differ from this note, the plan wins.

The teacher wants to explain by writing or drawing, either on paper under a second webcam, or on an iPad / Android tablet. Both fit the "program feed" model: each is just another **source** the teacher app can place on the composed canvas.

## Option A: second webcam pointed at a notebook (document camera)

**How it works**

- The desktop app opens two cameras at once with two `getUserMedia` calls, each with its own `deviceId`. Chromium (Electron, WebView2, Chrome) supports this. On Windows a USB document camera is just another camera device.
- The compositor gets a new layout preset, for example:
  - **Notebook full + face PiP**: notebook camera fills the frame, face camera small in a corner.
  - **Side by side**: face and notebook split.
  - **Notebook only**.
- The teacher switches layouts with buttons or hotkeys. The student sees whatever the program feed shows; nothing changes on the student side.

**Practical notes**

- **USB bandwidth is the usual failure.** Two cameras on the same USB hub often fail above low resolutions. Plug them into separate ports and cap each at 720p / 15–30 fps. Source: https://groups.google.com/g/discuss-webrtc/c/rRaZP19tqZA
- Let the teacher **crop and rotate** the notebook camera in the app (a phone stand or arm is rarely perfectly aligned). Also offer a "contrast boost" filter so pencil on paper reads clearly after video compression.
- Mirror only the self-view, never the outgoing notebook feed, or writing appears backwards.
- Safari/WebKit has an open bug for two cameras at once (https://bugs.webkit.org/show_bug.cgi?id=238492). That's one more reason the teacher app should run on Chromium (see doc 02).

**Pros:** cheap, natural for teachers who like paper, no extra app. **Cons:** writing is video, so it is blurrier on weak connections and in the recording; the student can't interact with it.

## Option B: iPad or Android tablet as a drawing surface (recommended for tablets)

**How it works**

1. The desktop app shows a **QR code** containing a short-lived pairing token for the current lesson.
2. The teacher scans it on the tablet. The tablet opens a page of your web app (no app install), for example `/pair/<token>`.
3. The tablet joins the lesson as a **second WebRTC peer of the teacher's desktop app only** (not of the student). Signaling goes through Convex like the main call.
4. The tablet page is a drawing canvas. It sends **vector strokes, not video**, over a WebRTC data channel: points with x, y, pressure, tilt and timestamp, plus "pen / eraser / colour / clear / page" events.
5. The desktop app draws those strokes onto the program feed canvas at full resolution. So the student sees crisp writing, and the recording is sharp.
6. The tablet can show the current slide (pdf.js) as a background, so the teacher writes **on the slide**. Same page number and stroke format as the desktop annotation layer, so strokes from the mouse, the tablet and later the student all use one protocol.

**What the tablet page needs**

- Pointer Events: `pointerType` (`pen` / `touch` / `mouse`), `pressure`, `tiltX/tiltY`.
- `getCoalescedEvents()` to read every Apple Pencil sample (it reports at 240 Hz; the browser delivers fewer events per frame). Source: https://dev.to/sendotltd/reading-apple-pencil-pressure-in-the-browser-pointerevent-getcoalescedevents-and-the-2e23
- `setPointerCapture` on pen down, `touch-action: none` on the canvas.
- **Palm rejection:** accept ink only from `pointerType === 'pen'` when a pen has been seen; use touch only for pan/zoom. While the Pencil is down, iPadOS stops sending finger events to the page anyway. Source: https://tldraw.dev/blog/a-touchy-subject
- Smoothing with perfect-freehand (already in the stack).
- Known issue: iPadOS **Scribble** can swallow strokes; the only reported fix is turning Scribble off in Settings. Put that in the teacher help text. Source: https://dev.to/skyjinxx/ipados-scribble-interfering-with-apple-pencil-canvas-drawing-in-web-browsers-3ba7
- Keep the screen awake with the Screen Wake Lock API while paired.

**Why strokes and not the tablet's screen as video**

- Mobile browsers generally can't share their screen from a web page (`getDisplayMedia` is not available on iOS/Android browsers; not separately verified), so screen video would need a native tablet app.
- Strokes are tiny (a few KB/s), stay sharp at any resolution, survive bad Wi-Fi, can be undone, and can be saved as data with the lesson.
- Fallback: the tablet page can also send its **camera** as video, which turns any phone or tablet into Option A's document camera with no extra hardware.

**Existing products using the same pattern** (useful as UX references):

- Google Meet Companion mode: a second device joins the same meeting from a link, with mic and audio off to avoid echo. https://support.google.com/meet/answer/11295507?hl=en
- VDO.Ninja: phone camera into OBS through a browser link. https://docs.vdo.ninja/getting-started/mobile-phone-camera-into-webcam
- Camo and Iriun: native phone-as-webcam apps (not checked in this research).

**Rules to set**

- The tablet never sends audio (avoids echo) and is never visible to the student as a separate participant.
- A pairing token works once, for one lesson, and expires in a few minutes.
- If the tablet disconnects, the desktop keeps the strokes already drawn and shows "Tablet disconnected".

## Option C: drawing on the desktop itself

Teachers with a pen display or a Wacom tablet plugged into the PC need nothing extra: Pointer Events in the desktop app already give pen pressure. This is the same annotation layer as mouse drawing.

## Recommendation

Support all three, in this order of build effort:

1. **Desktop annotation layer** (mouse/pen on PC) with a stroke protocol over the data channel.
2. **Second camera as a source** with crop/rotate and layout presets. Almost free once the compositor supports multiple sources.
3. **Tablet companion page** reusing the same stroke protocol. Bigger job (pairing, second peer), but the best quality for teachers who write a lot.

## Open questions

- Should the **student** be able to draw on slides too (same protocol, different colour)? That affects permissions on the data channel.
A: No.
- Should strokes be **saved as data** with each lesson (so a student can review annotated slides as a PDF later), or only exist in the video?
A: No (not sure how well it works)
