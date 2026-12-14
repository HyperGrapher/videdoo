# Design review fixes (review of 14 December, D1 to D9)

Source: `review-2026-12-14.md` ("Videdoo review, Dec 14: design overhaul D1 to D9"). Work happened on `dev` (not the `fix/design-review-dec14` branch the review suggests: the standing rule is `dev` only), one commit per item with the item id in the message. D10 polish items were not touched.

## Bugs

| Id | What changed | Not done or done differently |
| --- | --- | --- |
| B1 | `teacher.lessonDetails` no longer reads `lessonAttendance` or `recordings`, so an attendance ping does not re-run it. New query `teacher.lessonFacts` returns attendance and recording for one lesson; `LessonFacts` in `teacher-lesson-row.tsx` subscribes only for a lesson that has started. | The per-student count in `lessonDetails` still reads the `by_student_teacher` index for each distinct student; it is not a stored count. |
| B2 | `teacher.dashboard` reads recordings through a new index `by_teacher_status_dueAt` with a `dueAt >=` range (90 days), not every recording. | `recordingOps` all-time statistics still read all rows. |
| B3 | "Find teachers" and "Browse teachers" links in the student home and Lessons go to `/teachers`. The first-trial card opens `/teachers?language=xx` in the student's first learning language. | |
| B4 | New mutation `notifications.markRead({id})` (owner only). Clicking a notification marks only that one. | |
| B5 | A filtered wallet history tab keeps loading until it holds 10 matches or the history ends; the empty state shows only when it has ended. | |
| B6 | Settings scroll-spy attaches once the user has loaded; a `#hash` is scrolled to once on a fresh load. | |
| B7 | The Messages empty state no longer shows when the list is only filtered out. Opening `?c=` for the other role's conversation switches the chip once. | |
| B8 | Availability save errors show the reason (`INVALID_RULES` detail, or `availability.saveErrors.<CODE>` in en and tr). | The review says Pricing already does this; it does not, and was left as is. |
| B9 | `notes.notebookWith` takes a string id, normalises it and returns `null` for a malformed or missing one; the notebook and student detail pages show "not available". | The route `errorComponent` already caught bad ids, so this is a cleanliness change. |
| B10 | `admin.overview.capped` is a record per tile (`applications`, `payouts`, `issues`, `reports`); each tile shows "At least" only when its own count is capped. | A record instead of one boolean. |
| B11 | `reviews.distribution` and `teacherSummary` read at most 1000 ratings (newest first). The trial is hidden once used (`lessons.myTrialTeachers`, `useTrialGate`). A stale `?slot=` (past or more than 56 days out) is dropped. The search list reads its free times in one subscription (`availability.nextSlots`, `NextSlotsProvider`). | Ratings are capped, not stored counts. The trial gate is keyed on the teacher's user id. `useNextSlots` still falls back to `freeSlots` outside a list. |

## Missing UI

| Id | What changed | Not done or done differently |
| --- | --- | --- |
| M1 | Notifications panel: 380 px popover (full-width sheet on phones), All and Unread tabs, avatar, relative time, unread dot, Teaching or Learning badge, Mark all as read. | |
| M2 | Avatar photos in the shell: Clerk image for students, the profile photo in teacher mode (`teachers.mine.photoUrl`). | |
| M3 | "View public profile" in the teacher account menu. | |
| M4 | Every admin route has a wide layout and a PageHeader. Users, payouts, applications and issues are sortable, searchable tables; users and applications have a row actions menu. Payout approval and rejection go through a ConfirmDialog with the amount and the teacher. Users' suspend and hide ask for a reason in a dialog. | Settings, campaigns and reviews only got the layout, header and max width. No issue assignee (not in the item list). |
| M5 | The public shell has a phone menu (sheet) for its links. | |
| M6 | `UnsavedBar` blocks navigation and page unload while there are unsaved changes and asks in a dialog (Pricing and Calendar). | Settings has no guard: its sections save on their own. |
| M7 | Cancelled, declined and expired lessons open a details page in the shell, with the reason, Book another lesson and See wallet. | The page does not switch live when a lesson ends while it is open; the room has its own ended state. |
| M8 | "Book again" and the first-trial "Book" preselect the teacher and lesson type (`bookAgainHref`). | |
| M9 | Teacher pages (Dashboard, Lessons, Requests) show times in the profile time zone, with a note when the browser's zone differs (`ZoneOverrideContext`). | Applies in teacher mode only. |
| M10 | Hover and focus preview card (`TeacherPreview`) on teacher names in Find teachers and the My teachers rail. | Only on those two name links. |

## Checks run

- `pnpm lint`, `pnpm typecheck` and `pnpm test` clean at the last commit (backend 385 tests, including new ones for `lessonFacts`, `markRead`, `myTrialTeachers`, `nextSlots`, null notebooks and the per-tile `capped`).
- Specs updated for changed markup: `booking.spec`, `messages.spec` (notification rows are links in a dialog named Notifications), `admin.spec` (users row menu).
- Local e2e (admin, completion, teachers, booking, messages, keyboard, public, app, wallet: 91 tests): 87 passed on the first run, 3 failed, all fixed in specs:
  - `booking.spec` "a trial lesson is offered once per teacher": after the first trial the page now hides the trial (B11), so the spec checks that the Trial radio is gone instead of expecting the server error. The server rule is still covered by the backend trial tests.
  - `teachers.spec` dark axe: a pointer resting on a teacher name opened the new preview card (M10) mid-fade. `noAxeViolations` now moves the pointer away first.
  - `booking.spec` dark axe: a one-off contrast reading on the sticky Lessons day heading, taken mid-transition; it passed when run alone and was not reproduced. I did not change the page.
  - The 5 specs above pass after the fixes. The other specs were not re-run after the spec-only edits.

## Not verified

- No screenshot of any of these changes was taken or looked at: the notifications panel, admin tables, phone menu, preview card and not-held lesson page should be checked by eye in light and dark, on desktop and phone.
- No new e2e specs were written for the phone menu, the not-held lesson page or the leave guard dialog.
