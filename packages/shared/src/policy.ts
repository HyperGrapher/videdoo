import {
  DEFAULT_COMPLETION_POLICY,
  DEFAULT_RELIABILITY_POLICY,
  type CompletionPolicy,
  type ReliabilityPolicy,
} from './completion';
import { DEFAULT_CURRENCY_RATES, type CurrencyRates } from './currency';
import { DEFAULT_HOLDBACK_BP, creditsToCents } from './money';

/**
 * Policy numbers (plan/03 and plan/04). The admin `settings` document can override each group;
 * what it does not set falls back to the defaults here. Later milestones add their groups.
 */
export interface CommissionRatesBp {
  trial: number;
  single: number;
  pack5: number;
  pack10: number;
  pack15: number;
  pack20: number;
}

export interface PriceLimitCents {
  min: number;
  max: number;
}

/** Booking and cancellation numbers (plan/03 "Policy numbers"). */
export interface BookingPolicy {
  /** A request expires this long after it is made, or at the lesson start if that is sooner. */
  requestExpiryHours: number;
  /** A confirmed lesson can be cancelled free of charge by the student up to this long before it starts. */
  studentCancelHours: number;
  /** Nobody can propose a new time within this long of the start. */
  rescheduleMinHours: number;
  /** Trial lessons per student, each with a different teacher. */
  maxTrials: number;
  /** How far ahead a student can book. */
  bookingHorizonDays: number;
  /** The teacher's minimum notice setting must stay between these. */
  minNoticeMinutes: { min: number; max: number };
  /** Longest note a student can add to a booking. */
  maxNoteChars: number;
  /** In-app reminders go out this many minutes before a lesson. */
  reminderLeadMinutes: number[];
  packageValidityMonths: number;
  /** A package can be extended once, by up to this many months. */
  packageExtendMonths: number;
  /** Days before a package expires when the student is reminded. */
  packageReminderDays: number[];
}

/** The call: when the room opens and closes, and what counts as a verified lesson (plan/03, plan/05). */
export interface CallPolicy {
  /** The room opens this many minutes before the start. */
  roomOpenMin: number;
  /** The call may run this long past the end, never past the teacher's buffer (decision G1). */
  endGraceMin: number;
  /** Signals are accepted until this many minutes after the end. */
  signalsAfterEndMin: number;
  /** Share of the slot both sides must be connected for a verified lesson, in basis points. */
  verifiedShareBp: number;
  /** Seconds between attendance pings while connected. */
  pingIntervalSec: number;
  /** Notices before the end, in minutes (decision G1). */
  timerNoticeMin: number[];
}

export interface PolicySettings {
  booking: BookingPolicy;
  call: CallPolicy;
  /** Confirming, no-shows, issues and reviews (M13). */
  completion: CompletionPolicy;
  /** The 90-day reliability thresholds that hide a teacher from search (M13). */
  reliability: ReliabilityPolicy;
  /** Platform commission per booking kind, in basis points. */
  commissionBp: CommissionRatesBp;
  /** Share of the lesson price held back until the recording is settled. */
  holdbackBp: number;
  /** Allowed price per lesson by teacher type (decision A5), in credit cents. */
  priceLimitsCents: { professional: PriceLimitCents; community: PriceLimitCents };
  /** Smallest payout a teacher may request. */
  payoutMinCents: number;
  /** Simulated top-up packs, in whole credits. */
  topUpPacksCredits: number[];
  /** Display currency rates: units of currency per credit. */
  currencyRates: CurrencyRates;
  /** Largest package discount a teacher may set, in percent. */
  maxPackageDiscountPct: number;
}

export const DEFAULT_BOOKING_POLICY: BookingPolicy = {
  requestExpiryHours: 48,
  studentCancelHours: 24,
  rescheduleMinHours: 24,
  maxTrials: 3,
  bookingHorizonDays: 60,
  minNoticeMinutes: { min: 15, max: 24 * 60 },
  maxNoteChars: 500,
  reminderLeadMinutes: [24 * 60, 60, 10],
  packageValidityMonths: 6,
  packageExtendMonths: 3,
  packageReminderDays: [30, 7],
};

export const DEFAULT_CALL_POLICY: CallPolicy = {
  roomOpenMin: 10,
  endGraceMin: 5,
  signalsAfterEndMin: 15,
  verifiedShareBp: 5000,
  pingIntervalSec: 30,
  timerNoticeMin: [5, 1],
};

export const DEFAULT_POLICY: PolicySettings = {
  booking: DEFAULT_BOOKING_POLICY,
  call: DEFAULT_CALL_POLICY,
  completion: DEFAULT_COMPLETION_POLICY,
  reliability: DEFAULT_RELIABILITY_POLICY,
  commissionBp: { trial: 0, single: 2100, pack5: 1900, pack10: 1700, pack15: 1500, pack20: 1500 },
  holdbackBp: DEFAULT_HOLDBACK_BP,
  priceLimitsCents: {
    professional: { min: creditsToCents(10), max: creditsToCents(120) },
    community: { min: creditsToCents(5), max: creditsToCents(120) },
  },
  payoutMinCents: creditsToCents(30),
  topUpPacksCredits: [10, 25, 50, 100],
  currencyRates: DEFAULT_CURRENCY_RATES,
  maxPackageDiscountPct: 30,
};

/** The settings document's overrides, group by group; missing groups use the defaults. */
export type PolicyOverrides = Partial<PolicySettings>;

export function resolvePolicy(overrides: PolicyOverrides | null | undefined): PolicySettings {
  return { ...DEFAULT_POLICY, ...stripUndefined(overrides ?? {}) };
}

function stripUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<T>;
}
