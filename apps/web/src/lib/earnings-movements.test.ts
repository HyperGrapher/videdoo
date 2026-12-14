import { describe, expect, it } from 'vitest';
import { movementGroup, movementsInGroup } from './earnings-movements';

describe('movementGroup', () => {
  it('puts lesson money in earned and payout steps in payouts', () => {
    expect(movementGroup('escrow_release')).toBe('earned');
    expect(movementGroup('holdback_release')).toBe('earned');
    expect(movementGroup('payout_request')).toBe('payouts');
    expect(movementGroup('payout_paid')).toBe('payouts');
    expect(movementGroup('payout_reject')).toBe('payouts');
  });

  it('keeps everything else, including types it has never seen, in other', () => {
    expect(movementGroup('admin_adjust')).toBe('other');
    expect(movementGroup('something_new')).toBe('other');
  });
});

describe('movementsInGroup', () => {
  const rows = [{ type: 'escrow_release' }, { type: 'payout_request' }, { type: 'admin_adjust' }];

  it('returns every movement when no group is chosen', () => {
    expect(movementsInGroup(rows, undefined)).toHaveLength(3);
  });

  it('returns only the chosen group', () => {
    expect(movementsInGroup(rows, 'payouts')).toEqual([{ type: 'payout_request' }]);
    expect(movementsInGroup(rows, 'other')).toEqual([{ type: 'admin_adjust' }]);
  });
});
