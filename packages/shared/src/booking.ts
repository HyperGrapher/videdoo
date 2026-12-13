import { HOUR_MS, MINUTE_MS } from './availability';
import { BASIS_POINTS } from './money';
import type { BookingPolicy, CommissionRatesBp, PolicySettings } from './policy';
import { PACKAGE_SIZES, type LessonPrices, type PackageSize } from './teacher';

// Lessons, packages and commission campaigns (plan/03, plan/04). Pure rules; the Convex mutations in
// lessons.ts and packages.ts call them and write the results.

export const LESSON_DURATIONS = [25, 50] as const;
export type LessonDuration = (typeof LESSON_DURATIONS)[number];

export const BOOKING_KINDS = ['trial', 'single', 'package'] as const;
export type BookingKind = (typeof BOOKING_KINDS)[number];

/**
 * Every status a lesson can have (plan/03 state machine). M4 uses the first group; the rest are
 * declared now so later milestones do not change the schema.
 */
export const LESSON_STATUSES = [
  'requested',
  'confirmed',
  'declined',
  'expired',
  'cancelled_by_student',
  'cancelled_by_teacher',
  'live',
  'awaiting_confirmation',
  'completed',
  'no_show_student',
  'no_show_teacher',
  'in_issue',
  'resolved',
] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

/** Statuses where the lesson still holds the teacher's time. */
export const OCCUPYING_STATUSES: readonly LessonStatus[] = [
  'requested',
  'confirmed',
  'live',
  'awaiting_confirmation',
  'in_issue',
];

export const NOTIFICATION_KINDS = [
  'lesson_requested',
  'lesson_booked',
  'lesson_accepted',
  'lesson_declined',
  'lesson_expired',
  'lesson_cancelled',
  'lesson_time_proposed',
  'lesson_rescheduled',
  'lesson_proposal_declined',
  'lesson_reminder',
  'package_expiring',
  'package_expired',
  'new_message',
  'recording_ready',
  'recording_due',
  'recording_missed',
  'lesson_ended',
  'lesson_completed',
  'lesson_no_show',
  'issue_opened',
  'issue_updated',
  'issue_resolved',
  'payout_paid',
  'payout_rejected',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const PACKAGE_STATUSES = ['active', 'used', 'expired'] as const;
export type PackageStatus = (typeof PACKAGE_STATUSES)[number];

export const PRICE_FIELDS = {
  trial: { 25: 'trial25', 50: 'trial50' },
  single: { 25: 'lesson25', 50: 'lesson50' },
} as const;

/** The teacher's price for a kind and duration, or undefined when they do not offer it. */
export function lessonPriceFor(
  prices: LessonPrices,
  kind: 'trial' | 'single',
  durationMin: number,
): number | undefined {
  if (durationMin !== 25 && durationMin !== 50) return undefined;
  return prices[PRICE_FIELDS[kind][durationMin]];
}

/** The key of the commission rate that applies to a booking. */
export type CommissionKey = keyof CommissionRatesBp;
export function commissionKeyFor(kind: BookingKind, packageSize?: PackageSize): CommissionKey {
  if (kind === 'trial') return 'trial';
  if (kind === 'single') return 'single';
  if (!packageSize) throw new RangeError('a package booking needs the package size');
  return `pack${packageSize}`;
}

export interface CampaignRates {
  _id: string;
  startsAt: number;
  endsAt: number;
  active: boolean;
  eligibility: { teacherRegisteredWithinDays?: number; studentRegisteredWithinDays?: number };
  rates: CommissionRatesBp;
}

export interface PickedRate {
  rateBp: number;
  /** Set when a campaign's rate was lower than the default and is the one used. */
  campaignId?: string;
}

const DAY = 24 * HOUR_MS;

/** Whether a campaign applies to this teacher and student at this moment (plan/04 "Campaigns"). */
export function campaignApplies(
  campaign: CampaignRates,
  teacherRegisteredAt: number,
  studentRegisteredAt: number,
  now: number,
): boolean {
  if (!campaign.active || now < campaign.startsAt || now >= campaign.endsAt) return false;
  const { teacherRegisteredWithinDays, studentRegisteredWithinDays } = campaign.eligibility;
  // A campaign needs at least one limit; one without any would apply to everybody by accident.
  if (teacherRegisteredWithinDays === undefined && studentRegisteredWithinDays === undefined) {
    return false;
  }
  if (
    teacherRegisteredWithinDays !== undefined &&
    now - teacherRegisteredAt > teacherRegisteredWithinDays * DAY
  ) {
    return false;
  }
  if (
    studentRegisteredWithinDays !== undefined &&
    now - studentRegisteredAt > studentRegisteredWithinDays * DAY
  ) {
    return false;
  }
  return true;
}

/**
 * The lowest applicable rate, the default or a campaign's (plan/04). The default wins a tie, so a
 * campaign id is only recorded when it actually lowered the commission.
 */
export function pickCommissionRate(input: {
  teacherRegisteredAt: number;
  studentRegisteredAt: number;
  key: CommissionKey;
  now: number;
  campaigns: CampaignRates[];
  defaults: CommissionRatesBp;
}): PickedRate {
  let best: PickedRate = { rateBp: input.defaults[input.key] };
  for (const campaign of input.campaigns) {
    if (
      !campaignApplies(campaign, input.teacherRegisteredAt, input.studentRegisteredAt, input.now)
    ) {
      continue;
    }
    const rate = campaign.rates[input.key];
    if (rate < best.rateBp) best = { rateBp: rate, campaignId: campaign._id };
  }
  return best;
}

export function validateCommissionRates(rates: CommissionRatesBp): boolean {
  return Object.values(rates).every(
    (rate) => Number.isInteger(rate) && rate >= 0 && rate <= BASIS_POINTS,
  );
}

/** A request lapses 48 h after it is made, or at the lesson start if that is sooner. */
export function requestExpiresAt(now: number, startsAt: number, policy: BookingPolicy): number {
  return Math.min(now + policy.requestExpiryHours * HOUR_MS, startsAt);
}

/** A confirmed lesson can be cancelled by the student more than 24 h before the start. */
export function canStudentCancel(
  lesson: { status: LessonStatus; startsAt: number },
  now: number,
  policy: BookingPolicy,
): boolean {
  if (lesson.status === 'requested') return true;
  if (lesson.status !== 'confirmed') return false;
  return lesson.startsAt - now > policy.studentCancelHours * HOUR_MS;
}

/** The teacher can cancel an upcoming lesson at any time (plan/03). */
export function canTeacherCancel(
  lesson: { status: LessonStatus; startsAt: number },
  now: number,
): boolean {
  return lesson.status === 'confirmed' && lesson.startsAt > now;
}

/** A new time can be proposed for a confirmed lesson until 24 h before the start. */
export function canProposeTime(
  lesson: { status: LessonStatus; startsAt: number },
  now: number,
  policy: BookingPolicy,
): boolean {
  if (lesson.status === 'requested') return lesson.startsAt > now;
  if (lesson.status !== 'confirmed') return false;
  return lesson.startsAt - now >= policy.rescheduleMinHours * HOUR_MS;
}

/** How long the other side has to answer a proposed time: 48 h, or until the proposed start if sooner. */
export function proposalExpiresAt(
  now: number,
  proposedStartsAt: number,
  policy: BookingPolicy,
): number {
  return Math.min(now + policy.requestExpiryHours * HOUR_MS, proposedStartsAt);
}

/** A student can have `maxTrials` trials, one per teacher (decision 22). */
export function trialEligibility(
  trialTeacherIds: string[],
  teacherId: string,
  policy: BookingPolicy,
): 'ok' | 'trial_used_with_teacher' | 'trial_limit_reached' {
  if (trialTeacherIds.includes(teacherId)) return 'trial_used_with_teacher';
  if (new Set(trialTeacherIds).size >= policy.maxTrials) return 'trial_limit_reached';
  return 'ok';
}

/** Lessons the student cannot take back: a trial counts once it is not cancelled or declined. */
export const TRIAL_COUNTING_STATUSES: readonly LessonStatus[] = [
  'requested',
  'confirmed',
  'live',
  'awaiting_confirmation',
  'completed',
  'no_show_student',
  'in_issue',
  'resolved',
];

/**
 * The share of a package a single lesson takes. The first lessons take `floor(remaining / left)`;
 * the last takes whatever is left, so the lessons always add up to the package price.
 */
export function packageLessonCents(remainingCents: number, lessonsLeft: number): number {
  if (lessonsLeft < 1) throw new RangeError('no lessons left in the package');
  return lessonsLeft === 1 ? remainingCents : Math.floor(remainingCents / lessonsLeft);
}

/** `months` calendar months after a moment, in UTC. */
export function addMonths(utcMs: number, months: number): number {
  const date = new Date(utcMs);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const daysInMonth = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  date.setUTCDate(Math.min(day, daysInMonth));
  return date.getTime();
}

export function packageExpiresAt(purchasedAt: number, policy: BookingPolicy): number {
  return addMonths(purchasedAt, policy.packageValidityMonths);
}

/** The package's single end date: the extended one when it was extended. */
export function effectiveExpiry(pkg: { expiresAt: number; extendedUntil?: number }): number {
  return Math.max(pkg.expiresAt, pkg.extendedUntil ?? 0);
}

/** Package sizes the teacher offers, with their discount, for the profile page. */
export function offeredPackages(
  discounts: Partial<Record<`pack${PackageSize}`, number>>,
): { size: PackageSize; discountPct: number }[] {
  return PACKAGE_SIZES.flatMap((size) => {
    const pct = discounts[`pack${size}`];
    return pct === undefined ? [] : [{ size, discountPct: pct }];
  });
}

export function reminderTimes(startsAt: number, policy: BookingPolicy, now: number): number[] {
  return policy.reminderLeadMinutes
    .map((lead) => startsAt - lead * MINUTE_MS)
    .filter((at) => at > now)
    .sort((a, b) => a - b);
}

export type { PolicySettings };

// --- Contact filter (plan/08 "Contact filter"); the booking note uses it, M5 messages reuse it ---

const CONTACT_PATTERNS: RegExp[] = [
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, // e-mail
  /\b(?:https?:\/\/|www\.)\S+/gi, // links
  /\b[a-z0-9-]+\.(?:com|net|org|io|me|tv|co|app|dev|info|biz|ru|tr|de|uk)\b\S*/gi, // bare domains
  /(?:\+|00)?\d[\d\s().-]{7,}\d/g, // phone numbers
  /(?:^|\s)@[\w.]{3,}/g, // handles
  /\b(?:skype|whatsapp|telegram|signal|viber|discord|wechat|zoom|google\s*meet|teams)\b[^\n.]*/gi,
];

export interface FilteredText {
  text: string;
  /** True when something that looked like contact details was removed. */
  blocked: boolean;
}

function linkHost(match: string): string {
  return match
    .replace(/^https?:\/\//i, '')
    .split(/[/?#:]/)[0]!
    .toLowerCase();
}

/**
 * Removes e-mail addresses, links, phone numbers, handles and messenger mentions (decision L1).
 * Links to one of `allowedHosts` (our own site) stay.
 */
export function stripContactDetails(
  input: string,
  options: { allowedHosts?: string[] } = {},
): FilteredText {
  let text = input;
  let blocked = false;
  const allowed = new Set((options.allowedHosts ?? []).map((host) => host.toLowerCase()));
  for (const pattern of CONTACT_PATTERNS) {
    text = text.replace(pattern, (match) => {
      if (allowed.size > 0 && allowed.has(linkHost(match.trim()))) return match;
      blocked = true;
      return match.startsWith(' ') || match.startsWith('\n') ? match[0]! : '';
    });
  }
  return { text: text.replace(/[ \t]{2,}/g, ' ').trim(), blocked };
}
