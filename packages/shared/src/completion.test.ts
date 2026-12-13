import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMPLETION_POLICY as P,
  DEFAULT_RELIABILITY_POLICY as R,
  absenceReportableFrom,
  autoConfirmAtFor,
  evaluateReliability,
  rankingScore,
  splitIssueRefund,
} from './completion';
import { splitLessonPrice } from './money';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('autoConfirmAtFor', () => {
  it('waits 24 hours after a verified lesson and 72 after one that is not', () => {
    expect(autoConfirmAtFor(1000, true, P)).toBe(1000 + 24 * HOUR);
    expect(autoConfirmAtFor(1000, false, P)).toBe(1000 + 72 * HOUR);
  });
  it('reports absence from 15 minutes after the start', () => {
    expect(absenceReportableFrom(0, P)).toBe(15 * 60_000);
  });
});

describe('splitIssueRefund', () => {
  it('gives the student the rounded-down share and the rest is released', () => {
    expect(splitIssueRefund(2000, 50)).toEqual({ refundCents: 1000, remainingCents: 1000 });
    expect(splitIssueRefund(1999, 33)).toEqual({ refundCents: 659, remainingCents: 1340 });
  });
  it('always adds up, for every price and share', () => {
    for (let price = 0; price <= 3000; price += 7) {
      for (let pct = 1; pct <= 99; pct += 1) {
        const { refundCents, remainingCents } = splitIssueRefund(price, pct);
        expect(refundCents + remainingCents).toBe(price);
        expect(refundCents).toBeLessThanOrEqual(price);
      }
    }
  });
  it('splits the remainder the way a normal release does, so the books balance', () => {
    const { remainingCents } = splitIssueRefund(2000, 50);
    const split = splitLessonPrice(remainingCents, 2100, 500);
    expect(split.commissionCents + split.holdbackCents + split.teacherCents).toBe(remainingCents);
  });
  it('refuses a refund of 0 or 100 percent and a fraction', () => {
    expect(() => splitIssueRefund(2000, 0)).toThrow();
    expect(() => splitIssueRefund(2000, 100)).toThrow();
    expect(() => splitIssueRefund(2000, 12.5)).toThrow();
  });
});

describe('evaluateReliability', () => {
  const base = { bookings: 20, absences: 0, cancellations: 0, shortReschedules: 0 };
  it('does not judge a teacher with fewer than 5 bookings', () => {
    expect(
      evaluateReliability({ bookings: 4, absences: 4, cancellations: 4, shortReschedules: 4 }, R),
    ).toEqual({ hidden: false, failing: [] });
  });
  it('keeps a reliable teacher visible', () => {
    expect(evaluateReliability(base, R)).toEqual({ hidden: false, failing: [] });
    expect(evaluateReliability({ ...base, absences: 4, cancellations: 3 }, R).hidden).toBe(false);
  });
  it('hides at 5 absences, at 20% cancellations and at 40% short-notice reschedules', () => {
    expect(evaluateReliability({ ...base, absences: 5 }, R).failing).toEqual(['absences']);
    expect(evaluateReliability({ ...base, cancellations: 4 }, R).failing).toEqual([
      'cancellations',
    ]);
    expect(evaluateReliability({ ...base, cancellations: 3 }, R).hidden).toBe(false);
    expect(evaluateReliability({ ...base, shortReschedules: 8 }, R).failing).toEqual([
      'reschedules',
    ]);
    expect(evaluateReliability({ ...base, shortReschedules: 7 }, R).hidden).toBe(false);
    expect(
      evaluateReliability({ ...base, absences: 6, cancellations: 9, shortReschedules: 9 }, R)
        .failing,
    ).toEqual(['absences', 'cancellations', 'reschedules']);
  });
});

describe('rankingScore', () => {
  const now = Date.UTC(2026, 11, 14);
  const old = now - 400 * DAY;
  it('puts many good ratings above a few perfect ones', () => {
    const many = rankingScore({
      ratingAvg: 4.8,
      ratingCount: 80,
      onTimeUploadRate: 1,
      registeredAt: old,
      now,
    });
    const few = rankingScore({
      ratingAvg: 5,
      ratingCount: 1,
      onTimeUploadRate: 1,
      registeredAt: old,
      now,
    });
    expect(many).toBeGreaterThan(few);
  });
  it('counts reliability and fades the new-teacher boost out over 30 days', () => {
    const base = { ratingAvg: 4.5, ratingCount: 10, registeredAt: old, now };
    expect(rankingScore({ ...base, onTimeUploadRate: 1 })).toBeGreaterThan(
      rankingScore({ ...base, onTimeUploadRate: 0.5 }),
    );
    const fresh = rankingScore({ ...base, onTimeUploadRate: 1, registeredAt: now });
    const month = rankingScore({ ...base, onTimeUploadRate: 1, registeredAt: now - 30 * DAY });
    expect(fresh - month).toBeCloseTo(0.1, 6);
    expect(month).toBeCloseTo(rankingScore({ ...base, onTimeUploadRate: 1 }), 6);
  });
  it('stays between 0 and 1', () => {
    const top = rankingScore({
      ratingAvg: 5,
      ratingCount: 1000,
      onTimeUploadRate: 1,
      registeredAt: now,
      now,
    });
    const bottom = rankingScore({
      ratingAvg: 1,
      ratingCount: 1000,
      onTimeUploadRate: 0,
      registeredAt: old,
      now,
    });
    expect(top).toBeLessThanOrEqual(1);
    expect(bottom).toBeGreaterThanOrEqual(0);
  });
});
