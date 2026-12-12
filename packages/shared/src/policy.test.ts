import { describe, expect, it } from 'vitest';
import { creditsToCents } from './money';
import { DEFAULT_POLICY, resolvePolicy } from './policy';

describe('DEFAULT_POLICY', () => {
  it('has the numbers from plan/04', () => {
    expect(DEFAULT_POLICY.commissionBp).toEqual({
      trial: 0,
      single: 2100,
      pack5: 1900,
      pack10: 1700,
      pack15: 1500,
      pack20: 1500,
    });
    expect(DEFAULT_POLICY.holdbackBp).toBe(500);
    expect(DEFAULT_POLICY.payoutMinCents).toBe(creditsToCents(30));
    expect(DEFAULT_POLICY.topUpPacksCredits).toEqual([10, 25, 50, 100]);
    expect(DEFAULT_POLICY.currencyRates).toEqual({ EUR: 1, USD: 1, TRY: 50 });
    expect(DEFAULT_POLICY.maxPackageDiscountPct).toBe(30);
    expect(DEFAULT_POLICY.priceLimitsCents.professional).toEqual({ min: 1000, max: 12_000 });
    expect(DEFAULT_POLICY.priceLimitsCents.community).toEqual({ min: 500, max: 12_000 });
  });
});

describe('resolvePolicy', () => {
  it('returns the defaults without overrides', () => {
    expect(resolvePolicy(null)).toEqual(DEFAULT_POLICY);
    expect(resolvePolicy(undefined)).toEqual(DEFAULT_POLICY);
    expect(resolvePolicy({})).toEqual(DEFAULT_POLICY);
  });

  it('replaces only the groups that are set', () => {
    const policy = resolvePolicy({ payoutMinCents: 5000, topUpPacksCredits: [5, 20] });
    expect(policy.payoutMinCents).toBe(5000);
    expect(policy.topUpPacksCredits).toEqual([5, 20]);
    expect(policy.commissionBp).toEqual(DEFAULT_POLICY.commissionBp);
  });

  it('ignores undefined values from the database', () => {
    expect(resolvePolicy({ holdbackBp: undefined }).holdbackBp).toBe(500);
  });

  it('does not change the defaults', () => {
    resolvePolicy({ holdbackBp: 1 });
    expect(DEFAULT_POLICY.holdbackBp).toBe(500);
  });
});
