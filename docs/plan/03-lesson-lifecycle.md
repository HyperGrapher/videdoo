# 03. Lesson lifecycle

All numbers are defaults in `packages/shared/policy.ts` and can be overridden in the admin `settings` document.

## Policy numbers

| Policy | Value |
|---|---|
| Lesson durations | 25 and 50 min |
| Booking model | Request-and-accept by default; teacher can enable instant booking |
| Request expiry | 48 h after the request or at lesson start, whichever is sooner |
| Minimum notice | Teacher setting, 15 min–24 h, default 2 h |
| Buffer after a lesson | Teacher setting, default 10 min |
| Student free cancellation | More than 24 h before start |
| Student cancellation within 24 h | Not allowed; if the student doesn't come, it's a student no-show and the teacher is paid |
| Reschedule | Either side proposes a new time; the other side must accept; otherwise the original booking stands. Not possible within 24 h of start |
| Teacher cancellation | Allowed any time: full refund to student, counts against teacher's cancellation rate (unless reason "student asked" and the student agrees) |
| Room opens | 10 min before start |
| Timer notices | 5 min and 1 min before the end (decision G1) |
| End grace | The call may run up to 5 min past the end, never past the teacher's buffer; then the room closes (decision G1) |
| No-show wait | 15 min after start |
| Verified lesson | Attendance shows both connected for at least 50% of the slot (config) |
| Auto-confirm | 24 h after the end if verified, 72 h if not |
| Issue window | Until auto-confirm (24 h verified / 72 h not), and never less than 24 h after the end |
| Issue response time | 3 days, then admin decides |
| Recording upload deadline | 24 h after the end |
| Recording retention | 7 days after upload |
| Trials | Max 3 per student, each with a different teacher, one per teacher |
| Public review | After 3 completed lessons with that teacher |

## State machine

```
                    ┌───────── decline / expire ─────────▶ declined / expired (refunded)
                    │
 (book) ──▶ requested ──accept──▶ confirmed ──room opens──▶ live ──slot ends──▶ awaiting_confirmation
            (instant booking skips requested)   │                                      │
                                                │                         confirm / auto-confirm
                     cancel (student >24h,      │                                      ▼
                     or teacher any time) ◀─────┘                                  completed
                            ▼
                     cancelled_by_student / cancelled_by_teacher

 live/confirmed at start+15 min with one side missing ──mark absent──▶ no_show_student | no_show_teacher
 awaiting_confirmation ──open issue──▶ in_issue ──agree / admin──▶ resolved
```

Each transition is one Convex mutation in `packages/backend/convex/lessons.ts`. Each mutation:

1. Loads the lesson and checks the caller's role and the current status.
2. Checks the policy with a pure function from `packages/shared` (e.g. `canStudentCancel(lesson, now, settings)`).
3. Writes the new status and timestamps.
4. Posts the matching ledger transaction (doc 04) in the **same mutation**.
5. Schedules follow-up jobs (expiry, reminders, auto-confirm) and sends notifications.

Money only moves through these transitions.

| Transition | Ledger event (doc 04) |
|---|---|
| book | `escrow_hold` |
| decline / expire / cancel (student in time) / cancel (teacher) / no_show_teacher | `escrow_refund` |
| completed / no_show_student | `escrow_release` (with recording holdback) |
| resolved | per resolution: release, refund, or split |

## Booking

1. Student picks a teacher, duration (25/50) and kind (trial / single / from package / buy package), and can add a note for the teacher (optional, up to 500 characters; for trials the field asks "What would you like to work on?"; decision G4). Slots come from `availability.freeSlots(teacherId, range)` and are shown in the student's time zone with the teacher's zone named.
2. `lessons.book` validates the slot is still free (inside the mutation, so two students can't book the same slot), the trial rules, and the balance, then creates the lesson and holds escrow.
3. Instant booking → `confirmed` directly. Otherwise `requested` with `requestExpiresAt = min(now + 48h, startsAt)`.
4. Teacher accepts, declines, or proposes another time (student has until the earlier of 48 h or the proposed start to accept). The request card shows the note and the student's learning profile for that language. A decline can carry an optional short reason, which the student sees with the declined lesson.
5. Every change (booked, accepted, rescheduled, cancelled) updates both people's calendar feeds ([08](08-web-app.md#calendar-feed)).

## Attendance and verification

- The first person to join (`lessons.joinRoom`, from 10 min before the start) moves the lesson from `confirmed` to `live`; a job scheduled at that moment closes the room at end + grace (`lessons.closeRoom`), and a sweep every 5 minutes (`lessons.closeDueRooms`) catches any that did not run. Closing moves the lesson to `awaiting_confirmation` and sets `endedAt`, `verified` and `autoConfirmAt`; a confirmed lesson nobody joined is closed the same way, unverified. Money does not move at this step.
- The student room and the teacher studio call `attendance.ping(lessonId)` when the WebRTC connection becomes `connected` and every 30 s while connected, and `attendance.leave` on disconnect.
- A server function folds pings into `attendance` totals (`bothConnectedMs` counts only intervals where both pinged).
- `verified = bothConnectedMs >= 0.5 × slot length`. Audio-only time counts as connected (decision G2).
- Time before `startsAt` and after `endsAt` (the early join and the grace) doesn't count toward attendance, so neither affects verification. A ping after a gap of more than 75 s (2.5 pings) starts a new stretch instead of crediting the gap.

## No-shows

- At start + 15 min, if the student has never joined, the teacher can press **Mark student absent** → `no_show_student` → teacher is paid as completed.
- If the teacher has never joined, the student can press **Teacher didn't come** → `no_show_teacher` → full refund, metric.
- If neither presses anything, the lesson goes to `awaiting_confirmation` at the end and normal confirm/issue rules apply (attendance is the evidence).

## Confirmation

- At the end: `awaiting_confirmation`, `autoConfirmAt = endsAt + (verified ? 24h : 72h)`.
- Student sees **Confirm lesson** + rating prompt. Confirming or rating confirms.
- At `autoConfirmAt`, if no issue is open → `completed`.

## Issues (disputes)

1. Either side opens an issue before auto-confirm with a reason, a proposal and a note. Auto-confirm is paused.
2. The other side accepts (resolution applied) or counters with another proposal, within 3 days.
3. No response or no agreement → `escalated` → admin decides in the admin panel using attendance events, the recording (if uploaded) and chat. Decision is final.

Resolutions: `pay_teacher` (release), `full_refund`, `partial_refund` (split escrow by %), `reschedule` (lesson goes back to `confirmed` with a new time; escrow stays).

## Reviews and ratings

- Private 1–5 rating after each lesson (prompt in the lesson page and email).
- Public review: one per student per teacher, unlocked after 3 completed lessons, editable, moderated (contact details and links stripped, admin can hide). Teacher can't reply in v1.

## Teacher reliability (rolling 90 days)

Computed daily for teachers with 5+ bookings in the window:

- Absences (teacher no-shows) < 5
- Teacher cancellation rate < 20%
- Short-notice reschedule rate (< 5 days, teacher-initiated) < 40%
- On-time recording upload rate (shown, and used in ranking)

Below a threshold → `visible = false` (hidden from search, existing students can still book), restored automatically when numbers recover. Thresholds follow Preply's Tutoring Standards Policy (see [research/09](../research/09-platform-research.md)).

## As built (M13)

- Policy: `completion` and `reliability` groups in the settings document (defaults in `packages/shared/src/completion.ts`). Code: `convex/lib/completion.ts` (release, split, refund), `convex/issues.ts`, `convex/reviews.ts`, `convex/lib/teacherStats.ts` (the daily job) and `lessons.confirm`, `reportAbsence`, `autoConfirmDue`.
- A lesson the teacher never joined is refunded at auto-confirm, not paid. An open issue moves the lesson to `in_issue`, which auto-confirm ignores.
- Reliability hides a teacher with `teacherProfiles.hiddenByReliability` (not `visible`, which an admin sets by hand); existing students can still book. Ranking: `rankingScore` in shared.
- The reschedule resolution is refused once a recording is `ready`. Details and the rest in [progress/M13](../progress/M13.md).
