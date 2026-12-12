# 08. Platform features checklist

> Research note from December 2026. Decisions are in [../decisions.md](../decisions.md) and the build plan in [../plan/](../plan/); where they differ from this note, the plan wins.

What a peer-to-peer tutoring marketplace usually includes, kept to what fits this app. Marked **v1** (needed to run real lessons end to end with simulated money) or **later**. Sources for platform behaviour are in [doc 09](09-platform-research.md).

## Accounts and roles

| Feature | Notes | When |
|---|---|---|
| Sign up as student or teacher (Clerk) | One account can be both? Decide. italki has one teacher account per person | v1 |
| Admin role | You, for approvals, disputes, refunds, hiding reviews | v1 |
| Age rule | italki: account holders 18+, parents hold accounts for children. Verbling: 13+ with supervision. Pick 18+ for v1 to avoid child-safety and consent complexity | v1 |
| Time zone and language preferences | Detected, editable | v1 |

## Teacher onboarding and vetting

| Feature | Notes | When |
|---|---|---|
| Application form | Languages taught (native/C2), languages spoken, photo, intro text (italki: 60–200 words), intro video (italki/Cambly: 1–3 min) | v1 |
| Teacher type | italki: Professional (credentials) vs Community Tutor (conversation). Useful for pricing ranges and filters | v1 or later |
| Tech check | Desktop app device + network test as part of approval | v1 |
| Admin approval queue | Preply reviews within 5 business days | v1 |
| ID verification, credentials upload | Needed once real money flows | later |
| Profile: rates per duration, trial price, specialties (conversation, business, exam prep, kids), availability | | v1 |

## Discovery

| Feature | Notes | When |
|---|---|---|
| Teacher search by language | | v1 |
| Filters: price, availability ("starts soon", time of day), teacher type, specialty, speaks also | italki has "starts soon" | v1 (basic), later (all) |
| Teacher profile page: video, about, reviews, stats, calendar | | v1 |
| Favourites | Cambly has a favourites list | later |
| Ranking | New-teacher boost (Verbling), reliability and rating (Preply) | later |

## Booking and lessons

Covered in [doc 07](07-lesson-lifecycle.md): availability, request/accept, reminders, cancel/reschedule, no-show, confirmation, disputes. All v1.

| Extra | When |
|---|---|
| ICS file in emails | v1 |
| Google Calendar sync | later |
| Recurring weekly lessons / subscriptions (Preply) | later |
| Group classes (italki charges 30% commission on them) | later; needs a different media architecture (mesh or SFU) beyond 1-on-1 P2P |

## Classroom (desktop studio + student web room)

| Feature | When |
|---|---|
| Video/audio, program feed, slides, annotation, screen share | v1 |
| In-lesson text chat (data channel), saved with the lesson | v1 |
| Student can annotate on slides | v1, behind the teacher's "Let student draw" switch (decision S1) |
| Shared lesson notes + homework (Preply has shared notes, homework, next-lesson goals, plus a private tutor tab) | v1 (simple text) |
| Vocabulary list per lesson / flashcards (Preply has flashcards) | later |
| Slide library for teachers (PDF upload, reuse across lessons) | v1 |
| Transcripts / AI summaries (italki and Preply do this from audio, with consent; local whisper.cpp in the desktop app would avoid API cost) | later |

## Recordings

| Feature | When |
|---|---|
| Recording, upload deadline, playback, download (docs 03 and 05) | v1 |
| Retention policy and automatic deletion | v1 (decide the period) |
| Watermark | later |

## Messaging

| Feature | Notes | When |
|---|---|---|
| Student ↔ teacher messages (Convex realtime) | Before booking (questions) and after | v1 |
| Block contact details before the first paid lesson | Preply blocks phone, email, Skype, social handles and links in messages before the first lesson is paid; warning then deactivation | v1 (simple regex) |
| Off-platform rule in terms | italki: teacher who takes payment outside owes the commission; Verbling: all lessons must happen on the platform | v1 (terms) |
| Attachments in messages | | later |
| Block / report user | Preply has a block button and harassment policy | v1 |

## Money (doc 06)

| Feature | When |
|---|---|
| Student wallet, simulated top-up, escrow, trial/single/package, commission, teacher wallet, simulated payout | v1 |
| Transaction history for both sides | v1 |
| Package expiry and reminders | v1 if packages are in v1 |
| Gift cards, referral credits | later |
| Real payments and payouts | later |

## Notifications

| Channel | Events |
|---|---|
| Email (Resend) | Booking requested/accepted/declined/expired, reminders, cancellations, recording ready, upload overdue, issue opened/resolved, payout |
| In-app (web) | Same, plus messages |
| Desktop tray | Next lesson, upload progress, upload overdue |
| Push to phone | later |

## Trust, safety and legal

| Feature | Notes | When |
|---|---|---|
| Terms of service and privacy notice | Include recording, retention, off-platform rules | v1 (before real users) |
| Recording notice and consent | italki and Preply record **audio only, with both sides opting in**; Cambly records video and lets students download. Recording every lesson by default needs a clear notice and lawful basis | v1 |
| KVKK (Türkiye) | Notice (aydınlatma) required; consent must be free (making it a condition of attending can make it invalid); storing on foreign cloud (R2) is a cross-border transfer, which since June 2024 relies on standard contracts notified to the Authority within 5 business days. Get a lawyer before launch | before real users |
| GDPR (EU students/teachers) | Legal basis, notice, retention, access and deletion rights | before real users |
| Report content / users, admin moderation | | v1 |
| Data export and account deletion | | later (required under GDPR/KVKK once live) |

## Admin panel (v1, minimal)

- Teacher applications: approve / reject with reason.
- Lessons: search, view attendance log and recording status.
- Disputes: list, evidence, decide (each outcome creates ledger transactions).
- Ledger: view any account's entries; manual adjustment with reason.
- Users: suspend, hide from search.
- Simulated payouts: mark paid.
