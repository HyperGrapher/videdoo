import { v, type Infer } from 'convex/values';
import type {
  BookingKind,
  LessonStatus,
  NotificationKind,
  IssueProposal,
  IssueReason,
  IssueStatus,
  PackageStatus,
  DisplayCurrency,
  LearnableLanguage,
  LearningLevel,
  LedgerAccountKind,
  LedgerTransactionType,
  LessonPrices,
  PackageDiscounts,
  PolicyOverrides,
  Role,
  Specialty,
  TeacherType,
  ApplicationStatus,
  SpokenLevel,
  TeachingLevel,
  ThemeChoice,
  UiLanguage,
  UserStatus,
} from '@videdoo/shared';

export const roleValidator = v.union(
  v.literal('student'),
  v.literal('teacher'),
  v.literal('admin'),
);
export const uiLanguageValidator = v.union(v.literal('tr'), v.literal('en'));
export const displayCurrencyValidator = v.union(
  v.literal('EUR'),
  v.literal('USD'),
  v.literal('TRY'),
);
export const themeValidator = v.union(v.literal('light'), v.literal('dark'), v.literal('system'));
export const userStatusValidator = v.union(v.literal('active'), v.literal('suspended'));
export const levelValidator = v.union(
  v.literal('A1'),
  v.literal('A2'),
  v.literal('B1'),
  v.literal('B2'),
  v.literal('C1'),
  v.literal('C2'),
  v.literal('unsure'),
);
export const learnableLanguageValidator = v.union(
  v.literal('de'),
  v.literal('en'),
  v.literal('es'),
  v.literal('fr'),
  v.literal('it'),
  v.literal('nl'),
  v.literal('pl'),
  v.literal('pt'),
  v.literal('sv'),
  v.literal('tr'),
);

export const ledgerTransactionTypeValidator = v.union(
  v.literal('topup'),
  v.literal('escrow_hold'),
  v.literal('escrow_release'),
  v.literal('holdback_release'),
  v.literal('holdback_penalty'),
  v.literal('escrow_refund'),
  v.literal('package_purchase'),
  v.literal('package_book'),
  v.literal('package_expire'),
  v.literal('issue_split'),
  v.literal('payout_request'),
  v.literal('payout_paid'),
  v.literal('payout_reject'),
  v.literal('admin_adjust'),
);
export const ledgerAccountKindValidator = v.union(
  v.literal('student_wallet'),
  v.literal('teacher_wallet'),
  v.literal('package'),
  v.literal('escrow'),
  v.literal('holdback'),
  v.literal('payout'),
  v.literal('platform_revenue'),
  v.literal('platform_promo'),
  v.literal('clearing'),
);

/**
 * The settings document's overrides (plan/02 "settings"). Each group is replaced as a whole, so the
 * admin editor in M14 writes complete groups; what is missing uses the defaults in packages/shared.
 */
export const commissionRatesValidator = v.object({
  trial: v.number(),
  single: v.number(),
  pack5: v.number(),
  pack10: v.number(),
  pack15: v.number(),
  pack20: v.number(),
});
const priceLimitValidator = v.object({ min: v.number(), max: v.number() });
export const teacherTypeValidator = v.union(v.literal('professional'), v.literal('community'));
export const specialtyValidator = v.union(
  v.literal('conversation'),
  v.literal('business'),
  v.literal('exam'),
  v.literal('grammar'),
  v.literal('beginners'),
);
export const applicationStatusValidator = v.union(
  v.literal('draft'),
  v.literal('submitted'),
  v.literal('approved'),
  v.literal('rejected'),
);
export const teachingLevelValidator = v.union(v.literal('native'), v.literal('C2'));
export const spokenLevelValidator = v.union(
  v.literal('A1'),
  v.literal('A2'),
  v.literal('B1'),
  v.literal('B2'),
  v.literal('C1'),
  v.literal('C2'),
  v.literal('native'),
);
export const teachingLanguageValidator = v.object({
  code: learnableLanguageValidator,
  level: teachingLevelValidator,
});
export const spokenLanguageValidator = v.object({
  code: learnableLanguageValidator,
  level: spokenLevelValidator,
});
/** Prices in credit cents; a missing price means "not offered". */
export const lessonPricesValidator = v.object({
  trial25: v.optional(v.number()),
  trial50: v.optional(v.number()),
  lesson25: v.optional(v.number()),
  lesson50: v.optional(v.number()),
});
/** Discount per package size, in whole percent. */
export const packageDiscountsValidator = v.object({
  pack5: v.optional(v.number()),
  pack10: v.optional(v.number()),
  pack15: v.optional(v.number()),
  pack20: v.optional(v.number()),
});

const bookingPolicyValidator = v.object({
  requestExpiryHours: v.number(),
  studentCancelHours: v.number(),
  rescheduleMinHours: v.number(),
  maxTrials: v.number(),
  bookingHorizonDays: v.number(),
  minNoticeMinutes: v.object({ min: v.number(), max: v.number() }),
  maxNoteChars: v.number(),
  reminderLeadMinutes: v.array(v.number()),
  packageValidityMonths: v.number(),
  packageExtendMonths: v.number(),
  packageReminderDays: v.array(v.number()),
});

export const callPolicyValidator = v.object({
  roomOpenMin: v.number(),
  endGraceMin: v.number(),
  signalsAfterEndMin: v.number(),
  verifiedShareBp: v.number(),
  pingIntervalSec: v.number(),
  timerNoticeMin: v.array(v.number()),
});

export const issueReasonValidator = v.union(
  v.literal('teacher_absent'),
  v.literal('student_absent'),
  v.literal('technical'),
  v.literal('shorter'),
  v.literal('other'),
);
export const issueProposalValidator = v.union(
  v.literal('pay_teacher'),
  v.literal('full_refund'),
  v.literal('partial_refund'),
  v.literal('reschedule'),
);
export const issueStatusValidator = v.union(
  v.literal('open'),
  v.literal('countered'),
  v.literal('escalated'),
  v.literal('resolved'),
);

export const completionPolicyValidator = v.object({
  noShowWaitMin: v.number(),
  autoConfirmVerifiedHours: v.number(),
  autoConfirmUnverifiedHours: v.number(),
  issueResponseDays: v.number(),
  reviewMinLessons: v.number(),
  reviewMaxChars: v.number(),
});

export const reliabilityPolicyValidator = v.object({
  windowDays: v.number(),
  minBookings: v.number(),
  maxAbsences: v.number(),
  maxCancelRateBp: v.number(),
  maxShortRescheduleRateBp: v.number(),
  shortNoticeDays: v.number(),
});

export const settingsValuesValidator = v.object({
  booking: v.optional(bookingPolicyValidator),
  call: v.optional(callPolicyValidator),
  completion: v.optional(completionPolicyValidator),
  reliability: v.optional(reliabilityPolicyValidator),
  commissionBp: v.optional(commissionRatesValidator),
  holdbackBp: v.optional(v.number()),
  priceLimitsCents: v.optional(
    v.object({ professional: priceLimitValidator, community: priceLimitValidator }),
  ),
  payoutMinCents: v.optional(v.number()),
  topUpPacksCredits: v.optional(v.array(v.number())),
  currencyRates: v.optional(v.object({ EUR: v.number(), USD: v.number(), TRY: v.number() })),
  maxPackageDiscountPct: v.optional(v.number()),
});

const sideAttendanceValidator = v.object({
  joinedAt: v.optional(v.number()),
  segmentStart: v.optional(v.number()),
  lastPingAt: v.optional(v.number()),
  connectedMs: v.number(),
});
export const attendanceValidator = v.object({
  teacher: sideAttendanceValidator,
  student: sideAttendanceValidator,
  bothConnectedMs: v.number(),
});
export const signalTypeValidator = v.union(
  v.literal('offer'),
  v.literal('answer'),
  v.literal('candidate'),
  v.literal('bye'),
  v.literal('ready'),
);
export const attendanceEventTypeValidator = v.union(
  v.literal('join'),
  v.literal('leave'),
  v.literal('ice_connected'),
  v.literal('ice_disconnected'),
  v.literal('audio_only_on'),
  v.literal('audio_only_off'),
  v.literal('rejoin'),
);

export const bookingKindValidator = v.union(
  v.literal('trial'),
  v.literal('single'),
  v.literal('package'),
);
export const lessonStatusValidator = v.union(
  v.literal('requested'),
  v.literal('confirmed'),
  v.literal('declined'),
  v.literal('expired'),
  v.literal('cancelled_by_student'),
  v.literal('cancelled_by_teacher'),
  v.literal('live'),
  v.literal('awaiting_confirmation'),
  v.literal('completed'),
  v.literal('no_show_student'),
  v.literal('no_show_teacher'),
  v.literal('in_issue'),
  v.literal('resolved'),
);
export const packageStatusValidator = v.union(
  v.literal('active'),
  v.literal('used'),
  v.literal('expired'),
);
export const notificationKindValidator = v.union(
  v.literal('lesson_requested'),
  v.literal('lesson_booked'),
  v.literal('lesson_accepted'),
  v.literal('lesson_declined'),
  v.literal('lesson_expired'),
  v.literal('lesson_cancelled'),
  v.literal('lesson_time_proposed'),
  v.literal('lesson_rescheduled'),
  v.literal('lesson_proposal_declined'),
  v.literal('lesson_reminder'),
  v.literal('package_expiring'),
  v.literal('package_expired'),
  v.literal('new_message'),
  v.literal('recording_ready'),
  v.literal('recording_due'),
  v.literal('recording_missed'),
  v.literal('lesson_ended'),
  v.literal('lesson_completed'),
  v.literal('lesson_no_show'),
  v.literal('issue_opened'),
  v.literal('issue_updated'),
  v.literal('issue_resolved'),
  v.literal('payout_paid'),
  v.literal('payout_rejected'),
);

export const reportContextValidator = v.union(
  v.literal('message'),
  v.literal('review'),
  v.literal('lesson'),
);
export const reportStatusValidator = v.union(
  v.literal('open'),
  v.literal('actioned'),
  v.literal('dismissed'),
);

export const learningEntryValidator = v.object({
  language: learnableLanguageValidator,
  level: levelValidator,
  goals: v.optional(v.string()),
});

// Compile-time check that these validators and the shared constants describe the same values.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const _same: [
  Same<Infer<typeof roleValidator>, Role>,
  Same<Infer<typeof uiLanguageValidator>, UiLanguage>,
  Same<Infer<typeof displayCurrencyValidator>, DisplayCurrency>,
  Same<Infer<typeof themeValidator>, ThemeChoice>,
  Same<Infer<typeof userStatusValidator>, UserStatus>,
  Same<Infer<typeof levelValidator>, LearningLevel>,
  Same<Infer<typeof learnableLanguageValidator>, LearnableLanguage>,
  Same<Infer<typeof ledgerTransactionTypeValidator>, LedgerTransactionType>,
  Same<Infer<typeof ledgerAccountKindValidator>, LedgerAccountKind>,
  Same<Infer<typeof settingsValuesValidator>, PolicyOverrides>,
  Same<Infer<typeof teacherTypeValidator>, TeacherType>,
  Same<Infer<typeof specialtyValidator>, Specialty>,
  Same<Infer<typeof applicationStatusValidator>, ApplicationStatus>,
  Same<Infer<typeof teachingLevelValidator>, TeachingLevel>,
  Same<Infer<typeof spokenLevelValidator>, SpokenLevel>,
  Same<Infer<typeof lessonPricesValidator>, LessonPrices>,
  Same<Infer<typeof packageDiscountsValidator>, PackageDiscounts>,
  Same<Infer<typeof bookingKindValidator>, BookingKind>,
  Same<Infer<typeof lessonStatusValidator>, LessonStatus>,
  Same<Infer<typeof packageStatusValidator>, PackageStatus>,
  Same<Infer<typeof notificationKindValidator>, NotificationKind>,
  Same<Infer<typeof issueReasonValidator>, IssueReason>,
  Same<Infer<typeof issueProposalValidator>, IssueProposal>,
  Same<Infer<typeof issueStatusValidator>, IssueStatus>,
] = [
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
  true,
];
void _same;
