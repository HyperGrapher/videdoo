# Decisions

Burak's answers to the open questions (December 12, 2026), in his words where possible. The plan in [`plan/`](plan/) follows these. His follow-up answers to the plan's six assumptions, his library picks, the student pen (decision S1) and the six features added after the feature comparison (G1–G6) are at the end of this page. Nothing is open right now; [plan/11-open-questions.md](plan/11-open-questions.md) lists what is left for later.

## Product

| # | Question | Decision |
|---|---|---|
| 1 | Business model | Marketplace with admin approval of teachers |
| 2 | Languages taught | Any language |
| 3 | Student age | 18+ only |
| 4 | One account as both student and teacher | Yes |
| 5 | Teacher types | Professional vs Community split, like italki |
| — | App UI languages | Multi-language: Turkish and English at launch, more can be added later |

## Teacher app

| # | Question | Decision |
|---|---|---|
| 6 | Platforms | Windows only to start |
| 7 | Desktop shell | Electron |
| 8 | Slides | PDF upload rendered in the app, plus screen share for everything else (PowerPoint, Google Slides, browser) |
| 9 | Annotation | Teacher draws; the student draws too when the teacher allows it (decision S1). The lesson room also has a **live, two-way editable text document** where teacher and student can both write (see [plan/05](plan/05-call-and-studio.md#shared-notes-document)) |
| 10 | Tablet companion | Second camera in v1; tablet page later |
| — | Student draws on slides | Yes, behind the teacher's "Let student draw" switch (decision S1). Was "No" until December 12, 2026 |
| — | Save strokes as data | No; strokes exist only in the video |

## Lessons

| # | Question | Decision |
|---|---|---|
| 11 | Booking model | Request-and-accept by default, with an instant-booking toggle per teacher |
| 12 | Lesson durations | 25 and 50 minutes |
| 13 | Student cancellation window | 24 hours |
| 14 | No-show wait | 15 minutes |
| 15 | Auto-confirm | 24 h after the end for verified lessons (both joined), 72 h otherwise |

## Recording

| # | Question | Decision |
|---|---|---|
| 16 | Upload deadline | 24 h after the lesson |
| 17 | Missed deadline | 5% cut from the teacher + reliability metric |
| 18 | Retention | Kept for 1 week; the student can watch, download and delete |
| 19 | Consent | Every lesson recorded by default, with a notice |
| 20 | Teacher download | Yes |

## Money (simulated in v1)

| # | Question | Decision |
|---|---|---|
| 21 | Currency display | Show EUR, USD and TRY. 1 EUR = 1 credit, 1 USD = 1 credit, 50 TL = 1 credit |
| 22 | Trial commission | 0% |
| 23 | Packages in v1 | Yes, with italki's tiers (5/10/15/20) and 6-month expiry |
| 24 | Commission rates | Copy italki (21/19/17/15%), easy to edit; admin can add **campaign periods** with lower rates for new registrations: new teachers, new students, or both. Campaigns are optional and created in the admin panel |
| 25 | Payouts | 30-credit minimum, admin marks simulated payouts as paid |
| 26 | Real payments | To be decided later |

## Scale

| # | Question | Decision |
|---|---|---|
| 27 | Launch size | About 50 teachers and 200 lessons per week |

## Lesson tools (December 12, 2026)

Burak compared the plan with how italki lessons work. He doesn't want teachers using outside platforms.

| # | Question | Decision |
|---|---|---|
| L1 | Outside video platforms (Zoom, Meet, Teams) | No. Every lesson happens in videdoo: no "external platform" option on profiles or bookings, and the terms and the messaging contact filter keep lessons on the platform. Recording, attendance and disputes all depend on it |
| L2 | Running notes across lessons | Yes, in v1: a **notebook** per teacher–student pair (vocabulary list, corrections, homework), editable by both, open in every lesson and outside lessons. Replaces the shared Google Doc or Notion page teachers use today |
| L3 | In-lesson chat | Saved, shown on the lesson page afterwards with clickable links, and any message can be added to the notebook with one click |
| L4 | Whiteboard | v1: teacher drawing (decision 9) on slides, screen share, **blank or lined board pages**, and **uploaded images or worksheets**, plus the **student pen** on slides, board pages and images when the teacher allows it (decision S1). The board is in the recording, so the student can review it. Saved boards, board downloads and student drawing on screen share are later |
| L5 | Flashcards and drills | Later. Teachers can screen-share Quizlet, Canva or Miro in v1, with system audio |
| L6 | Conversation vs structured lessons | Covered by the studio's layout presets ("Face only" + notebook for conversation; slides or screen + face for structured). No separate lesson types |

## Follow-up answers (December 12, 2026)

| # | Question | Decision |
|---|---|---|
| A1 | 5% cut for a late recording | Recording must be uploaded within 24 h, or the teacher loses 5% (of the gross price, held back at release) |
| A2 | Who "new registers" campaigns target | New teachers **and** new students. Optional, created in the admin panel |
| A3 | Student deletes a recording | As planned: hidden for both at once, file kept until the dispute window closes |
| A4 | Shared notes after the lesson | As planned: kept permanently, editable until 24 h after the lesson |
| A5 | Price limits for 25/50-minute lessons | As planned: italki's limits per lesson, whatever the length |
| A6 | Professional teacher check | As planned: admin checks uploaded credentials by hand |

## Libraries

Burak's picks, and how the plan uses them ([plan/01](plan/01-monorepo-and-stack.md#libraries-and-where-they-go)).

| Library | Decision |
|---|---|
| shadcn/ui with Base UI | Yes, Base UI as the primitive layer (shadcn's default since July 2026) |
| zustand | Yes, for client state only (studio, devices, call, desktop renderer). Server data stays in Convex queries |
| Effect (`effect`) | Yes, but only where it pays off: the desktop main-process uploader and recorder file handling, and Convex actions that call outside APIs. Not in React components or Convex queries/mutations |
| Zod | Yes, for forms and shared schemas |
| React Hook Form | Yes, with the Zod resolver, through shadcn's form components |
| PeerJS | No. Signaling already runs through Convex, and the call needs low-level WebRTC control that PeerJS hides |
| tRPC | No. Convex already gives typed, realtime functions end to end; tRPC would be a second API layer |

## Student pen (December 12, 2026)

After the research in [research/10](research/10-student-web-ui.md) (italki, Preply, Verbling and Lessonspace all let students draw), Burak said yes to adding it to v1.

| # | Question | Decision |
|---|---|---|
| S1 | Can the student draw on the board? | Yes, in v1, behind a teacher-controlled **"Let student draw"** switch (off by default). Covers slides, board pages and uploaded images, not screen share. The student's strokes are drawn into the program feed, so they're in the recording like the teacher's, and like the teacher's they aren't saved as data. Details in [plan/05](plan/05-call-and-studio.md#student-pen) |

## Features added after the comparison (December 12, 2026)

[research/11](research/11-feature-landscape.md) compared videdoo's plan with italki, Preply, Cambly, Verbling, AmazingTalker, Lingoda, Outschool and Lessonspace and found six small gaps for v1. Burak said "Add all six".

| # | Feature | Decision |
|---|---|---|
| G1 | Lesson timer and end of lesson | Yes, v1. Both sides see time left, with notices at 5 and 1 minute. The call may run up to 5 minutes past the end (setting, never past the teacher's buffer), then the room closes and the recording stops. Details in [plan/05](plan/05-call-and-studio.md#lesson-timer-and-end-of-lesson) |
| G2 | Bad-connection fallback | Yes, v1: connection quality shown on both sides, automatic video downgrade, an **Audio only** switch and a **Rejoin** button, because lessons can't move to Zoom (L1). [plan/05](plan/05-call-and-studio.md#connection-quality-and-audio-only) |
| G3 | Calendar feed | Yes, v1: a private iCal feed URL per user that follows bookings, reschedules and cancellations. Two-way Google Calendar stays later. [plan/08](plan/08-web-app.md#calendar-feed) |
| G4 | Learning profile and booking note | Yes, v1: the student's language, self-rated level and goals, shown to teachers, plus a note with each booking request. [plan/08](plan/08-web-app.md#student) |
| G5 | Chat linked to the recording | Yes, v1: each saved chat message jumps to its moment in the recording. [plan/07](plan/07-recording-upload-playback.md#playback-and-download-web) |
| G6 | Accessibility baseline | Yes, v1: a short WCAG 2.2 AA checklist checked from M0 and audited in M15. [plan/08](plan/08-web-app.md#accessibility) |
| — | Also folded in | Mic audio defaults (echo cancellation, noise suppression, auto gain) with a level meter in the device check, and a **My teachers** page with Book again |
| — | Later | Lesson transcripts, then AI summaries and practice from them; the other "later" items in [research/11](research/11-feature-landscape.md#nice-to-have-later) are listed in [plan/11](plan/11-open-questions.md) |

## Look and layout (December 12, 2026)

Burak's choices for the first build prompt.

| # | Question | Decision |
|---|---|---|
| U1 | Themes | Web app: light and dark, with a toggle (Light, Dark, System; System is the default) saved per user. Desktop teacher app: dark only, no light theme and no toggle |
| U2 | Web app layout | A social-app style shell like Facebook's, with our own look and no Facebook branding: a fixed top bar (logo, search, messages, notifications, account menu), a left nav, a central content column that reads like a feed of cards, and a right rail for side panels. The left nav and the top-bar search are replaced by U3. Details in [plan/08](plan/08-web-app.md#look-and-layout) |
| U3 | Navigation and colours (design overhaul, December 13, 2026) | Replaces the left nav part of U2. No sidebar: the top bar holds the logo (with a "Teach" or "Admin" chip in those modes), Facebook-style **icon tabs in the centre** (icon and label from 1280 px, icon only with a tooltip from 768 px, a sliding indicator under the active tab) with a **More** menu for the rest, and at the right the balance pill, Messages, Notifications and the account menu. **No search in the top bar** (`/teachers` has its own). Settings and Wallet live in the account menu. Phones keep a bottom tab bar whose last item, **Menu**, opens a full-height sheet with every other destination. Colours: **blue-700 brand** on **shadcn's gray base**, a gray canvas with white cards (gray-950 canvas and gray-900 cards in dark). Details in [design/overhaul-spec.md](design/overhaul-spec.md) |

## Teaching from the browser (December 14, 2026)

| # | Question | Decision |
|---|---|---|
| W1 | Can teachers teach from the web instead of the Windows app? | Yes, as a second way, not a replacement. The lesson list and the dashboard's Today card show **Start in desktop app** and **Start in browser** side by side inside the start window. The browser studio is `/studio/:lessonId`: the same room code as the desktop studio (`packages/call`), with a different recording backend |
| W2 | Is a browser lesson recorded? | Yes, decision 19 still holds. A browser that cannot record (no WebCodecs encoders, IndexedDB, OPFS) shows a notice and cannot start the lesson. The recorder writes each piece of the fragmented MP4 into IndexedDB, so a crash loses about two seconds. When the teacher leaves, the pieces are joined into a fast-start MP4 in the browser's file storage (OPFS) and uploaded in parts from the page with the same server functions as the desktop app (`startUpload`, `signParts`, `progress`, `completeUpload`) |
| W3 | What if the tab is closed before the upload ends? | The recording stays in the browser. The next time the teacher opens the teaching area in that browser, a recording whose tab died is joined and the upload resumes from the parts R2 already has. The tab asks before closing while a recording is waiting. The deadline and penalty rules (plan/07) are the same as for the desktop app |

