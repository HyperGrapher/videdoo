# 02. Data model (Convex)

All times are stored as UTC epoch milliseconds (`number`). Money is stored as **integer credit cents** (`1 credit = 100`). IDs are Convex `Id<"table">`. Indexes are listed per table; add more when a query needs them.

## Users and teachers

**users**
- `clerkId` (string), `email`, `displayName`, `avatarKey?` (R2 key), `theme?` (`light` | `dark` | `system`, web only; decision U1)
- `roles`: array of `"student" | "teacher" | "admin"` (one account can be both student and teacher)
- `uiLanguage`: `"tr" | "en"`, `timeZone` (IANA, e.g. `Europe/Istanbul`), `displayCurrency`: `"EUR" | "USD" | "TRY"`
- `birthDateConfirmed18`: boolean (sign-up checkbox; adults only)
- `learning`: `{ language, level: "A1" | "A2" | "B1" | "B2" | "C1" | "C2" | "unsure", goals?: string }[]` (learning profile, decision G4; shown to the student's teachers)
- `calendarFeedToken`: string (random, 32+ bytes, reset by the user; decision G3)
- `emailNotifications?`: boolean (false turns e-mails off; missing means on)
- `status`: `"active" | "suspended"`
- `createdAt`
- Indexes: `by_clerkId`, `by_email`, `by_calendarFeedToken`

**teacherApplications**
- `userId`, `type`: `"professional" | "community"`
- `teachingLanguages`: `{ code, level: "native" | "C2" }[]`, `spokenLanguages`: `{ code, level }[]`
- `headline` (10–100 characters), `about` (60–200 words), `introVideoKey` (R2), `photoKey`, `credentialKeys` (R2, professional only, 1–5)
- Every field except `userId`, `status` and the timestamps is optional while the application is a draft; `submit` checks them all again on the server. Keys must start with `teacher-applications/<userId>/<purpose>/`.
- `specialties`: `("conversation" | "business" | "exam" | "grammar" | "beginners")[]`
- `techCheck`: `{ passedAt, uploadMbps, turnOk }?` (filled by the desktop app)
- `status`: `"draft" | "submitted" | "approved" | "rejected"`, `reviewNote?`, `reviewedBy?`, `submittedAt?`, `reviewedAt?`
- Indexes: `by_user`, `by_status` (`status`, `submittedAt`)

**teacherProfiles** (created on approval)
- `userId`, `type`, `teachingLanguages`, `spokenLanguages`, `headline`, `about`, `introVideoKey`, `photoKey`, `specialties`
- `timeZone`, `minNoticeMinutes` (15–1440, default 120), `bufferMinutes` (default 10), `instantBooking` (bool, default false)
- `prices`: `{ trial25?, trial50?, lesson25?, lesson50? }` in credit cents (within limits in config)
- `packageDiscounts`: `{ pack5?: pct, pack10?: pct, pack15?: pct, pack20?: pct }` (teacher sets discounts; whole percent, at most `maxPackageDiscountPct` from the settings document, default 30). The keys are words, not numbers, because Convex object keys cannot start with a digit.
- `offersTrial`: bool
- `visible`: bool (false when hidden by admin or reliability rules)
- `listed`: bool, derived: `visible` and at least one regular lesson price (`lesson25` or `lesson50`). Only listed profiles appear in search and can be opened by anyone. Approval creates the profile unlisted with no prices; the teacher sets prices at `/teach/pricing`.
- `searchText`: `headline` + `about`, the field the search index reads.
- `stats` (denormalized, updated by jobs): `{ lessonsTaught, students, ratingAvg, ratingCount, attendanceRate, cancellationRate, onTimeUploadRate, responseMinutesMedian }`
- `registeredAt` (for commission campaigns)
- Indexes: `by_user`, `by_listed` (`listed`, `registeredAt`), search index `search_text` on `searchText` filtered by `listed`. Language, type, specialty, spoken language and price filters run in memory on the result (about 50 teachers at launch).

**auditLog**
- `actorId`, `action` (for example `teacherApplication.approve`), `target`, `data`, `createdAt`. Index `by_createdAt`. Written by admin actions.

## Availability

**availabilityRules**: `teacherId` (the teacher's user id, as in lessons and packages), `weekday` (0–6, teacher's zone), `startMinute`, `endMinute` (minutes from midnight local). Index `by_teacher`.

**availabilityExceptions**: `teacherId`, `startsAt`, `endsAt`, `kind`: `"unavailable" | "extra"`. Index `by_teacher_startsAt`.

Free slots are computed (not stored): expand rules in the teacher's zone for the requested range, add extras, remove exceptions, existing lessons (+ buffer) and anything inside `minNoticeMinutes`.

## Lessons

**lessons**
- `teacherId`, `studentId`, `teacherProfileId`
- `kind`: `"trial" | "single" | "package"`, `packageId?`
- `durationMin`: `25 | 50`, `startsAt`, `endsAt`
- `priceCents` (gross, snapshotted), `commissionRateBp` (basis points, snapshotted at booking), `campaignId?`
- `status`: see [03](03-lesson-lifecycle.md) state machine (a declined or expired request is `declined` or `expired`, refunded in the same mutation)
- `requestNote?` (student's note with the booking, contact filter applied; decision G4), `learningSnapshot?` (the student's learning entry for the lesson's language at booking)
- `language`, `proposal?` (`by`, `startsAt`, `endsAt`, `createdAt`, `expiresAt`: one pending change of time)
- `requestExpiresAt?`, `acceptedAt?`, `cancelledAt?`, `cancelReason?`, `cancelledBy?`
- `revision?` (goes up when the lesson is accepted, rescheduled or ended; the calendar feed's `SEQUENCE`)
- `endedAt?` (when the room closed: end + grace at most; decision G1)
- `attendance?`: `{ teacher: { joinedAt?, connectedMs, segmentStart?, lastPingAt? }, student: { … }, bothConnectedMs }` (`segmentStart` and `lastPingAt` are the working state of the ping folding, cleared when the room closes; M6)
- `verified`: bool (both connected for at least the configured share of the slot)
- `confirmedAt?`, `autoConfirmAt?`, `escrowReleasedAt?`
- `recordingId?`, `notesDocId` (prosemirror-sync document id)
- `issueId?`
- Indexes: `by_teacher_startsAt`, `by_student_startsAt`, `by_status_endsAt` (the room-closing sweep), `by_status_requestExpiresAt`, `by_package`. (`by_status_autoConfirmAt` comes with auto-confirm.)

**packages**
- `studentId`, `teacherId`, `durationMin`, `size` (5/10/15/20), `unitPriceCents` (after discount), `singlePriceCents` (for expiry re-pricing), `commissionRateBp`, `campaignId?`
- `lessonsUsed`, `purchasedAt`, `expiresAt` (purchasedAt + 6 months), `extendedUntil?`, `status`: `"active" | "used" | "expired"`
- Indexes: `by_student`, `by_teacher`, `by_status_expiresAt`

**attendanceEvents**: `lessonId`, `userId`, `type`: `"join" | "leave" | "ice_connected" | "ice_disconnected" | "audio_only_on" | "audio_only_off" | "rejoin"`, `at`. Index `by_lesson` (`lessonId`, `at`). Used to compute `attendance` and as dispute evidence.

## Call signaling

**signals**: `lessonId`, `fromUserId`, `toUserId`, `peer`: `"main" | "tablet"`, `type`: `"offer" | "answer" | "candidate" | "bye" | "ready"` (`ready`: the student says it is here, see [05](05-call-and-studio.md#as-built-m6)), `payload` (string: JSON with the sender's session id `s`, the session it is meant for `t`, and the data `d`), `createdAt`. Indexes `by_lesson_to_createdAt` (`lessonId`, `toUserId`, `createdAt`) and `by_createdAt` (for the cleanup). Deleted by a cron after 1 hour.

## Recordings

**recordings**
- `lessonId`, `teacherId`, `studentId`
- `status`: `"pending" | "uploading" | "ready" | "missed" | "deleted"`
- `startedAt?` (wall-clock time of the first recorded frame, sent by the studio; turns chat times into video offsets, decision G5)
- `dueAt` (lesson end + 24 h), `uploadId?`, `r2Key?`, `partSizeBytes?`, `bytesTotal?`, `bytesUploaded?`, `durationSec?`
- `uploadedAt?`, `expiresAt?` (uploadedAt + 7 days), `deletedBy?` (`"student" | "expiry"`), `deletedAt?`, `deleteRequestedAt?` (the student asked; the file goes after the issue window)
- `late`: bool (uploaded after `dueAt`)
- M11 also keeps `remindedAt12?`, `remindedAt2?` (when the 12 h and 2 h reminders went out) and `missedAt?`.
- Indexes: `by_lesson`, `by_status_dueAt`, `by_status_expiresAt`, `by_status_deleteRequestedAt`, `by_teacher_status`. (M10 creates the table and the row, with `startedAt` and `dueAt`, when the studio writes its first frame; the upload fields come with M11 and the delete fields and indexes with M12.)

## Money

See [04](04-credits-and-ledger.md).

**ledgerAccounts**: `key` (e.g. `student:<id>:wallet`), `ownerId?`, `kind`, `balanceCents` (cached), `updatedAt`. Index `by_key`, `by_owner`.

**ledgerTransactions**: `type`, `idempotencyKey` (unique), `lessonId?`, `packageId?`, `payoutId?`, `actorId?`, `reason?`, `externalRef?`, `createdAt`. Index `by_idempotencyKey`, `by_lesson`. (M2 has `type`, `idempotencyKey`, `actorId?`, `reason?`, `externalRef?`, `createdAt`; the lesson, package and payout references and `by_lesson` come with those tables.)

**ledgerEntries**: `transactionId`, `accountKey`, `amountCents` (+/-), `createdAt`. Index `by_account_createdAt`, `by_transaction`.

**payouts**: `teacherId`, `amountCents`, `method` (`"simulated"`), `status`: `"requested" | "paid" | "rejected"`, `requestKey` (one per attempt, makes a retry safe), `requestedAt`, `paidAt?`, `paidBy?`, `externalRef?` (the bank reference), `rejectedAt?`, `rejectedBy?`, `rejectReason?`. Index `by_status_requestedAt`, `by_teacher_requestedAt`. `ledgerTransactions.payoutId?` (index `by_payout`) links the transactions of a payout.

**commissionCampaigns**: `name`, `startsAt`, `endsAt`, `eligibility`: `{ teacherRegisteredWithinDays?: number, studentRegisteredWithinDays?: number }` (at least one set; when both are set, both must match), `rates`: `{ trial, single, pack5, pack10, pack15, pack20 }` (basis points), `active`. Index `by_active_startsAt`.

**settings** (single document, key `"global"`): default commission rates, price limits, policy numbers (windows, waits), currency rates, recording bitrate, retention days, payout minimum. Edited by admin; read through a cached query. All values in [03](03-lesson-lifecycle.md) and [04](04-credits-and-ledger.md) come from here, with defaults in `packages/shared`.

## Messaging, reviews, disputes

**conversations**: `studentId`, `teacherId`, `lastMessageAt`, `firstPaidLessonAt?` (unlocks contact details), `createdAt`. Index `by_student` (`studentId`, `lastMessageAt`), `by_teacher`, `by_pair`.

**messages**: `conversationId`, `senderId`, `body`, `blockedContent`: bool (body had contact details removed), `createdAt`, `readAt?`. Index `by_conversation_createdAt`.

**lessonRatings** (private): `lessonId`, `studentId`, `teacherId`, `stars` (1–5), `tags?`, `createdAt`. Index `by_teacher_createdAt`.

**reviews** (public, one per student per teacher, after 3 completed lessons): `teacherId`, `studentId`, `body`, `stars`, `status`: `"visible" | "hidden"`, `createdAt`, `updatedAt`. Index `by_teacher_status`, `by_pair`.

**issues**: `lessonId`, `openedBy`, `reason`: `"teacher_absent" | "student_absent" | "technical" | "shorter" | "other"`, `proposal`: `"full_refund" | "partial_refund" | "reschedule" | "pay_teacher"`, `partialPct?`, `note`, `status`: `"open" | "accepted" | "countered" | "escalated" | "resolved"`, `respondBy` (opened + 3 days), `resolution?`, `resolvedBy?`, `createdAt`. Index `by_status_respondBy`, `by_lesson`.

*As built (M13):* `lessonRatings` has no `tags`. `reviews` also has `blockedContent` and `hiddenBy`. `issues` has `proposedBy`, `rescheduleStartsAt?`, `history[]` (earlier proposals) and `resolution?` `{proposal, partialPct?, rescheduleStartsAt?, by: "agreement" | "admin", decidedBy?, note?, at}`; its status is `"open" | "countered" | "escalated" | "resolved"` (an accepted issue is resolved at once), index `by_status_respondBy` and `by_lesson`. `lessons` gained `completedAt`, `completedBy`, `teacherAbsent`, `teacherShortReschedules`; `teacherProfiles` gained `hiddenByReliability` and `reliability` (the last check's numbers).

**reports** (abuse): `reporterId`, `targetUserId`, `context` (`message` / `review` / `lesson`), `contextId`, `note`, `status`. Index `by_status`.

## Content

**slideDecks**: `teacherId`, `title`, `kind`: `pdf` | `image`, `key` (R2), `contentType`, `size`, `pageCount`, `createdAt`. Index `by_teacher_createdAt`. Boards (blank, lined, squared) are not stored: a board is the deck id `board:<kind>` and a page count in the data channel (saved boards are later, decision L4).

**lessonChat**: `lessonId`, `authorId`, `clientId` (the data-channel `id`, for de-duplication), `text`, `blockedContent`: bool, `at`. Indexes `by_lesson_at`, `by_lesson_client`. The player turns `at − recordings.startedAt` into a jump link (decision G5).

**notebooks**: `teacherId`, `studentId`, `docId` (prosemirror-sync document id), `createdAt`, `updatedAt`. Index `by_pair`, `by_student`, `by_teacher`.

**notifications**: `userId`, `kind`, `lessonId?`, `packageId?`, `conversationId?`, `data?` (`name?`, `startsAt?`, `days?`, `minutesBefore?`), `readAt?`, `createdAt`. Index `by_user_createdAt`. The bell reads them; most kinds also send an e-mail (`emails.sendNotification`, M5).

**blocks**: `blockerId`, `blockedId`, `createdAt`. Index `by_blocker_blocked`, `by_blocked`. **reports** also has `resolvedBy?`, `resolvedAt?` (`status`: `open` / `actioned` / `dismissed`).

**auditLog**: `actorId`, `action`, `target`, `data`, `createdAt` (admin actions and money adjustments).

## Scheduled jobs (Convex crons and scheduled functions)

| Job | When | Does |
|---|---|---|
| Expire booking requests | scheduled at `requestExpiresAt` | `requested` → `expired`, refund escrow, count against teacher response |
| Reminders | scheduled at start − 24 h, − 1 h, − 10 min | email + in-app |
| Mark no-show | scheduled at start + 15 min | if one side never joined, allow the other to mark absent (doc 03) |
| Auto-confirm | scheduled at `autoConfirmAt` | release escrow unless an issue is open |
| Recording deadline | scheduled at `dueAt` | if not `ready`: `missed`, apply 5% penalty from the holdback, metric |
| Recording expiry | every hour | delete R2 objects past `expiresAt` (R2 lifecycle rule as a safety net) |
| Issue timeout | scheduled at `respondBy` | escalate to admin |
| Package expiry | daily | reminders at −30/−7 days; expire and re-price |
| Teacher stats + visibility | daily | rolling 90-day metrics, hide/unhide from search |
| Clean signals | every 10 min | delete signals older than 1 h |
