# 11. Feature landscape: what other platforms have, and what videdoo needs

> Research note from December 12, 2026. Decisions are in [../decisions.md](../decisions.md) and the build plan in [../plan/](../plan/); where they differ from this note, the plan wins.
>
> **Update, December 12, 2026:** Burak said "Add all six". The six v1 gaps are now decisions G1–G6 in [decisions.md](../decisions.md#features-added-after-the-comparison-december-12-2026) and are written into plan/02, 03, 05, 07, 08, 09, 10 and 11, together with the mic defaults and the My teachers page. The later items are listed in [plan/11](../plan/11-open-questions.md). The "Suggested plan changes" section below is kept as the record of what was proposed.

The question: which features are must-have and which are nice-to-have, both during live lessons and in the rest of the app, judged against italki, Preply, Cambly, Verbling, AmazingTalker, Lingoda, Outschool and Lessonspace?

This builds on [08](08-platform-features.md) (feature checklist), [09](09-platform-research.md) (policies, numbers and sources) and [10](10-student-web-ui.md) (the student side of the classroom: whiteboards, shared docs, after-lesson review). Those docs aren't repeated; new sources are listed at the end. Official help centres and product pages were read on December 11–12, 2026. Help pages change often. Anything I couldn't confirm is marked **[unverified]**.

## Short answer

The plan already covers the core of every comparable platform, and on recordings it's ahead of most of them: only Cambly and Outschool give students a full video recording. What's missing is mostly small, and five gaps are worth closing before launch:

1. **A lesson timer and a defined end of lesson.** italki, Preply and Cambly all show a timer in the classroom. The plan has a countdown before the start, but nothing during the lesson and no rule for what happens when the slot ends.
2. **A fallback when the call is bad.** Preply's own help page tells users to switch to Skype or Zoom when its classroom fails. Decision L1 rules that out, so videdoo needs its own way through a bad connection: lower video quality automatically, an "Audio only" switch, and a clear Rejoin button. Slides and strokes keep working in audio-only mode because the student page renders them itself.
3. **A calendar feed.** italki, Preply and Verbling all put lessons into Google Calendar (italki and Verbling also Apple Calendar and Outlook by feed). The plan only attaches an ICS file to emails, so a rescheduled or cancelled lesson stays wrong in the user's calendar. A private feed URL per user is cheap.
4. **A learning profile and a booking note.** Teachers need to know the student's level and goals before a trial. italki tells students to message teachers about their goals, Preply and Lingoda use level tests. The plan stores nothing about what the student is learning.
5. **Accessibility basics.** None of the platforms documents much here, but the plan says nothing at all. A short WCAG 2.2 AA checklist in M15 (keyboard use, contrast, labels, focus, reduced motion) costs little because Base UI's primitives are accessible.

Two smaller additions are also worth doing in v1: link saved chat messages to their moment in the recording (already suggested in [10](10-student-web-ui.md#other-suggestions-from-the-post-lesson-comparison)), and a **My teachers** page with Book again.

The biggest feature to add **after** launch is a **transcript of each lesson**, searchable and linked to the video, which then makes AI summaries and practice possible. italki (Smart Lessons), Preply (Lesson Insights), Cambly (lesson review) and Lessonspace (AI summaries) all have a version of it. videdoo already has the audio in every recording.

## Feature matrix

✓ = offered, — = not offered or not found in official sources, **?** = unverified or sources disagree. "Zoom" means the platform runs lessons in Zoom and gets the feature from Zoom. The last column is videdoo's plan as it stands.

### During the lesson

| Feature | italki | Preply | Cambly | Verbling | AmazingTalker | Lingoda | Outschool | Lessonspace | videdoo plan |
|---|---|---|---|---|---|---|---|---|---|
| Built-in classroom | ✓ (Zoom also allowed) | ✓ | ✓ | ✓ | Zoom (UK site) **?** | Zoom | Zoom | ✓ (embeddable) | ✓ desktop studio + web room |
| Device check before joining | ✓ | ✓ lobby | ✓ lobby | **?** | Zoom | Zoom | Zoom | ✓ automated troubleshooting | ✓ |
| Timer during the lesson | ✓ | ✓ (whiteboard app) | ✓ countdown | **?** | — | — | — | **?** | — (pre-start countdown only) |
| Teacher screen share | ✓ with audio | ✓ | ✓ | ✓ | Zoom | Zoom | Zoom | ✓ | ✓ with system audio |
| Student screen share | ✓ | ✓ desktop | **?** | **?** | Zoom | Zoom | Zoom | ✓ | — (fixed transceivers) |
| Student draws on board | ✓ | ✓ tutor switch | — | ✓ | **?** | Zoom | Zoom | ✓ tutor switch | ✓ teacher switch (S1) |
| Shared text doc | private notes only | ✓ Canvas | ✓ not saved | ✓ Textpad | **?** | — | — | ✓ | ✓ notes + notebook |
| Chat, saved | ✓ | ✓ | ✓ | ✓ with corrections | Zoom | Zoom | Zoom | ✓ | ✓ (L3) |
| Files in the lesson | ✓ | ✓ (into Materials) | links | ✓ | Zoom | materials download | Zoom | ✓ | teacher slide library only |
| Background blur | ✓ Chrome/Firefox | **?** | **?** | **?** | Zoom | Zoom | Zoom | **?** | — |
| Noise suppression | **?** | **?** | **?** | **?** | Zoom | Zoom | Zoom | ✓ ML-based | browser defaults (not stated) |
| Reactions | ✓ | **?** | **?** | **?** | Zoom | Zoom | Zoom | **?** | — |
| Recording | video, saved locally by the user, both agree; audio for AI, both opt in | audio only, both opt in | ✓ video, student downloads | **?** | **?** | **?** | ✓ every class, 90 days | ✓ replay | ✓ video, 7 days, student downloads |
| Transcript | feeds AI notes | via Lesson Insights | ✓ searchable, linked to video | — | — | — | Zoom | — | — |
| Live captions | — | — | — | — | Zoom | Zoom | ✓ English, teacher turns on | — | — |
| AI summary or practice | ✓ Smart Lessons | ✓ Lesson Insights | feedback + corrections | — | — | quiz after class | — | ✓ AI summaries | — |
| Vocabulary capture | italki Plus lists | ✓ chat → flashcards | ✓ chat words in review | ✓ decks | **?** | in materials | — | — | ✓ Add to notebook |
| Flashcards or drills | ✓ Smart practice | ✓ EN/FR/ES | practice between lessons | ✓ decks | — | quiz | — | — | later (L5) |
| Fallback for a bad call | **?** | "use Skype or Zoom" | poor connection drops tutor from Priority Hours | **?** | Zoom | Zoom | Zoom | auto troubleshooting | ICE restart + TURN; no audio-only mode |
| Classroom on a phone | ✓ app | ✓ app, no whiteboard | ✓ app; tutors can't teach from phones | **?** | ✓ (Zoom) | Zoom | Zoom | iPad stylus | ✓ phone layout; teacher Windows only |

### The rest of the app

| Feature | italki | Preply | Cambly | Verbling | AmazingTalker | Lingoda | Outschool | Lessonspace | videdoo plan |
|---|---|---|---|---|---|---|---|---|---|
| Teacher vetting | ✓ Pro/Community | ✓ 5 business days | ✓ connection test | **?** | trial lesson for some | school-hired **?** | **?** | n/a | ✓ admin + tech check |
| Search filters | lesson type, price, time slots in own zone, native speaker | **?** | **?** | **?** | matchmaking, AI ranking | by level | **?** | n/a | ✓ (incl. "starts soon") |
| Favourite teachers | **?** | **?** | ✓ | **?** | **?** | **?** | **?** | n/a | — |
| Booking model | request → accept | trial accept, then plan | reservations + instant | instant | buy, then pick a slot | class requests | enrol | n/a | ✓ request + instant toggle |
| On-demand "talk now" | **?** | **?** | ✓ 24/7 | **?** | **?** | — | — | n/a | — (instant booking ≥ 15 min notice) |
| Calendar sync | iCal feed (Google, Apple), app sync; up to 12 h delay | Google + Outlook, updates on book/reschedule/cancel | **?** | Google two-way, busy time blocks bookings; others one-way | **?** | **?** | **?** | n/a | ICS attachment only; Google sync later |
| Recurring weekly lessons | **?** | ✓ 28-day cycle | plan-based | **?** | — | subscription | **?** | n/a | later |
| Trial lessons | ✓ up to 3, 0% commission | ✓ 100% commission | — | ✓ if teacher offers | **?** | free trial classes **?** | — | n/a | ✓ up to 3, 0% |
| Trial guarantee | refund up to 2 times | free replacement up to 2 | — | — | "switch tutor free" | — | — | n/a | — |
| Packages or plans | 5/10/15/20 packs | subscriptions | plans, pause 1–4 weeks | — | pay as you go | subscription, Sprint | per class | n/a | ✓ packs (5/10/15/20) |
| Move balance to another teacher | refunds as credits | ✓ credits at new rate | n/a (platform minutes) | **?** | **?** | n/a | **?** | n/a | wallet yes; packages no |
| Student cancellation window | 24 h | 12 h | 12 h | 12 h | 12 h | 7 days | **?** | n/a | 24 h |
| Reviews | per lesson | after 3rd lesson; tutor can reply | per lesson | **?** | **?** | **?** | **?** | n/a | ✓ after 3; no reply in v1 |
| Messaging with contact filter | ✓ (terms) | ✓ filter | **?** | ✓ (rules) | **?** | — | **?** | n/a | ✓ filter |
| Homework | **?** | ✓ in Notes | **?** | ✓ Workspace | **?** | exercises | **?** | n/a | ✓ notebook checklist |
| Progress tracking | Smart Lessons history | level tests (CEFR-based, ~30 lessons per level) | speaking stats | **?** | — | placement test + CEFR certificates | — | lesson analytics | — |
| Notifications | email, web browser | email, push, SMS links | **?** | **?** | **?** | **?** | **?** | webhooks | email, in-app, desktop tray |
| Teacher reliability rules | attendance rate | Tutoring Standards | Priority Hours restrictions | removal | AI ranking | n/a | **?** | n/a | ✓ 90-day rules |
| Mobile apps | iOS, Android | iOS, Android | ✓ | **?** | iOS | iOS, Android | **?** | — | responsive web (apps later) |
| Kids and parents | parents hold accounts | — | kids product | 13+ supervised | K-12 | — | kids only, safety recordings | n/a | 18+ only |
| Group classes | ✓ (30% commission) | — | ✓ | — | — | ✓ | ✓ | up to 10 | out of scope |
| Accessibility features | not documented | not documented | not documented | not documented | not documented | not documented | Zoom captions | not documented | not mentioned |

Corrections to earlier docs from this round:

- **italki records video too.** [09](09-platform-research.md#recording-on-these-platforms) said italki records audio only. italki also offers video recording in its classroom: both sides must agree, it works in Chrome, Edge and Firefox, and the WEBM file goes to the recorder's own download folder; italki keeps no copy. The audio recording (both opt in) feeds Smart Lessons.
- **AmazingTalker uses Zoom,** at least on its UK site ("load your class via Zoom"). [10](10-student-web-ui.md#amazingtalker) had it as unverified. Other regional sites may differ **[unverified]**.

## Ranked list for videdoo

"Plan" says where the plan stands: **covered** (with the doc), **partly**, or **gap**.

### Must-have for v1

Ordered by how much a missing feature would hurt the first real lessons.

| # | Feature | Plan | Why |
|---|---|---|---|
| 1 | Video call, program feed, slides, screen share with system audio, teacher annotation | covered ([05](../plan/05-call-and-studio.md)) | The lesson itself |
| 2 | Device check, waiting room, Join button, reconnect | covered ([05](../plan/05-call-and-studio.md#student-room)) | Every platform has it; autoplay rules need the button |
| 3 | **Bad-connection fallback:** quality indicator on both sides, automatic video downgrade, "Audio only" switch, Rejoin | **partly** (reconnect and a student-side indicator) | videdoo can't send people to Zoom (L1), so it has to survive a weak connection itself. Slides and ink stay sharp in audio-only mode because the student renders them |
| 4 | **Lesson timer** for both sides, warnings at 5 and 1 minute, a defined end (call may run into the buffer up to a set grace, then ends) | **gap** | italki, Preply and Cambly show one. The end rule affects attendance, the recording length and back-to-back lessons |
| 5 | Recording, upload, 7-day playback and download | covered ([07](../plan/07-recording-upload-playback.md)) | Ahead of italki and Preply; matches Cambly |
| 6 | Saved chat, shared lesson notes, pair notebook with vocabulary, corrections and homework | covered ([05](../plan/05-call-and-studio.md#notebook-across-lessons), L2, L3) | Matches Preply Canvas and Verbling Workspace |
| 7 | Student pen behind a teacher switch, board pages, images | covered (S1, L4) | Standard on italki, Preply, Verbling, Lessonspace |
| 8 | **Chat linked to the recording:** each saved message jumps to its moment in the video | **gap** (suggested in [10](10-student-web-ui.md)) | Cambly links vocabulary to the video this way; it needs only a time offset per message |
| 9 | Audio defaults: echo cancellation, noise suppression and auto gain on the mic, a mic level meter in the device check | **partly** (not stated) | Cheap; matters most when the teacher shares system audio |
| 10 | Teacher application, admin approval, profiles with intro video, search with filters | covered ([08](../plan/08-web-app.md), M3) | Every marketplace has it |
| 11 | **Learning profile** (language, self-rated level, goals) at sign-up, shown to the teacher, plus a **note with each booking request** | **gap** | Teachers prepare trials from this; italki tells students to message their goals, Preply and Lingoda test levels |
| 12 | Availability, time zones, request-and-accept, instant toggle, reminders | covered ([03](../plan/03-lesson-lifecycle.md), M4) | Core |
| 13 | **Calendar feed:** a private iCal URL per user that updates on booking, reschedule and cancel | **gap** (ICS attachments only) | italki, Preply and Verbling all do it. An attachment can't follow a reschedule or cancellation |
| 14 | Trials, packages, cancellation and reschedule rules, credits, escrow | covered ([04](../plan/04-credits-and-ledger.md)) | Core |
| 15 | **My teachers** page with Book again, package balance and notebook link | **partly** (notebooks list, lessons list) | Most bookings after the trial are repeat bookings with the same teacher |
| 16 | Confirm, private rating, public reviews, issues, no-shows, reliability rules | covered ([03](../plan/03-lesson-lifecycle.md), M13) | Core trust features |
| 17 | Messaging with the contact filter, block and report | covered ([08](../plan/08-web-app.md#messaging), M5) | Keeps lessons on the platform (L1) |
| 18 | Email, in-app and desktop tray notifications | covered ([08](../plan/08-web-app.md#notifications)) | Core |
| 19 | Teacher earnings, holdbacks, payouts; admin panel | covered (M14) | Core |
| 20 | TR/EN interface, phone layout for the student room | covered ([08](../plan/08-web-app.md#i18n), [05](../plan/05-call-and-studio.md#shared-notes-document)) | Decided |
| 21 | **Accessibility baseline:** keyboard use, visible focus, contrast, labels, reduced motion | **gap** | Not in the plan; cheap with Base UI if checked from the start |
| 22 | Legal texts, recording notice, account deletion and export | covered (M15) | Required before real users |

### Nice-to-have, later

Ordered by value for the effort, highest first.

| # | Feature | Who has it | Why later |
|---|---|---|---|
| 1 | **Lesson transcript**, searchable and linked to the video; then AI summary and practice from it | Cambly, italki, Preply, Lessonspace | The biggest step up after launch. videdoo already has every lesson's audio. Running whisper.cpp on the teacher's PC before upload avoids API costs ([08](08-platform-features.md#classroom-desktop-studio--student-web-room)). Needs consent wording in the recording notice |
| 2 | Flashcards and drills from the notebook's vocabulary | Preply, Verbling, italki | Already decided as later (L5); the notebook's vocabulary table is the data source |
| 3 | Two-way Google Calendar for teachers (busy time blocks bookings), then Outlook | Verbling (two-way), Preply | Stops double bookings for teachers who also teach elsewhere. Google's calendar scopes need app verification, so it's more than a weekend |
| 4 | Files and images in lesson chat and messages | italki, Preply, Lessonspace | Students send photos of handwritten homework. Needs R2 uploads, size limits and moderation |
| 5 | Student screen share | italki, Preply, Lessonspace | Needs a third video transceiver and a slot in the program feed; the fixed-transceiver design can take it |
| 6 | Background blur (student in the browser, teacher in the compositor) | italki | Nice for people teaching or learning from home; adds CPU load on weak laptops |
| 7 | Recurring weekly lessons | Preply | Strong for retention, but needs rules for holidays, packages and cancellations |
| 8 | Teacher replies to reviews | Preply | Small; needs the same moderation as reviews |
| 9 | Favourite teachers | Cambly | Small; My teachers covers most of the need in v1 |
| 10 | Web push and installable web app (PWA) | italki (browser notifications), Preply (push) | Helps phone users get reminders without native apps |
| 11 | Progress page: hours, lessons, teacher-set level over time | Preply, Lingoda, Cambly | Useful once students have several months of lessons |
| 12 | Trial guarantee: a free replacement trial | italki, Preply, AmazingTalker | Matters once money is real; admin can do it by hand meanwhile |
| 13 | Move a package's remaining lessons to another teacher | Preply | Admin can refund unused package lessons to the wallet by hand in v1 |
| 14 | Saved boards and board downloads | italki, Preply, Lessonspace | Already decided as later (L4); the board is in the recording |
| 15 | Reactions; a "correction" format in chat (strike-through and fix) | italki (reactions), Verbling (corrections) | Small polish |
| 16 | Teacher courses or lesson types with their own prices | italki (up to 6 courses per language) | Specialties cover v1 |
| 17 | Gift cards and referrals | — | Already out of scope; needs real payments |

### Skip

| Feature | Who has it | Why skip |
|---|---|---|
| Lessons on Zoom, Meet or other outside tools | italki, AmazingTalker, Lingoda, Outschool | Decided against (L1) |
| Group classes | italki, Cambly, Lingoda, Outschool | Peer-to-peer 1-on-1 calls don't scale to groups without a media server |
| Kids accounts and parent controls | italki, Cambly, Outschool | Students are 18+ (decision 3) |
| Native mobile apps for v1 | most | The student room works in a phone browser; teachers teach from Windows. Cambly also doesn't let tutors teach from phones |
| On-demand "talk now" lessons | Cambly | Needs many teachers online around the clock; launch is about 50 teachers |
| Platform curriculum, placement tests, certificates | Lingoda, Cambly, Preply | videdoo is a marketplace for any language (decision 2); teachers bring their own material |
| Live captions in the call | Outschool (via Zoom, English only) | Mixed value for listening practice and hard to do well in every language; a transcript after the lesson gives most of the benefit |
| In-room translation or dictionary | not found on any platform | Browsers already translate; adds little |
| AI tutors or roleplay between lessons | italki Plus | A separate product; doesn't help run lessons |
| Company dashboards (B2B) | Preply Business, Cambly | Different customers and sales process |

## What the plan covers and what it doesn't

**Covered and ahead of the market:** full video recording with student download (only Cambly and Outschool do this), a pair notebook open between lessons (Preply and Verbling level), saved chat with Add to notebook, the student pen behind a teacher switch, request-and-accept with an instant toggle, simulated credits with a real ledger, 90-day reliability rules.

**Gaps for v1:** lesson timer and end rule, bad-connection fallback, calendar feed, learning profile and booking note, chat linked to the recording, accessibility baseline. Partly covered: audio defaults, My teachers.

**Biggest later item:** transcripts, then AI summaries and practice.

## Suggested plan changes

Nothing below has been applied. If Burak agrees, these are the edits:

- **[plan/05](../plan/05-call-and-studio.md):**
  - *Lesson timer:* both sides compute time left from `startsAt`/`endsAt` and server time (no new message). Show it in the room and the studio, with a gentle notice at 5 and 1 minute left. At the end, the call may continue until the end + grace (config, default 5 min, never past the teacher's buffer); then the room closes and the recording stops.
  - *Connection quality:* read `getStats()` every 2 s on both sides; show good, weak or bad. On sustained loss, the studio lowers the program feed's bitrate and resolution with `RTCRtpSender.setParameters`. Add an **Audio only** button on both sides: the student's choice is sent as a `quality` message and the studio stops sending video; slides and strokes keep rendering locally on the student page. A **Rejoin** button restarts the connection.
  - *Audio defaults:* `echoCancellation`, `noiseSuppression` and `autoGainControl` on for the mic; a level meter in the device check.
  - *Data channel:* add `quality` (`from: student`, `mode: "full" | "audio_only"`).
- **[plan/02](../plan/02-data-model.md):**
  - `users.learning?: { language, level (A1–C2 or "not sure"), goals }[]`.
  - `lessons.requestNote?` (student's note, contact filter applied).
  - `users.calendarFeedToken` (random, can be reset).
  - `recordings.startedAt`, so chat times can be turned into video offsets; or `lessonChat.offsetMs`.
- **[plan/08](../plan/08-web-app.md):** a learning profile step after sign-up and in `/app/settings`; the booking note in `/app/book/:teacherId` and shown on the teacher's request card; `/app/teachers` (My teachers: Book again, package balance, notebook); a calendar feed link with Copy and Reset in settings for both roles; an accessibility section with the checklist.
- **[plan/09](../plan/09-milestones.md):** M1 adds the learning profile; M4 the booking note and My teachers; M5 the calendar feed (Convex HTTP action serving `text/calendar` by token, with a test that a reschedule changes the event); M6 connection quality, audio-only and Rejoin, with a Playwright check that audio-only stops video frames and keeps slide sync; M7 the lesson timer and end rule; M12 clickable chat times on the player; M15 an accessibility pass (axe in Playwright, keyboard-only walk-through of booking and the room).
- **[plan/11](../plan/11-open-questions.md):** add the later items above: transcripts and AI summaries, two-way Google Calendar, chat attachments, student screen share, background blur, recurring lessons, review replies, favourites, web push, progress page, trial replacement, package transfer.
- **[decisions.md](../decisions.md):** two small decisions for Burak: the end-of-lesson grace (suggested 5 minutes) and whether lesson transcripts are a goal for the first update after launch.

## Sources (new in this doc)

italki
- Calendar feed: https://support.italki.com/hc/en-us/articles/206353208-How-do-I-subscribe-to-italki-Calendar-to-sync-my-lessons
- Video recording in the classroom: https://support.italki.com/hc/en-us/articles/4403365522841-How-do-I-record-my-lesson-in-the-italki-Classroom
- Smart Lessons: https://www.italki.com/en/smart-lessons
- Background blur and virtual backgrounds: https://support.italki.com/hc/en-us/articles/35848979602201-Try-change-background-in-italki-Classroom
- Classroom overview (updated September 21, 2026): https://www.italki.com/en/blog/italki-classroom
- Finding a teacher (filters, profile): https://support.italki.com/hc/en-us/articles/360022944434

Preply
- Google Calendar and Outlook: https://help.preply.com/en/articles/16760886-how-do-i-connect-google-calendar-or-outlook-to-preply
- Weekly lessons: https://intercom.help/preply/en/articles/13927432-how-weekly-lessons-work
- Moving lessons to another tutor: https://help.preply.com/en/articles/7924262-transfer-lessons-to-another-tutor-or-start-learning-with-someone-new
- Technical issues (switch to Skype or Zoom): https://help.preply.com/en/articles/4182651-how-to-solve-technical-issues-with-preply-classroom
- Progress and level tests: https://help.preply.com/en/articles/6655088-language-learning-progress
- Progress Insights (business): https://help.preply.com/en/articles/11524302-progress-insights-how-to-track-and-support-learning-progress-with-student-tutor-feedback
- Replying to reviews: https://help.preply.com/en/articles/6231606-replying-to-student-reviews

Cambly
- What Cambly offers: https://studentsupport.cambly.com/hc/en-us/articles/360000299966-What-is-Cambly
- Plans, scheduling, pausing: https://studentsupport.cambly.com/hc/articles/6439459949325-A-quick-guide-to-your-Cambly-Plan-
- Priority Hours, reservations, no teaching from phones: https://support.cambly.com/hc/en-us/articles/360050227391-FAQ-Priority-Hours-Reservations

Verbling
- Calendar sync (Google two-way, busy time blocks bookings): https://support.verbling.com/hc/en-us/articles/360007885778-How-do-I-sync-my-Verbling-calendar-with-my-personal-calendar

AmazingTalker
- UK site (Zoom, 12 h cancellation, "100% guarantee", AI ranking): https://www.amazingtalker.co.uk/

Lingoda
- FAQ (placement test, certificates, 7-day cancellation, materials, quiz): https://www.lingoda.com/en/faq

Outschool
- Class recordings (all classes, 90 days): https://support.outschool.com/articles/452568-class-recordings
- Zoom live captioning (English only): https://support.outschool.com/en/articles/4712049-zoom-live-captioning

Lessonspace
- Features: https://www.thelessonspace.com/features

## Not found

Whether italki, Cambly or Verbling show a timer for the whole lesson or only a countdown tool; any platform's automatic audio-only fallback; Preply's push and SMS settings in detail; favourites on italki, Preply and Verbling; Verbling's recording and homework details; AmazingTalker's classroom outside the UK site and its trial rules; Lingoda's credit expiry; documented accessibility features on any of the eight platforms.
