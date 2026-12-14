export const MOVEMENT_GROUPS = ['earned', 'payouts', 'other'] as const;
export type MovementGroup = (typeof MOVEMENT_GROUPS)[number];

const EARNED = new Set(['escrow_release', 'holdback_release']);
const PAYOUTS = new Set(['payout_request', 'payout_paid', 'payout_reject']);

/** Which filter chip a wallet movement belongs to on the earnings page. */
export function movementGroup(type: string): MovementGroup {
  if (EARNED.has(type)) return 'earned';
  if (PAYOUTS.has(type)) return 'payouts';
  return 'other';
}

/** The movements in a group, or all of them when none is chosen. */
export function movementsInGroup<T extends { type: string }>(
  movements: readonly T[],
  group: MovementGroup | undefined,
): T[] {
  return group === undefined
    ? [...movements]
    : movements.filter((m) => movementGroup(m.type) === group);
}
