import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY, resolvePolicy } from './policy';
import { checkPolicy } from './policy-check';

const paths = (overrides: Parameters<typeof resolvePolicy>[0]) =>
  checkPolicy(resolvePolicy(overrides)).map((p) => `${p.path}:${p.reason}`);

describe('checkPolicy', () => {
  it('accepts the defaults', () => {
    expect(checkPolicy(DEFAULT_POLICY)).toEqual([]);
  });

  it('refuses a commission over 100%, a negative number and a fraction', () => {
    expect(
      paths({ commissionBp: { ...DEFAULT_POLICY.commissionBp, single: 10_001 } }),
    ).toEqual(['commissionBp.single:too_large']);
    expect(paths({ holdbackBp: -1 })).toEqual(['holdbackBp:negative']);
    expect(paths({ holdbackBp: 5.5 })).toEqual(['holdbackBp:not_whole']);
    expect(paths({ maxPackageDiscountPct: 101 })).toEqual(['maxPackageDiscountPct:too_large']);
  });

  it('checks the values that depend on each other', () => {
    expect(
      paths({
        priceLimitsCents: {
          ...DEFAULT_POLICY.priceLimitsCents,
          community: { min: 5000, max: 1000 },
        },
      }),
    ).toEqual(['priceLimitsCents.community.max:order']);
    expect(paths({ payoutMinCents: 3050 })).toEqual(['payoutMinCents:not_whole']);
    expect(paths({ topUpPacksCredits: [] })).toEqual(['topUpPacksCredits:list']);
    expect(paths({ topUpPacksCredits: [25, 10] })).toEqual(['topUpPacksCredits:order']);
    expect(paths({ currencyRates: { EUR: 1, USD: 0, TRY: 50 } })).toEqual([
      'currencyRates.USD:rate',
    ]);
  });
});
