# 08. Web app

TanStack Start app in `apps/web`. All UI text through i18next (`tr`, `en`). Times shown in the user's time zone; prices in credits plus the user's display currency.

## Public

| Route | Content |
|---|---|
| `/` | Landing: how it works, become a teacher, language picker |
| `/teachers` | Find teachers (design spec §8.2): header with the language in the title and the count, a search field that keeps `?q=` (name and specialty), sort as a segmented control (Recommended, Price up, Price down; a select on phones), a sticky filter column (a sheet with "Show N teachers" below 1024 px) with language, teacher type, price range, focus and also speaks, removable chips for the active filters, rich cards (intro thumbnail with a muted hover preview, rating and stats, speaks chips, next free times in the viewer's zone, price block, Book trial and Message) and Show more. Availability filters and sorting by rating or start time are not built (they need new search behaviour). Ranking is the score of the plan |
| `/teachers/:id` | Profile (design spec §8.3): hero, intro video, sticky section tabs with scroll-spy (About, Schedule, Reviews, Resume), a week of free times in the viewer's zone (each time opens booking with it chosen), rating summary with the 1 to 5 star bars, three reviews and Show all, a sticky booking rail (25 / 50 minutes, trial and single prices, package chips, Book a trial lesson, Book a lesson, Send a message, policy note) and a stats card; a sticky bottom bar on phones; "This is how students see you" with Edit pricing and Edit availability on a teacher's own profile |
| `/become-a-teacher` | Hero, Professional vs Community comparison, requirements checklist, four steps, CTA (sign up first when signed out, then `/teach/apply`) |
| `/legal/terms`, `/legal/privacy`, `/legal/recording` | Legal texts (TR/EN) |

## Signed in, any mode

| Route | Content |
|---|---|
| `/home` | Redirect: people with the teacher role whose last mode on this device was teaching go to `/teach`, everyone else to `/app` (design spec §7.3). Sign-in's fallback, "Open app" and the public logo for signed-in people point here; sign-up still goes to `/app/welcome` |

## Student

| Route | Content |
|---|---|
| `/app/welcome` | After sign-up: learning profile (language(s), self-rated level A1–C2 or "Not sure", goals), skippable (decision G4). A centred card in three steps (Languages, Level, Goals) with a stepper, progress bar, Back / Continue and Skip for now; a success check, then `/app` (design spec §8.12) |
| `/app` | Dashboard (design spec §8.1): greeting with date and time zone; first-run cards (learning profile, first trial with three teachers); next lesson today or tomorrow with countdown, Join from 10 minutes before and a device check; Needs your attention (confirm, teacher proposals, open requests, problems, recordings, packages ending within 14 days), sorted by deadline; next five lessons. Rail: wallet with the amount held for booked lessons, packages, my teachers, learning profile, calendar feed. Service status is in Settings → About |
| `/app/book/:teacherId` | Booking (design spec §8.4, decision D4): three step cards (lesson type and length; a 7-day strip with free times grouped Morning, Afternoon and Evening in own time zone, both zones named; learning profile summary with Edit and the optional note) and a summary rail with the total, the wallet check, and Add credits that comes back to the booking. Search parameters `kind` (`trial`, `single`, `package`), `length` (`25`, `50`) and `slot` (UTC ms) preselect; the profile's buttons and the time chips on search cards use them. Packages can be bought on the same page (`#packages`). A taken time is an inline error on step 2; after booking the page shows View lesson, Add to calendar and Back to home |
| `/app/lessons` | Tabs Upcoming · Requests · Past · Cancelled with counts (`?tab=`; without it, the first tab that has lessons), day groups with sticky headers, compact rows with one primary action (Join, Confirm and rate, Open) and a menu (Reschedule, Cancel, Report a problem, Message teacher, Add to calendar); cancel and reschedule in dialogs, the refund in the cancel title. Teacher time proposals and the teacher-absence report stay in the row. Rail: packages, wallet, calendar feed |
| `/lesson/:id` | Lesson room (doc 05). A lesson already over when the page opens is shown in the student shell (design spec §8.6): breadcrumb, status, Message teacher; recording (chat marks on the timeline, download, delete) and notes (edit-window countdown); confirm and rate or the problem report, and the saved chat, in the rail. A lesson that ends during the call keeps the room's ended view |
| `/app/wallet` | Wallet (design spec §8.10): the credit rate and a display-currency switch, a simulated-credits banner, tiles for available, held for booked lessons (with requests waiting) and credits in packages, and the history with tabs All · Lessons · Top-ups · Refunds (a table with the balance after each row on wide screens, a list on phones). Rail: pack chips that open the checkout, and packages with Extend. `/app/wallet/top-up` is a centred checkout card (simulated) with the packs and a success check |
| `/app/messages` | Conversations (`?c=` opens one; design spec §8.9): list and thread side by side at full height (one at a time on phones). List with role chips for dual-role people, search, unread dots; thread with View profile, a menu with Report and Block, bubbles grouped by sender and day, and a composer where Enter sends. Teachers use `/teach/messages` |
| `/app/teachers` | **My teachers**: a grid of cards, one per teacher taught by: type, languages, lessons together since, next lesson, package left and expiry (or the single price), Book again, Notebook, Message |
| `/app/notebooks` | One notebook per teacher (vocabulary, corrections, homework), editable. List and notebook side by side; `/app/notebooks` opens the latest one on wide screens, phones show the list and open `/app/notebooks/:teacherId` with a back link |
| `/app/settings` | A section list (a select on phones) and sections: Account (read-only name and e-mail), Preferences (language, time zone, display currency, theme), E-mails, Calendar feed, Learning profile, Become a teacher, About (service status, build). Sections save on their own, show unsaved changes with Discard, and confirm with a toast; Reset link asks first. `/teach/settings` shows Teaching instead of the learning profile |

## Teacher (web part)

| Route | Content |
|---|---|
| `/teach/apply` | Application wizard (design spec §9.10, feed width): a stepper (Type and languages, Your profile, Photo and video, Credentials for professionals, Review), a progress bar and a draft indicator (saving, saved, failed); type, languages, photo and intro video upload (R2, with a progress bar and the photo preview), about, specialties, credentials (professional), tech check note (opens the desktop app via deep link; result saved). Status screens for submitted, approved (success check, Set your prices) and rejected (the reviewer's note, Edit and resubmit) |
| `/teach` | Dashboard (design spec §9.1): greeting with date and time zone, instant booking chip (links to Calendar), upload banner, setup checklist (prices, weekly hours, desktop app sign-in, slides; hideable), KPI tiles (requests to answer, lessons this week, available to pay out, recordings on time in 90 days), up to three request cards. Rail: Today with Start in desktop app and Start in browser, Recordings, Earnings, notifications |
| `/teach/requests` | Request cards (design spec §9.2): student, badges, learning profile, note, time in both zones, price and what the teacher earns, expiry ring; Accept, Suggest another time, Decline with an optional reason the student sees. Filters Trials and Expiring soon (6 h), sorted by expiry |
| `/teach/availability` | Calendar (design spec §9.4, wide): a settings strip (instant booking, minimum notice, buffer, time zone), the weekly hours drawn as a week grid with the same inputs in a side panel, exceptions with an Add dialog, and "How students see it" (the next seven days in a chosen zone). One form with an unsaved bar (Save, Discard) |
| `/teach/pricing` | Prices (design spec §9.5, dashboard with a rail): 25/50 and trial prices with limits and "You earn" under each (price minus commission from the settings), package discounts, the "Listed in search" chip, an unsaved bar when the form differs, validation against limits. Rail: the booking card as students see it, live from the form and read-only |
| `/teach/lessons` | Tabs Upcoming · Past · Cancelled (`?tab=`), day groups, rows with attendance (both joined, student late or absent) and recording status, Start in desktop app (`videdoo://lesson/:id`) and Start in browser (`/studio/:id`, recorded in the tab, see [07](07-recording-upload-playback.md#recording-in-a-browser-decisions-w1-to-w3)) inside the start window, a menu (Suggest another time, Message, Add to calendar, Cancel). Rail: Recordings, Earnings |
| `/teach/slides` | Slide library: PDFs, images/worksheets, boards |
| `/teach/students` | Students taught (design spec §9.6): a searchable list (name, accents ignored) with language and level, lessons together, next and last lesson, Open notebook and Message. `/teach/students/:id`: header with avatar, local time of the student and Message, the learning profile with goals, tabs Notebook (the shared notebook) · Lessons (upcoming and past) |
| `/teach/settings` | The same settings page in the teaching shell: preferences, notifications, calendar feed (the same user-level feed as students), a Teaching section linking to Pricing and Calendar; no learning profile |
| `/teach/earnings` | Teacher wallet (design spec §9.7, dashboard): tiles for available, held back, requested and paid out; payout requests with status badges; movements as a table with chips Earned · Payouts · Other. Rail: Request payout (minimum from the settings, 30 credits by default; the amount starts as the whole balance; a confirmation states it; success check); the payouts are simulated |
| `/teach/reviews` | Ratings and reviews (design spec §9.8, feed): the average with stars and the 1 to 5 star bars (the same summary as the profile), chips to filter the public reviews by stars, the list; empty state "No reviews yet. Reviews appear after confirmed lessons." |
| `/download` | Desktop app download (Windows installer) |

## Admin

| Route | Content |
|---|---|
| `/admin/applications` | Sortable, searchable table (applicant, type, languages, submitted); Review link and a row menu (copy e-mail); the detail page shows video/credentials and approves (creates profile) / rejects with reason |
| `/admin` | Overview: stat tiles (applications to review, payouts to pay, escalated issues, open reports; each links to its queue) and the section links. Lists of rows (lessons, audit log, ledger movements) are tables with a sticky header, row hover and a Comfortable/Compact density toggle kept on the device |
| `/admin/lessons` | Search; lesson detail with attendance events, recording, chat |
| `/admin/issues` | Table with a summary row per dispute (status, resolution) and a details row (the decision form; open by default when escalated) |
| `/admin/payouts` | Sortable, searchable table of requests with the pending total; Mark paid and Reject open a confirm dialog that names the amount and the teacher (payment reference optional, rejection reason required) |
| `/admin/ledger` | Account lookup, entries, manual adjustment (reason required) |
| `/admin/campaigns` | Commission campaigns: create, edit, end. Target new teachers, new students or both (N days since sign-up), date range, rates per booking kind, preview of who qualifies today |
| `/admin/settings` | Policy numbers, commission defaults, price limits, currency rates, retention |
| `/admin/users` | Sortable, searchable table; the row menu suspends a user or hides a teacher, each asking for a reason in a dialog (kept in the audit log); an admin row never offers Suspend. Reports queue and hiding reviews as before |

Every admin action writes `auditLog`.

## Messaging

- Student ↔ teacher conversations (Convex realtime), started from a profile or a lesson.
- **Contact filter:** until `firstPaidLessonAt` is set for the pair, a server-side filter strips emails, phone numbers, URLs (except our own) and common handles (`@name`, Skype/WhatsApp/Telegram mentions) and marks the message `blockedContent`, with a note to the sender. Terms forbid moving lessons or payment off the platform.
- Block (in the thread's menu) and Report (under each message from the other side, and for the last one in the menu); reports go to the admin queue. A person who cannot write sees why instead of the composer. Limits: 2000 characters, 20 messages a minute.

## Notifications

The bell opens a 380 px popover (a full-width sheet on phones) with All and Unread tabs. Each row is a link with the person's avatar, text, relative time and an unread dot; a row for the other mode carries a Teaching or Learning badge. Clicking a row marks only that notification read (`notifications.markRead`); Mark all as read clears the rest.

| Event | Email | In-app | Desktop tray |
|---|---|---|---|
| Booking requested / accepted / declined / expired | ✓ | ✓ | teacher |
| Reschedule proposed / accepted | ✓ | ✓ | |
| Cancelled | ✓ | ✓ | ✓ |
| Reminder 24 h / 1 h / 10 min | 24 h, 1 h | ✓ | 10 min (teacher) |
| Recording ready | ✓ (student) | ✓ | |
| Upload due soon / missed | ✓ (teacher) | ✓ | ✓ |
| Issue opened / answered / resolved | ✓ | ✓ | |
| Package expiring | ✓ | ✓ | |
| Payout paid | ✓ | ✓ | |
| New message | digest after 10 min unread | ✓ | |

Emails via Resend from Convex actions, templates in TR/EN using the same message files, with an ICS attachment for bookings (accepted, booked, rescheduled; a cancellation sends `METHOD:CANCEL`). One switch in settings turns all e-mails off; in-app notifications stay. Test and demo accounts use Resend's `delivered+label@resend.dev` addresses.

## Calendar feed

Decision G3. One private iCal feed per user, covering all their lessons as student and as teacher.

- URL: `https://<convex-site>/calendar/<calendarFeedToken>.ics`, served by a Convex **HTTP action** with `Content-Type: text/calendar`.
- Contains lessons from 30 days ago to 6 months ahead in `requested`, `confirmed` and finished states; cancelled, declined and expired lessons are sent with `STATUS:CANCELLED` for 7 days so calendars remove them. Each event has a stable `UID` (`lesson-<id>@videdoo`), a `SEQUENCE` that goes up on every change, the title "videdoo: {language} with {name}", a link to the lesson page (no secrets), and alarms 10 min before.
- Settings show the URL with **Copy**, buttons that open Google Calendar's and Outlook's "add by URL" pages, and **Reset link** behind a confirmation (new token; the old one stops working at once).
- The feed is one-way. Calendar apps fetch it on their own schedule (Google can take several hours), so the emails with ICS attachments stay as the immediate notice.
- Two-way Google Calendar (busy time blocking bookings) is later.

## Look and layout

Decisions U1, U2 and U3 (U3 replaces U2's left nav and top-bar search). The full design is in [design/overhaul-spec.md](../design/overhaul-spec.md); progress per phase is in [progress/D1.md](../progress/D1.md) onwards.

- **Themes:** light and dark from shadcn's CSS variables, switched by a `dark` class on `<html>`. Toggle in the account menu: Light, Dark, System (default). The choice is saved in `localStorage` for signed-out visitors and on the user (`users.theme`) once signed in, and an inline script sets the class before the first paint so the page doesn't flash.
- **Colours and tokens:** blue-700 brand (`--brand`, `--brand-hover`; `--brand-emphasis` when the brand is text, an icon or a line, blue-400 in dark), shadcn's **gray** base, a gray-100 canvas with white cards (gray-950 canvas and gray-900 cards in dark), soft status pairs (success, warning, info, destructive), elevation shadows, a type scale and motion durations. All in `packages/ui/src/styles/globals.css`; spec §3.
- **Motion:** Motion for React (`motion/react`, the `m` component under `LazyMotion`) for layout, presence and numbers, CSS transitions for menus and hovers; reduced motion is respected. Presets in `packages/ui/src/motion`; spec §4.
- **Shell** (`AppShell` in `packages/ui`), used by `/app` (student mode), `/teach` (teacher mode) and `/admin`:
  - **Top bar**, fixed, full width, 60 px: logo at the left (with a "Teach" or "Admin" chip in those modes); **icon tabs in the centre** (`<nav aria-label="Main navigation">`; icon and label from 1280 px, icon only with a tooltip from 768 px, a 3 px indicator that slides to the active tab) and a **More** menu where the mode has more destinations; at the right the balance pill (student wallet, from 1024 px), Messages with the unread count, Notifications (the bell from [Notifications](#notifications)) and the account menu (person, Wallet with the balance, Settings, Language, Theme, Sign out). No search in the top bar: `/teachers` has its own.
  - **Tabs:** student: Home, Find teachers, Lessons, My teachers, Notebooks. Teacher: Dashboard, Requests (with the count to answer), Lessons, Calendar, Students; More: Pricing, Earnings, Reviews, My public profile. Admin: Overview, Applications, Issues, Payouts, Users; More: Lessons, Ledger, Reviews, Campaigns, Platform settings, Audit log.
  - **Page layouts** (a route sets `staticData: { layout }`): `feed` (one column, 680 px), `wide` (1200 px), `dashboard` (main + 340 px right rail), `filter` (260 px filter column + results), `two-pane` (320 px list + detail).
  - **Modes** (design spec §7): the route sets the mode (`/app` learning, `/teach` teaching, `/admin` admin); switching navigates. Teachers get a "Switch to teaching" / "Switch to learning" pill in the top bar (from 1024 px), with a dot when the other mode needs them (requests to answer; a lesson as a student within the hour); the account menu and the phone Menu sheet carry the same switch, "Become a teacher" or "Teacher application · In review" for others, and Admin for admins. A mode change shows a toast. The last of learning/teaching is kept in `localStorage` (`videdoo.lastMode`); signed-in `/teachers` pages use that mode's shell. Settings and Messages open inside the current mode; for people with both roles the conversation list has All · Learning · Teaching chips. In teaching mode the account menu shows Earnings instead of Wallet.
  - **Phones** (below 768 px): a compact top bar (logo, bell, avatar), the content, and a bottom tab bar with four sections and **Menu**, a full-height sheet with every other destination, language, theme and sign out.
- **Shared patterns and states** (design spec §5 and §11, `@videdoo/ui/patterns`): pages build from `PageHeader`, `SectionCard`, `StatTile`, `EmptyState`/`ErrorState`, `StatusBadge` (one tone per status, `lib/status-tone.ts`), `PersonRow`, `MoneyText`, `TimeInZones`, countdowns, `ConfirmDialog` and the rest. Each card loads on its own: `Loadable` shows nothing for 150 ms, then a skeleton of the same shape, then fades the content in; no page spinners. Every list has an empty state with one sentence and one action. Toasts (`toast()`, one `<Toaster />`) confirm actions. The route error page and not-found use the page-size error and empty states.
- **Not in the shell:** the public pages (landing, become a teacher, sign in and sign up, and teacher search and profiles for visitors) use the public top bar (Find a teacher, How it works, Become a teacher, language and theme, Log in, Get started; signed-in visitors see Open app) and a footer (terms, privacy, recording notice, the simulated-credits line), and the student lesson room is full screen and dark in both themes (top strip, banners, floating dock, side panel; see doc 05).
- **Own look, not Facebook's:** our logo, name and blue brand, rounded cards, no blue Facebook bar and nothing copied from its icons or wording.
- The [mockups](../../mockups/index.html) show the content of each page (their indigo brand and neutral scale are replaced by the tokens above); their page frame (a top header only) is replaced by this shell.

## Accessibility

Decision G6. Target WCAG 2.2 AA for the web app, the student room and the desktop studio.

- Everything works with a keyboard alone, with a visible focus ring; the studio's hotkeys have on-screen equivalents.
- Text contrast at least 4.5:1 (3:1 for large text and UI parts) in light and dark themes.
- Every button and icon has an accessible name (both languages); form errors are announced and tied to their fields (shadcn form components do this).
- Use Base UI primitives for dialogs, menus, tabs and popovers rather than custom ones.
- Respect `prefers-reduced-motion`; no information shown by colour alone (the connection indicator also has a word).
- Timer notices and incoming chat use a polite live region.
- Checks: `@axe-core/playwright` on the main pages in CI from M1; a keyboard-only walk-through of booking and the lesson room in M15.

## i18n

- `packages/i18n/locales/{tr,en}/*.json`, namespaces per area (`common`, `booking`, `lesson`, `wallet`, `teach`, `admin`, `email`).
- Language from user setting, else browser; switcher in the header. URLs stay language-neutral in v1.
- Dates, times and numbers with `Intl` in the user's locale and time zone; currency formatting per display currency.
- Adding a language = add a folder + register it; CI fails on missing keys versus `en`.
- Teacher-written content (about, notes) isn't translated.

## Legal texts

Before real users (needs a lawyer, see [research/09](../research/09-platform-research.md)):

- Terms (18+, off-platform rule, recordings for personal study only, cancellation and dispute rules, simulated credits have no cash value in v1).
- Privacy notice (KVKK aydınlatma metni + GDPR): data collected, purposes, recording, 7-day retention, storage abroad (Cloudflare), rights.
- Recording notice shown at sign-up, on booking, and in the room ("This lesson is recorded and available to you and your teacher for 7 days").
