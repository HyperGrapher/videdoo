import { HOUR_MS, MINUTE_MS } from './availability';

/**
 * After the lesson (plan/03 "Confirmation", "No-shows", "Issues", "Reviews and ratings"): the
 * numbers and the pure rules. The backend applies them inside the mutations that move money.
 */
export interface CompletionPolicy {
  /** A side that never came can be reported absent this long after the start. */
  noShowWaitMin: number;
  /** A lesson confirms itself this long after its end when both were connected for enough of it. */
  autoConfirmVerifiedHours: number;
  /** ... and this long after it when they were not (the issue window is the same). */
  autoConfirmUnverifiedHours: number;
  /** The other side has this long to answer an issue before an admin decides. */
  issueResponseDays: number;
  /** Completed lessons with one teacher before a student can write a public review. */
  reviewMinLessons: number;
  reviewMaxChars: number;
}

export const DEFAULT_COMPLETION_POLICY: CompletionPolicy = {
  noShowWaitMin: 15,
  autoConfirmVerifiedHours: 24,
  autoConfirmUnverifiedHours: 72,
  issueResponseDays: 3,
  reviewMinLessons: 3,
  reviewMaxChars: 1000,
};

/** When a lesson that has just ended confirms itself (and until when an issue can be opened). */
export function autoConfirmAtFor(
  endsAt: number,
  verified: boolean,
  policy: CompletionPolicy,
): number {
  return (
    endsAt +
    (verified ? policy.autoConfirmVerifiedHours : policy.autoConfirmUnverifiedHours) * HOUR_MS
  );
}

/** "Mark absent" shows from this long after the start, while the lesson is still `confirmed` or `live`. */
export function absenceReportableFrom(startsAt: number, policy: CompletionPolicy): number {
  return startsAt + policy.noShowWaitMin * MINUTE_MS;
}

// --- Issues (plan/03 "Issues (disputes)") ---

export const ISSUE_REASONS = [
  'teacher_absent',
  'student_absent',
  'technical',
  'shorter',
  'other',
] as const;
export type IssueReason = (typeof ISSUE_REASONS)[number];

export const ISSUE_PROPOSALS = [
  'pay_teacher',
  'full_refund',
  'partial_refund',
  'reschedule',
] as const;
export type IssueProposal = (typeof ISSUE_PROPOSALS)[number];

/** `open`: waiting for the other side. `countered`: the other side proposed something else. */
export const ISSUE_STATUSES = ['open', 'countered', 'escalated', 'resolved'] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

/** Smallest and largest share of the price a partial refund can give back, in whole percent. */
export const PARTIAL_REFUND_PCT = { min: 1, max: 99 } as const;

/** How a partial refund splits the price: the student gets `refundCents`, the rest is released as usual. */
export function splitIssueRefund(
  priceCents: number,
  refundPct: number,
): { refundCents: number; remainingCents: number } {
  if (!Number.isInteger(priceCents) || priceCents < 0) throw new RangeError('invalid price');
  if (
    !Number.isInteger(refundPct) ||
    refundPct < PARTIAL_REFUND_PCT.min ||
    refundPct > PARTIAL_REFUND_PCT.max
  ) {
    throw new RangeError('invalid refund percentage');
  }
  const refundCents = Math.floor((priceCents * refundPct) / 100);
  return { refundCents, remainingCents: priceCents - refundCents };
}

// --- Teacher reliability (plan/03 "Teacher reliability (rolling 90 days)") ---

export interface ReliabilityPolicy {
  windowDays: number;
  /** Teachers with fewer bookings in the window are not judged. */
  minBookings: number;
  /** Hidden at this many absences (teacher no-shows) in the window or more ("fewer than 5"). */
  maxAbsences: number;
  /** Teacher cancellations over bookings, in basis points; hidden at this rate or above. */
  maxCancelRateBp: number;
  /** Teacher-started reschedules less than `shortNoticeDays` ahead, over bookings, in basis points. */
  maxShortRescheduleRateBp: number;
  shortNoticeDays: number;
}

export const DEFAULT_RELIABILITY_POLICY: ReliabilityPolicy = {
  windowDays: 90,
  minBookings: 5,
  maxAbsences: 5,
  maxCancelRateBp: 2000,
  maxShortRescheduleRateBp: 4000,
  shortNoticeDays: 5,
};

export interface ReliabilityMetrics {
  bookings: number;
  absences: number;
  cancellations: number;
  shortReschedules: number;
}

export type ReliabilityFailure = 'absences' | 'cancellations' | 'reschedules';

/**
 * Which thresholds a teacher is over. A teacher with fewer than `minBookings` bookings in the
 * window is not judged. Rates are compared in basis points without division, so there is no rounding.
 */
export function evaluateReliability(
  metrics: ReliabilityMetrics,
  policy: ReliabilityPolicy,
): { hidden: boolean; failing: ReliabilityFailure[] } {
  if (metrics.bookings < policy.minBookings) return { hidden: false, failing: [] };
  const failing: ReliabilityFailure[] = [];
  if (metrics.absences >= policy.maxAbsences) failing.push('absences');
  if (metrics.cancellations * 10_000 >= policy.maxCancelRateBp * metrics.bookings) {
    failing.push('cancellations');
  }
  if (metrics.shortReschedules * 10_000 >= policy.maxShortRescheduleRateBp * metrics.bookings) {
    failing.push('reschedules');
  }
  return { hidden: failing.length > 0, failing };
}

// --- Ranking (plan/08 "/teachers": rating, reliability, new-teacher boost) ---

const PRIOR_RATING = 4.3;
const PRIOR_WEIGHT = 5;
const NEW_TEACHER_DAYS = 30;

/**
 * The "recommended" order in search, between 0 and 1. A rating counts for more the more lessons
 * stand behind it (a few five-star ratings do not beat many good ones); the on-time upload record
 * counts for a fifth; a teacher who joined in the last 30 days gets a boost that fades out, so new
 * teachers are seen.
 */
export function rankingScore(input: {
  ratingAvg: number;
  ratingCount: number;
  /** Share of recordings uploaded on time (0 to 1), or null before there is one to judge. */
  onTimeUploadRate: number | null;
  registeredAt: number;
  now: number;
}): number {
  const rating =
    (input.ratingAvg * input.ratingCount + PRIOR_RATING * PRIOR_WEIGHT) /
    (input.ratingCount + PRIOR_WEIGHT);
  const ageDays = Math.max(0, (input.now - input.registeredAt) / (24 * HOUR_MS));
  const boost = Math.max(0, 1 - ageDays / NEW_TEACHER_DAYS) * 0.1;
  return 0.7 * (rating / 5) + 0.2 * (input.onTimeUploadRate ?? 1) + boost;
}
