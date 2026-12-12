/**
 * Money is an integer number of credit cents (1 credit = 100 credit cents). This file is the only
 * place that splits an amount; everything else adds, subtracts and compares integers.
 */

export const CENTS_PER_CREDIT = 100;
export const BASIS_POINTS = 10_000;

/** 5% of the lesson price is held back until the recording is settled (plan/04). */
export const DEFAULT_HOLDBACK_BP = 500;

export class MoneyError extends RangeError {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

/** Throws unless the value is a safe, non-negative integer number of credit cents. */
export function assertCents(value: number, label = 'amount'): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new MoneyError(
      `${label} must be a non-negative integer number of credit cents, got ${value}`,
    );
  }
}

function assertBasisPoints(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > BASIS_POINTS) {
    throw new MoneyError(`${label} must be an integer between 0 and ${BASIS_POINTS}, got ${value}`);
  }
}

/** Whole or fractional credits (at most 2 decimals) to credit cents. */
export function creditsToCents(credits: number): number {
  if (!Number.isFinite(credits) || credits < 0) {
    throw new MoneyError(`credits must be a non-negative number, got ${credits}`);
  }
  // Math.round: 19.99 * 100 is 1998.9999999999998 in floating point.
  return Math.round(credits * CENTS_PER_CREDIT);
}

/** For display only. Never feed the result back into money math. */
export function centsToCredits(cents: number): number {
  return cents / CENTS_PER_CREDIT;
}

export interface PriceSplit {
  commissionCents: number;
  holdbackCents: number;
  teacherCents: number;
}

/**
 * Splits a lesson price when escrow is released (plan/04, "Rounding"):
 * `commission = floor(price x rate)`, `holdback = floor(price x holdbackRate)`, the teacher gets
 * the rest. The three parts always add up to the price. Rounding favours the teacher by at most
 * one cent per part.
 */
export function splitLessonPrice(
  priceCents: number,
  commissionBp: number,
  holdbackBp: number = DEFAULT_HOLDBACK_BP,
): PriceSplit {
  assertCents(priceCents, 'price');
  assertBasisPoints(commissionBp, 'commission rate');
  assertBasisPoints(holdbackBp, 'holdback rate');
  if (commissionBp + holdbackBp > BASIS_POINTS) {
    throw new MoneyError('commission and holdback together cannot exceed 100%');
  }
  const commissionCents = Math.floor((priceCents * commissionBp) / BASIS_POINTS);
  const holdbackCents = Math.floor((priceCents * holdbackBp) / BASIS_POINTS);
  const teacherCents = priceCents - commissionCents - holdbackCents;
  return { commissionCents, holdbackCents, teacherCents };
}

/**
 * Price of a package of `count` lessons at a percentage discount (plan/04, "Packages"): the discount
 * is rounded down to a whole cent, so the student never pays more than the exact discounted price
 * plus part of a cent in the teacher's favour.
 */
export function packagePrice(unitCents: number, count: number, discountPct: number) {
  assertCents(unitCents, 'unit price');
  if (!Number.isInteger(count) || count < 1)
    throw new MoneyError(`count must be at least 1, got ${count}`);
  if (!Number.isInteger(discountPct) || discountPct < 0 || discountPct > 100) {
    throw new MoneyError(`discount must be a whole percentage from 0 to 100, got ${discountPct}`);
  }
  const fullCents = unitCents * count;
  assertCents(fullCents, 'package price');
  const discountCents = Math.floor((fullCents * discountPct) / 100);
  return { fullCents, discountCents, priceCents: fullCents - discountCents };
}
