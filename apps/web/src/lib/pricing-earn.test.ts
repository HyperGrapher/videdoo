import { describe, expect, it } from 'vitest';
import { percentOf, youEarnCents } from './pricing-earn';

describe('youEarnCents', () => {
  it('is the price minus the commission, holdback included', () => {
    // 20 credits at 21 %: commission 4.20 credits, so 15.80 are earned.
    expect(youEarnCents(2000, 2100, 500)).toBe(1580);
  });

  it('is the whole price when there is no commission (trials)', () => {
    expect(youEarnCents(1500, 0, 500)).toBe(1500);
  });

  it('rounds the commission down to a cent, like the ledger does', () => {
    // 10.01 credits at 21 %: floor(1001 x 0.21) = 210 cents of commission.
    expect(youEarnCents(1001, 2100, 500)).toBe(1001 - 210);
  });
});

describe('percentOf', () => {
  it('turns basis points into a percentage', () => {
    expect(percentOf(2100)).toBe(21);
    expect(percentOf(1950)).toBe(19.5);
    expect(percentOf(0)).toBe(0);
  });
});
