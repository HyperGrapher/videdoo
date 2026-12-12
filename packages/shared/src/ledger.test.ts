import { describe, expect, it } from 'vitest';
import { accountKeys, mayGoNegative, parseAccountKey } from './ledger';

describe('parseAccountKey', () => {
  it('round-trips every key the builders produce', () => {
    expect(parseAccountKey(accountKeys.studentWallet('k17abc'))).toEqual({
      kind: 'student_wallet',
      ownerId: 'k17abc',
    });
    expect(parseAccountKey(accountKeys.teacherWallet('k17abc'))).toEqual({
      kind: 'teacher_wallet',
      ownerId: 'k17abc',
    });
    expect(parseAccountKey(accountKeys.package('p1'))).toEqual({ kind: 'package', refId: 'p1' });
    expect(parseAccountKey(accountKeys.escrow('l1'))).toEqual({ kind: 'escrow', refId: 'l1' });
    expect(parseAccountKey(accountKeys.holdback('l1'))).toEqual({ kind: 'holdback', refId: 'l1' });
    expect(parseAccountKey(accountKeys.payout('x9'))).toEqual({ kind: 'payout', refId: 'x9' });
    expect(parseAccountKey(accountKeys.platformRevenue)).toEqual({ kind: 'platform_revenue' });
    expect(parseAccountKey(accountKeys.platformPromo)).toEqual({ kind: 'platform_promo' });
    expect(parseAccountKey(accountKeys.clearingSimulated)).toEqual({ kind: 'clearing' });
    expect(parseAccountKey('clearing:stripe')).toEqual({ kind: 'clearing' });
  });

  it('rejects keys that are not ours', () => {
    for (const key of [
      '',
      'wallet',
      'student::wallet',
      'student:a:b:wallet',
      'student:a',
      'teacher:a:wallet:extra',
      'platform:other',
      'clearing:',
      'Clearing:simulated',
      'escrow:',
    ]) {
      expect(parseAccountKey(key)).toBeNull();
    }
  });
});

describe('mayGoNegative', () => {
  it('allows only the outside world and the goodwill pool', () => {
    expect(mayGoNegative('clearing')).toBe(true);
    expect(mayGoNegative('platform_promo')).toBe(true);
    for (const kind of [
      'student_wallet',
      'teacher_wallet',
      'package',
      'escrow',
      'holdback',
      'payout',
      'platform_revenue',
    ] as const) {
      expect(mayGoNegative(kind)).toBe(false);
    }
  });
});
