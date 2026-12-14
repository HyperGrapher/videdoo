import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
import {
  bookingKindValidator,
  commissionRatesValidator,
  lessonStatusValidator,
  notificationKindValidator,
  packageStatusValidator,
  displayCurrencyValidator,
  applicationStatusValidator,
  learnableLanguageValidator,
  learningEntryValidator,
  ledgerAccountKindValidator,
  ledgerTransactionTypeValidator,
  lessonPricesValidator,
  packageDiscountsValidator,
  roleValidator,
  settingsValuesValidator,
  specialtyValidator,
  spokenLanguageValidator,
  teacherTypeValidator,
  teachingLanguageValidator,
  themeValidator,
  uiLanguageValidator,
  userStatusValidator,
  reportContextValidator,
  reportStatusValidator,
  attendanceEventTypeValidator,
  attendanceValidator,
  signalTypeValidator,
  issueProposalValidator,
  issueReasonValidator,
  issueStatusValidator,
} from './lib/validators';

// Tables are added milestone by milestone; see docs/plan/02-data-model.md.
export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    email: v.string(),
    displayName: v.string(),
    avatarKey: v.optional(v.string()),
    /** Web theme choice, saved on the account once signed in (decision U1). */
    theme: v.optional(themeValidator),
    roles: v.array(roleValidator),
    uiLanguage: uiLanguageValidator,
    /** IANA zone, e.g. "Europe/Istanbul". */
    timeZone: v.string(),
    displayCurrency: displayCurrencyValidator,
    /** The sign-up checkbox: adults only (decision 3). */
    birthDateConfirmed18: v.boolean(),
    /** Learning profile (decision G4); shown to the student's teachers. */
    learning: v.array(learningEntryValidator),
    /** Random secret for the private calendar feed URL (decision G3). */
    calendarFeedToken: v.string(),
    /** False turns the e-mails off; in-app notifications stay. Missing means on. */
    emailNotifications: v.optional(v.boolean()),
    status: userStatusValidator,
    createdAt: v.number(),
  })
    .index('by_clerkId', ['clerkId'])
    .index('by_email', ['email'])
    .index('by_calendarFeedToken', ['calendarFeedToken']),

  /** Single document with key "global": admin overrides of the policy numbers (plan/02). */
  settings: defineTable({
    key: v.literal('global'),
    values: settingsValuesValidator,
    updatedAt: v.number(),
    updatedBy: v.optional(v.id('users')),
  }).index('by_key', ['key']),

  // Ledger (plan/04). Balances are cached here and changed only by lib/ledger.ts postTransaction.
  // lessonId, packageId and payoutId are added with their own tables in later milestones.
  ledgerAccounts: defineTable({
    /** e.g. `student:<userId>:wallet`; see accountKeys in packages/shared. */
    key: v.string(),
    ownerId: v.optional(v.id('users')),
    kind: ledgerAccountKindValidator,
    balanceCents: v.number(),
    updatedAt: v.number(),
  })
    .index('by_key', ['key'])
    .index('by_owner', ['ownerId']),

  ledgerTransactions: defineTable({
    type: ledgerTransactionTypeValidator,
    /** Unique: posting the same key again returns the first transaction. */
    idempotencyKey: v.string(),
    actorId: v.optional(v.id('users')),
    lessonId: v.optional(v.id('lessons')),
    packageId: v.optional(v.id('packages')),
    payoutId: v.optional(v.id('payouts')),
    reason: v.optional(v.string()),
    /** Id at the outside provider (later payments and payouts). */
    externalRef: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('by_idempotencyKey', ['idempotencyKey'])
    .index('by_lesson', ['lessonId'])
    .index('by_package', ['packageId'])
    .index('by_payout', ['payoutId']),

  /** A teacher's request to cash out (plan/04 "Payouts"); the credits sit in `payout:<id>` meanwhile. */
  payouts: defineTable({
    teacherId: v.id('users'),
    amountCents: v.number(),
    method: v.literal('simulated'),
    status: v.union(v.literal('requested'), v.literal('paid'), v.literal('rejected')),
    /** The browser's own key for this request, so a double click makes one payout. */
    requestKey: v.string(),
    requestedAt: v.number(),
    paidAt: v.optional(v.number()),
    paidBy: v.optional(v.id('users')),
    /** The outside reference of a real payout later; free text in the simulation. */
    externalRef: v.optional(v.string()),
    rejectedAt: v.optional(v.number()),
    rejectedBy: v.optional(v.id('users')),
    rejectReason: v.optional(v.string()),
  })
    .index('by_status_requestedAt', ['status', 'requestedAt'])
    .index('by_teacher_requestedAt', ['teacherId', 'requestedAt']),

  ledgerEntries: defineTable({
    transactionId: v.id('ledgerTransactions'),
    accountKey: v.string(),
    /** Positive adds to the account, negative takes from it. The entries of a transaction sum to 0. */
    amountCents: v.number(),
    createdAt: v.number(),
  })
    .index('by_account_createdAt', ['accountKey', 'createdAt'])
    .index('by_transaction', ['transactionId']),

  // Teachers (plan/02). Files are R2 object keys; the bucket stays private (plan/01).
  // One row per signed upload URL we issued: caps uploads per user and lets a daily job delete
  // files that were never attached to an application.
  uploads: defineTable({
    userId: v.id('users'),
    key: v.string(),
    purpose: v.union(
      v.literal('photo'),
      v.literal('introVideo'),
      v.literal('credential'),
      v.literal('slideDeck'),
    ),
    createdAt: v.number(),
    attachedAt: v.optional(v.number()),
  })
    .index('by_user_createdAt', ['userId', 'createdAt'])
    .index('by_key', ['key'])
    .index('by_attached_createdAt', ['attachedAt', 'createdAt']),

  // The teacher's slide library (plan/05 "Slides"): one row per uploaded PDF or image.
  slideDecks: defineTable({
    teacherId: v.id('users'),
    title: v.string(),
    kind: v.union(v.literal('pdf'), v.literal('image')),
    key: v.string(),
    contentType: v.string(),
    size: v.number(),
    pageCount: v.number(),
    createdAt: v.number(),
  }).index('by_teacher_createdAt', ['teacherId', 'createdAt']),

  // Lesson chat (decision L3): saved by the sender, so it survives a dropped call.
  lessonChat: defineTable({
    lessonId: v.id('lessons'),
    authorId: v.id('users'),
    /** The sender's message id: a retry never saves it twice. */
    clientId: v.string(),
    text: v.string(),
    blockedContent: v.boolean(),
    at: v.number(),
  })
    .index('by_lesson_at', ['lessonId', 'at'])
    .index('by_lesson_client', ['lessonId', 'clientId']),

  // After the lesson (M13, plan/02 "Messaging, reviews, disputes").
  /** A student's private 1 to 5 rating of one lesson. */
  lessonRatings: defineTable({
    lessonId: v.id('lessons'),
    studentId: v.id('users'),
    teacherId: v.id('users'),
    stars: v.number(),
    createdAt: v.number(),
  })
    .index('by_lesson', ['lessonId'])
    .index('by_teacher_createdAt', ['teacherId', 'createdAt']),

  /** The public review: one per student per teacher, after enough completed lessons. */
  reviews: defineTable({
    teacherId: v.id('users'),
    studentId: v.id('users'),
    stars: v.number(),
    body: v.string(),
    /** The text had contact details or links removed. */
    blockedContent: v.boolean(),
    status: v.union(v.literal('visible'), v.literal('hidden')),
    hiddenBy: v.optional(v.id('users')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_teacher_status', ['teacherId', 'status', 'createdAt'])
    .index('by_pair', ['studentId', 'teacherId'])
    .index('by_createdAt', ['createdAt']),

  /** A problem with a lesson, opened before it confirms (plan/03 "Issues (disputes)"). */
  issues: defineTable({
    lessonId: v.id('lessons'),
    openedBy: v.id('users'),
    reason: issueReasonValidator,
    /** The current proposal and who made it; the other side answers it. */
    proposal: issueProposalValidator,
    proposedBy: v.union(v.literal('student'), v.literal('teacher')),
    partialPct: v.optional(v.number()),
    /** For a `reschedule`: the new start (UTC ms). */
    rescheduleStartsAt: v.optional(v.number()),
    note: v.string(),
    status: issueStatusValidator,
    /** Three days after the latest proposal; then an admin decides. */
    respondBy: v.number(),
    /** Earlier proposals, oldest first, for the admin and the two people. */
    history: v.array(
      v.object({
        by: v.union(v.literal('student'), v.literal('teacher')),
        proposal: issueProposalValidator,
        partialPct: v.optional(v.number()),
        rescheduleStartsAt: v.optional(v.number()),
        note: v.string(),
        at: v.number(),
      }),
    ),
    resolution: v.optional(
      v.object({
        proposal: issueProposalValidator,
        partialPct: v.optional(v.number()),
        rescheduleStartsAt: v.optional(v.number()),
        by: v.union(v.literal('agreement'), v.literal('admin')),
        decidedBy: v.optional(v.id('users')),
        note: v.optional(v.string()),
        at: v.number(),
      }),
    ),
    createdAt: v.number(),
  })
    .index('by_lesson', ['lessonId'])
    .index('by_status_respondBy', ['status', 'respondBy']),

  teacherApplications: defineTable({
    userId: v.id('users'),
    type: v.optional(teacherTypeValidator),
    teachingLanguages: v.optional(v.array(teachingLanguageValidator)),
    spokenLanguages: v.optional(v.array(spokenLanguageValidator)),
    headline: v.optional(v.string()),
    about: v.optional(v.string()),
    specialties: v.optional(v.array(specialtyValidator)),
    photoKey: v.optional(v.string()),
    introVideoKey: v.optional(v.string()),
    /** Professional teachers only; the admin checks them by hand (decision A6). */
    credentialKeys: v.optional(v.array(v.string())),
    /** Filled by the desktop app's tech check (a later milestone). */
    techCheck: v.optional(
      v.object({ passedAt: v.number(), uploadMbps: v.number(), turnOk: v.boolean() }),
    ),
    status: applicationStatusValidator,
    reviewNote: v.optional(v.string()),
    reviewedBy: v.optional(v.id('users')),
    submittedAt: v.optional(v.number()),
    reviewedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_status', ['status', 'submittedAt']),

  /** Created when the admin approves an application. */
  teacherProfiles: defineTable({
    userId: v.id('users'),
    type: teacherTypeValidator,
    teachingLanguages: v.array(teachingLanguageValidator),
    spokenLanguages: v.array(spokenLanguageValidator),
    headline: v.string(),
    about: v.string(),
    /** headline + about, for the text search. */
    searchText: v.string(),
    introVideoKey: v.string(),
    photoKey: v.string(),
    specialties: v.array(specialtyValidator),
    timeZone: v.string(),
    minNoticeMinutes: v.number(),
    bufferMinutes: v.number(),
    instantBooking: v.boolean(),
    prices: lessonPricesValidator,
    packageDiscounts: packageDiscountsValidator,
    offersTrial: v.boolean(),
    /** False when hidden by the admin or by the reliability rules. */
    visible: v.boolean(),
    /** Hidden from search by the daily reliability check; existing students can still book (M13). */
    hiddenByReliability: v.optional(v.boolean()),
    reliability: v.optional(
      v.object({
        checkedAt: v.number(),
        bookings: v.number(),
        absences: v.number(),
        cancellations: v.number(),
        shortReschedules: v.number(),
        failing: v.array(v.string()),
      }),
    ),
    /** visible and at least one regular lesson price set: only these appear in search. */
    listed: v.boolean(),
    stats: v.object({
      lessonsTaught: v.number(),
      students: v.number(),
      ratingAvg: v.number(),
      ratingCount: v.number(),
      attendanceRate: v.number(),
      cancellationRate: v.number(),
      onTimeUploadRate: v.number(),
      responseMinutesMedian: v.number(),
    }),
    /** For the new-teacher commission campaigns. */
    registeredAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_listed', ['listed', 'registeredAt'])
    .searchIndex('search_text', { searchField: 'searchText', filterFields: ['listed'] }),

  // Availability (plan/02). teacherId is the teacher's user id; times are UTC ms, rules are in the
  // teacher's zone (teacherProfiles.timeZone).
  availabilityRules: defineTable({
    teacherId: v.id('users'),
    /** 0 = Sunday … 6 = Saturday. */
    weekday: v.number(),
    /** Minutes from local midnight. */
    startMinute: v.number(),
    endMinute: v.number(),
  }).index('by_teacher', ['teacherId']),

  availabilityExceptions: defineTable({
    teacherId: v.id('users'),
    startsAt: v.number(),
    endsAt: v.number(),
    kind: v.union(v.literal('unavailable'), v.literal('extra')),
  }).index('by_teacher_startsAt', ['teacherId', 'startsAt']),

  // Lessons and packages (plan/02, plan/03). Money moves only through lib/ledger.ts in the same
  // mutation that changes the status.
  lessons: defineTable({
    teacherId: v.id('users'),
    studentId: v.id('users'),
    teacherProfileId: v.id('teacherProfiles'),
    language: learnableLanguageValidator,
    kind: bookingKindValidator,
    packageId: v.optional(v.id('packages')),
    durationMin: v.number(),
    startsAt: v.number(),
    endsAt: v.number(),
    /** Gross price held in escrow, snapshotted at booking. */
    priceCents: v.number(),
    commissionRateBp: v.number(),
    campaignId: v.optional(v.id('commissionCampaigns')),
    status: lessonStatusValidator,
    /** The student's note with the booking, contact details removed (decision G4). */
    requestNote: v.optional(v.string()),
    learningSnapshot: v.optional(learningEntryValidator),
    requestExpiresAt: v.optional(v.number()),
    acceptedAt: v.optional(v.number()),
    cancelledAt: v.optional(v.number()),
    cancelledBy: v.optional(v.union(v.literal('student'), v.literal('teacher'))),
    cancelReason: v.optional(v.string()),
    /** A new time proposed by one side and waiting for the other (plan/03 "Reschedule"). */
    proposal: v.optional(
      v.object({
        by: v.union(v.literal('student'), v.literal('teacher')),
        startsAt: v.number(),
        endsAt: v.number(),
        createdAt: v.number(),
        expiresAt: v.number(),
      }),
    ),
    /** Goes up when the time or status changes, for the calendar feed's SEQUENCE (decision G3). */
    revision: v.optional(v.number()),
    /** When the room closed: the end plus the grace at most (decision G1). */
    endedAt: v.optional(v.number()),
    /**
     * Deprecated: attendance lives in `lessonAttendance` (a ping used to rewrite this row every
     * 30 seconds, which re-ran every query that reads the lesson). Only read as a fallback.
     */
    attendance: v.optional(attendanceValidator),
    /** Both sides were connected for the configured share of the slot. */
    verified: v.optional(v.boolean()),
    /** When the lesson confirms itself if the student does nothing (24 h verified, 72 h not). */
    autoConfirmAt: v.optional(v.number()),
    /** When the money was released (M13) and what released it. */
    completedAt: v.optional(v.number()),
    completedBy: v.optional(
      v.union(v.literal('student'), v.literal('auto'), v.literal('no_show'), v.literal('issue')),
    ),
    /** The teacher did not come (no-show or an issue that found so); counts in the reliability numbers. */
    teacherAbsent: v.optional(v.boolean()),
    /** Times the teacher moved this confirmed lesson to a new time less than 5 days before it (reliability). */
    teacherShortReschedules: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index('by_status_autoConfirmAt', ['status', 'autoConfirmAt'])
    .index('by_teacher_startsAt', ['teacherId', 'startsAt'])
    .index('by_status_endsAt', ['status', 'endsAt'])
    .index('by_student_startsAt', ['studentId', 'startsAt'])
    .index('by_student_teacher', ['studentId', 'teacherId'])
    .index('by_status_requestExpiresAt', ['status', 'requestExpiresAt'])
    .index('by_package', ['packageId']),

  packages: defineTable({
    studentId: v.id('users'),
    teacherId: v.id('users'),
    durationMin: v.number(),
    size: v.number(),
    /** What the student paid, after the discount. */
    totalPriceCents: v.number(),
    /** What is left in the package account (not in a lesson's escrow). */
    remainingCents: v.number(),
    /** totalPriceCents / size, rounded down; for display. Lessons take `packageLessonCents`. */
    unitPriceCents: v.number(),
    /** The teacher's single price at purchase, for re-pricing on expiry. */
    singlePriceCents: v.number(),
    commissionRateBp: v.number(),
    campaignId: v.optional(v.id('commissionCampaigns')),
    /** Lessons booked from the package and not given back. */
    lessonsUsed: v.number(),
    purchasedAt: v.number(),
    expiresAt: v.number(),
    extendedUntil: v.optional(v.number()),
    /** Days-before-expiry reminders already sent. */
    remindedDays: v.array(v.number()),
    status: packageStatusValidator,
  })
    .index('by_student', ['studentId'])
    .index('by_teacher', ['teacherId'])
    .index('by_status_expiresAt', ['status', 'expiresAt']),

  /** Created in the admin panel; the rate in force is snapshotted on each lesson and package. */
  commissionCampaigns: defineTable({
    name: v.string(),
    startsAt: v.number(),
    endsAt: v.number(),
    eligibility: v.object({
      teacherRegisteredWithinDays: v.optional(v.number()),
      studentRegisteredWithinDays: v.optional(v.number()),
    }),
    rates: commissionRatesValidator,
    active: v.boolean(),
    createdAt: v.number(),
  }).index('by_active_startsAt', ['active', 'startsAt']),

  // Messaging (plan/08). A conversation is one student and one teacher.
  conversations: defineTable({
    studentId: v.id('users'),
    teacherId: v.id('users'),
    lastMessageAt: v.number(),
    /** Set when the pair's first paid lesson is released; unlocks contact details. */
    firstPaidLessonAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index('by_student', ['studentId', 'lastMessageAt'])
    .index('by_teacher', ['teacherId', 'lastMessageAt'])
    .index('by_pair', ['studentId', 'teacherId'])
    .index('by_student_createdAt', ['studentId', 'createdAt']),

  // The call (plan/02 "Call signaling", plan/05). Signals are deleted after an hour by a cron.
  signals: defineTable({
    lessonId: v.id('lessons'),
    fromUserId: v.id('users'),
    toUserId: v.id('users'),
    peer: v.union(v.literal('main'), v.literal('tablet')),
    type: signalTypeValidator,
    payload: v.string(),
    createdAt: v.number(),
  })
    .index('by_lesson_to_createdAt', ['lessonId', 'toUserId', 'createdAt'])
    .index('by_createdAt', ['createdAt']),

  /** One row per tech check started in the desktop app, to cap them per person and day. */
  techChecks: defineTable({
    userId: v.id('users'),
    at: v.number(),
  }).index('by_user_at', ['userId', 'at']),

  /** One row per request for TURN credentials, to cap them per person and lesson. */
  turnRequests: defineTable({
    lessonId: v.id('lessons'),
    userId: v.id('users'),
    at: v.number(),
  }).index('by_lesson_user', ['lessonId', 'userId']),

  /** Who was connected and for how long, folded from the pings (plan/03). One row per lesson. */
  lessonAttendance: defineTable({
    lessonId: v.id('lessons'),
    state: attendanceValidator,
  }).index('by_lesson', ['lessonId']),

  attendanceEvents: defineTable({
    lessonId: v.id('lessons'),
    userId: v.id('users'),
    type: attendanceEventTypeValidator,
    at: v.number(),
  }).index('by_lesson', ['lessonId', 'at']),

  messages: defineTable({
    conversationId: v.id('conversations'),
    senderId: v.id('users'),
    body: v.string(),
    /** The text had contact details removed before it was saved. */
    blockedContent: v.boolean(),
    createdAt: v.number(),
    readAt: v.optional(v.number()),
  })
    .index('by_conversation_createdAt', ['conversationId', 'createdAt'])
    .index('by_sender_createdAt', ['senderId', 'createdAt']),

  /** `blockerId` does not want messages from `blockedId` (and cannot send to them either). */
  blocks: defineTable({
    blockerId: v.id('users'),
    blockedId: v.id('users'),
    createdAt: v.number(),
  })
    .index('by_blocker_blocked', ['blockerId', 'blockedId'])
    .index('by_blocked', ['blockedId']),

  reports: defineTable({
    reporterId: v.id('users'),
    targetUserId: v.id('users'),
    context: reportContextValidator,
    contextId: v.string(),
    note: v.string(),
    status: reportStatusValidator,
    createdAt: v.number(),
    resolvedBy: v.optional(v.id('users')),
    resolvedAt: v.optional(v.number()),
  })
    .index('by_status', ['status', 'createdAt'])
    .index('by_reporter_context', ['reporterId', 'contextId']),

  /** In-app notifications; e-mail is sent for most kinds by emails.sendNotification. */
  notifications: defineTable({
    userId: v.id('users'),
    kind: notificationKindValidator,
    lessonId: v.optional(v.id('lessons')),
    packageId: v.optional(v.id('packages')),
    conversationId: v.optional(v.id('conversations')),
    /** What the message needs to name: the other person, the lesson time, days left. */
    data: v.optional(
      v.object({
        name: v.optional(v.string()),
        startsAt: v.optional(v.number()),
        days: v.optional(v.number()),
        hours: v.optional(v.number()),
        minutesBefore: v.optional(v.number()),
      }),
    ),
    createdAt: v.number(),
    readAt: v.optional(v.number()),
  }).index('by_user_createdAt', ['userId', 'createdAt']),

  /** Admin actions and money adjustments (plan/08: every admin action writes a row). */
  /**
   * One-time codes that carry a web sign-in to the desktop app (plan/06 "Sign-in"). The code is
   * stored hashed and works once, for two minutes, together with the PKCE verifier of the app that
   * started the sign-in.
   */
  desktopLinks: defineTable({
    codeHash: v.string(),
    challenge: v.string(),
    userId: v.id('users'),
    expiresAt: v.number(),
  })
    .index('by_codeHash', ['codeHash'])
    .index('by_user', ['userId']),
  /** A signed-in desktop app. The refresh token is stored hashed; revoke a device by deleting its row. */
  desktopSessions: defineTable({
    userId: v.id('users'),
    tokenHash: v.string(),
    deviceName: v.string(),
    createdAt: v.number(),
    lastUsedAt: v.number(),
    expiresAt: v.number(),
  })
    .index('by_tokenHash', ['tokenHash'])
    .index('by_user', ['userId']),
  /**
   * The recording of one lesson (plan/07). M10 creates the row when the studio records its first
   * frame and stores `startedAt`; upload, deadline and playback fields come with M11 and M12.
   */
  recordings: defineTable({
    lessonId: v.id('lessons'),
    teacherId: v.id('users'),
    studentId: v.id('users'),
    status: v.union(
      v.literal('pending'),
      v.literal('uploading'),
      v.literal('ready'),
      v.literal('missed'),
      v.literal('deleted'),
    ),
    /** Wall-clock time of the first recorded frame; turns chat times into video offsets (G5). */
    startedAt: v.optional(v.number()),
    /** Lesson end + 24 h (plan/07); M11 sets it again when the lesson really ends. */
    dueAt: v.number(),
    late: v.boolean(),
    /** The R2 multipart upload (plan/07 "Upload"), set by `startUpload`. */
    uploadId: v.optional(v.string()),
    r2Key: v.optional(v.string()),
    partSizeBytes: v.optional(v.number()),
    bytesTotal: v.optional(v.number()),
    bytesUploaded: v.optional(v.number()),
    durationSec: v.optional(v.number()),
    uploadedAt: v.optional(v.number()),
    /** Upload + 7 days: when the file is deleted (M12). */
    expiresAt: v.optional(v.number()),
    /** When the "12 hours left" and "2 hours left" reminders went out. */
    remindedAt12: v.optional(v.number()),
    remindedAt2: v.optional(v.number()),
    /** When the deadline passed without a ready recording. */
    missedAt: v.optional(v.number()),
    /**
     * The student asked to delete the recording (M12). It disappears for both at once; the R2
     * object goes once the issue window has closed and no issue is open (decision A3).
     */
    deleteRequestedAt: v.optional(v.number()),
    /** Who or what removed the file: the student, or the 7-day retention. */
    deletedBy: v.optional(v.union(v.literal('student'), v.literal('expiry'))),
    deletedAt: v.optional(v.number()),
  })
    .index('by_lesson', ['lessonId'])
    .index('by_status_dueAt', ['status', 'dueAt'])
    .index('by_teacher_status', ['teacherId', 'status'])
    .index('by_teacher_status_dueAt', ['teacherId', 'status', 'dueAt'])
    .index('by_status_expiresAt', ['status', 'expiresAt'])
    .index('by_status_deleteRequestedAt', ['status', 'deleteRequestedAt']),
  auditLog: defineTable({
    actorId: v.id('users'),
    action: v.string(),
    /** e.g. `teacherApplications:<id>`. */
    target: v.string(),
    data: v.optional(v.any()),
    createdAt: v.number(),
  }).index('by_createdAt', ['createdAt']),
});
