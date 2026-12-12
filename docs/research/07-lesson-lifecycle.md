# 07. Lesson lifecycle: how a lesson works end to end

> Research note from December 2026. Decisions are in [../decisions.md](../decisions.md) and the build plan in [../plan/](../plan/); where they differ from this note, the plan wins.

This is how lessons run on italki, Preply, Cambly and Verbling, turned into a proposed flow for this app. Platform facts and sources are in [doc 09](09-platform-research.md). Numbers here are proposals to decide on, and should all be config values.

## The flow at a glance

```
Teacher sets availability
  → Student finds teacher, books a slot (credits move to escrow)
    → Teacher accepts (or request expires → refund)
      → Reminders (24 h, 1 h, 10 min)
        → Lesson time: both join (attendance logged)
          → Lesson ends → recording uploads (deadline)
            → Confirm: student confirms, or auto-confirm
              → Escrow released: teacher earns, platform commission
                → Review, lesson notes, homework
  Branches: reschedule, cancel, no-show, technical problem, dispute
```

## 1. Availability

- The teacher sets a **weekly recurring schedule** in their own time zone (e.g. Mon 18:00–22:00) plus one-off exceptions (holiday, extra slot).
- **Store everything in UTC; store the teacher's IANA time zone** (e.g. `Europe/Istanbul`) and expand recurring rules per date, so daylight-saving changes are handled (Türkiye has no DST, but students in Europe/US do).
- Show times to each user in **their** time zone, with the zone named ("19:00 your time, 20:00 Istanbul").
- **Minimum notice** set by the teacher (italki allows 15 min–24 h, default 2 h; Verbling default 12 h).
- **Buffer** between lessons (e.g. 10 min), so the teacher has time and the recording can finalize.
- Slot length follows lesson durations the teacher offers (30/45/60/90 min, like italki; Preply uses 25/50).
- Optional later: Google Calendar / ICS sync (Preply syncs out to Google Calendar and Outlook).

## 2. Booking

Two models exist:

- **Request and accept** (italki): student books, teacher has **48 h or until the lesson starts, whichever is sooner** to accept, decline, or propose a new time. If they don't answer, the request expires, credits return, and the teacher's attendance metric drops.
- **Instant booking** (Verbling): any open slot is booked immediately.

**Proposal:** request-and-accept by default (safer for new teachers), with an "instant booking" toggle per teacher. Credits go to escrow **at request time**, and come back if declined or expired.

Booking types in v1: **trial**, **single lesson**, optional **package** (doc 06). Later: weekly recurring slots (Preply-style subscription).

## 3. Before the lesson

- Reminders by email (Resend), web notification and desktop tray: 24 h, 1 h, 10 min before.
- An ICS calendar file attached to the booking email.
- Pre-lesson device check for both sides (student: in the browser, one click).
- Student can message the teacher about goals or level before the first lesson (see messaging rules in doc 08).

## 4. Reschedule and cancel

| Who | When | Proposal | Reference |
|---|---|---|---|
| Student cancels | More than 24 h before | Full refund to wallet/package | italki 24 h; Preply/Verbling 12 h |
| Student cancels | Less than 24 h before | Not allowed (or no refund); teacher is paid | italki; Preply charges under 12 h; Verbling refunds 50% |
| Reschedule | Any time | Only if the other side accepts; otherwise the original booking stands | italki |
| Teacher cancels | Any time | Full refund to student; counts against teacher's cancellation rate | Verbling: teacher loses the pay; Preply counts it |
| Teacher cancels at student's request | — | Reason code "student asked", doesn't count against the teacher unless the student disputes it | Preply |

## 5. Lesson time, lateness and no-shows

Your teacher app knows exactly **who joined and when** (WebRTC connection times). Log this as attendance events in Convex. It's your evidence for everything below.

- **Join window:** room opens 10 min before start.
- **Student late:** teacher waits; the lesson still ends at the scheduled time (italki: teacher waits until the end of the slot, no make-up time owed).
- **Student no-show:** if the student hasn't joined after **15 min**, the teacher can mark "student absent" and leave. Teacher is paid (italki, Preply).
- **Teacher no-show:** if the teacher hasn't joined after 15 min, the student can leave and the lesson is reported "teacher absent". Full refund; teacher reliability metric drops (Preply: student waits ~15–20 min, then reports).
- **Technical problems:** either side can report; the attendance log shows how long both were connected. Options: reschedule at no cost, partial refund, or full refund (decided in the dispute flow).
- Suggested: auto-detect "both connected for at least X% of the slot" as a **verified lesson**.

## 6. After the lesson

- Recording finalizes and uploads (doc 03), with its own deadline.
- Teacher writes **lesson notes / homework** (optional): what was covered, new vocabulary, next steps. Student sees them on the lesson page. (Preply has shared notes, homework and next-lesson objectives plus a private tutor tab.)
- Student is prompted to **confirm and rate** the lesson.

## 7. Confirmation and escrow release

- **Student confirms** → escrow released immediately.
- **Auto-confirm**: italki 72 h after the lesson. Preply auto-confirms **15 min after the end** if both joined its classroom, 72 h otherwise.
- **Proposal:** verified lesson (attendance log shows both joined) → auto-confirm 24 h after the end; not verified → 72 h. Opening an issue pauses auto-confirm.
- Optional rule tying the recording requirement in: escrow isn't released until the recording is uploaded, or until the upload deadline passes (then admin review). Decided in ../decisions.md.

## 8. Issues and disputes

italki's "Lesson incomplete" flow is a good template:

1. **Either side** opens an issue within **72 h** of the lesson, choosing a reason (teacher absent, student absent, technical problem, lesson was shorter, other), a proposed solution (full refund, partial refund, reschedule, pay teacher) and optional evidence.
2. The other side has **3 days** to accept or counter.
3. No answer or no agreement → **admin decides**, using the attendance log and recording. Decision is final.
4. Auto-confirm is paused while the issue is open.

In v1 the "admin" is you, with a simple admin page listing open disputes, attendance, and a button per outcome (each outcome is a ledger transaction).

## 9. Reviews

- Prompt after every lesson for a **private** 1–5 rating (feeds teacher quality; Cambly shows % of last 200 lessons rated 4–5).
- Allow a **public written review** per teacher (one per student, editable), after a minimum number of lessons (Preply invites after the 3rd lesson).
- Moderation: no contact details, links or names; admin can hide.
- Teacher reply to public reviews: decide (not verified on the platforms).

## 10. Teacher reliability metrics

Shown on the profile and used for search ranking:

- Attendance rate, cancellation rate, response time, number of lessons and students, average rating.
- Preply's Tutoring Standards (from Oct 2025): over a rolling 90 days, tutors with more than 5 bookings must keep fewer than 5 absences, short-notice reschedule rate under 40%, cancellation rate under 20%, or they are **hidden from search** (not banned) until the numbers recover.
- Add for this app: **recording upload rate** (on-time uploads / lessons).

## Lesson state machine

One `status` field drives what each user can do and which money event is allowed:

```
requested ──accept──▶ confirmed ──start──▶ in_progress ──end──▶ awaiting_confirmation ──confirm/auto──▶ completed
    │                    │   ▲                    │                       │
 decline/expire     cancel│   │reschedule        no-show            open issue
    ▼                    ▼   │                    ▼                       ▼
 refunded           cancelled_*               no_show_student/        disputed ──admin──▶ resolved_*
                                              no_show_teacher
```

Separate field for the recording: `none → recording → uploading → ready | missing → expired`.
