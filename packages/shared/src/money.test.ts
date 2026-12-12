import { describe, expect, it } from 'vitest';
import {
  BASIS_POINTS,
  MoneyError,
  assertCents,
  centsToCredits,
  creditsToCents,
  packagePrice,
  splitLessonPrice,
} from './money';

describe('splitLessonPrice', () => {
  it('matches the worked example in plan/04: 20 credits at 21% commission and 5% holdback', () => {
    expect(splitLessonPrice(2000, 2100, 500)).toEqual({
      commissionCents: 420,
      holdbackCents: 100,
      teacherCents: 1480,
    });
  });

  it('takes no commission on a trial but still holds back 5% by default', () => {
    expect(splitLessonPrice(1000, 0)).toEqual({
      commissionCents: 0,
      holdbackCents: 50,
      teacherCents: 950,
    });
  });

  it('rounds each part down and gives the remainder to the teacher', () => {
    // 999 x 21% = 209.79 -> 209; 999 x 5% = 49.95 -> 49; teacher 999 - 209 - 49 = 741
    expect(splitLessonPrice(999, 2100, 500)).toEqual({
      commissionCents: 209,
      holdbackCents: 49,
      teacherCents: 741,
    });
  });

  it('handles a zero price', () => {
    expect(splitLessonPrice(0, 2100, 500)).toEqual({
      commissionCents: 0,
      holdbackCents: 0,
      teacherCents: 0,
    });
  });

  it('always adds up to the price, never goes negative and never over-takes (every price up to 200 credits)', () => {
    const commissionRates = [0, 1, 1500, 1700, 1900, 2100, 5000, 9500, 10_000];
    const holdbackRates = [0, 500, 1000];
    const violations: string[] = [];
    let checked = 0;
    for (let price = 0; price <= 20_000; price += 1) {
      for (const commissionBp of commissionRates) {
        for (const holdbackBp of holdbackRates) {
          if (commissionBp + holdbackBp > BASIS_POINTS) continue;
          const { commissionCents, holdbackCents, teacherCents } = splitLessonPrice(
            price,
            commissionBp,
            holdbackBp,
          );
          const exactCommission = (price * commissionBp) / BASIS_POINTS;
          const exactHoldback = (price * holdbackBp) / BASIS_POINTS;
          const ok =
            commissionCents + holdbackCents + teacherCents === price &&
            commissionCents >= 0 &&
            holdbackCents >= 0 &&
            teacherCents >= 0 &&
            Number.isInteger(commissionCents) &&
            Number.isInteger(holdbackCents) &&
            // Floor: never more than the exact share, and less by under one cent.
            commissionCents <= exactCommission &&
            exactCommission - commissionCents < 1 &&
            holdbackCents <= exactHoldback &&
            exactHoldback - holdbackCents < 1;
          if (!ok) violations.push(`${price} @ ${commissionBp}/${holdbackBp}`);
          checked += 1;
        }
      }
    }
    expect(violations).toEqual([]);
    expect(checked).toBeGreaterThan(400_000);
  });

  it('is monotonic for commission and holdback; the teacher part moves by at most one cent against it', () => {
    let previous = splitLessonPrice(0, 2100, 500);
    for (let price = 1; price <= 5000; price += 1) {
      const next = splitLessonPrice(price, 2100, 500);
      expect(next.commissionCents).toBeGreaterThanOrEqual(previous.commissionCents);
      expect(next.holdbackCents).toBeGreaterThanOrEqual(previous.holdbackCents);
      // One more cent of price can push both floors up at once, so the teacher part may dip by 1.
      expect(next.teacherCents).toBeGreaterThanOrEqual(previous.teacherCents - 1);
      previous = next;
    }
  });

  it('rejects amounts and rates that are not valid', () => {
    expect(() => splitLessonPrice(-1, 2100)).toThrow(MoneyError);
    expect(() => splitLessonPrice(10.5, 2100)).toThrow(MoneyError);
    expect(() => splitLessonPrice(Number.NaN, 2100)).toThrow(MoneyError);
    expect(() => splitLessonPrice(Number.MAX_SAFE_INTEGER + 2, 2100)).toThrow(MoneyError);
    expect(() => splitLessonPrice(1000, -1)).toThrow(MoneyError);
    expect(() => splitLessonPrice(1000, 2100.5)).toThrow(MoneyError);
    expect(() => splitLessonPrice(1000, 10_001)).toThrow(MoneyError);
    expect(() => splitLessonPrice(1000, 2100, -5)).toThrow(MoneyError);
    expect(() => splitLessonPrice(1000, 9800, 500)).toThrow(MoneyError);
  });
});

describe('creditsToCents and centsToCredits', () => {
  it('converts whole and fractional credits without floating-point drift', () => {
    expect(creditsToCents(0)).toBe(0);
    expect(creditsToCents(20)).toBe(2000);
    expect(creditsToCents(19.99)).toBe(1999);
    expect(creditsToCents(0.1 + 0.2)).toBe(30);
    expect(centsToCredits(1999)).toBe(19.99);
  });

  it('round-trips every cent value up to 1000 credits', () => {
    for (let cents = 0; cents <= 100_000; cents += 1) {
      expect(creditsToCents(centsToCredits(cents))).toBe(cents);
    }
  });

  it('rejects negative and non-finite credits', () => {
    expect(() => creditsToCents(-1)).toThrow(MoneyError);
    expect(() => creditsToCents(Number.POSITIVE_INFINITY)).toThrow(MoneyError);
    expect(() => creditsToCents(Number.NaN)).toThrow(MoneyError);
  });
});

describe('assertCents', () => {
  it('accepts non-negative safe integers only', () => {
    expect(() => assertCents(0)).not.toThrow();
    expect(() => assertCents(123_456)).not.toThrow();
    expect(() => assertCents(-1)).toThrow(MoneyError);
    expect(() => assertCents(1.5)).toThrow(MoneyError);
    expect(() => assertCents(Number.POSITIVE_INFINITY)).toThrow(MoneyError);
  });
});

describe('packagePrice', () => {
  it('discounts the whole package and rounds the discount down', () => {
    // 10 lessons at 18.00 = 180.00, 10% off
    expect(packagePrice(1800, 10, 10)).toEqual({
      fullCents: 18_000,
      discountCents: 1800,
      priceCents: 16_200,
    });
    // 5 x 9.99 = 49.95, 15% = 7.4925 -> 7.49
    expect(packagePrice(999, 5, 15)).toEqual({
      fullCents: 4995,
      discountCents: 749,
      priceCents: 4246,
    });
    expect(packagePrice(2000, 20, 0).priceCents).toBe(40_000);
  });

  it('never goes below zero or above the full price', () => {
    for (let unit = 0; unit <= 3000; unit += 7) {
      for (const count of [5, 10, 15, 20]) {
        for (const pct of [0, 1, 5, 10, 15, 20, 30, 50, 100]) {
          const { fullCents, discountCents, priceCents } = packagePrice(unit, count, pct);
          expect(priceCents + discountCents).toBe(fullCents);
          expect(priceCents).toBeGreaterThanOrEqual(0);
          expect(priceCents).toBeLessThanOrEqual(fullCents);
        }
      }
    }
  });

  it('rejects bad input', () => {
    expect(() => packagePrice(-1, 5, 10)).toThrow(MoneyError);
    expect(() => packagePrice(1000, 0, 10)).toThrow(MoneyError);
    expect(() => packagePrice(1000, 2.5, 10)).toThrow(MoneyError);
    expect(() => packagePrice(1000, 5, -1)).toThrow(MoneyError);
    expect(() => packagePrice(1000, 5, 101)).toThrow(MoneyError);
    expect(() => packagePrice(1000, 5, 10.5)).toThrow(MoneyError);
  });
});
