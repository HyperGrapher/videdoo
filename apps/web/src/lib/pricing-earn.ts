import { splitLessonPrice } from '@videdoo/shared';

/**
 * What a teacher earns from a lesson at a price: the price minus the commission. The holdback is
 * released to the teacher later, so it counts (the same figure the request card shows). The split
 * itself comes from the shared money code; nothing here rounds on its own.
 */
export function youEarnCents(priceCents: number, commissionBp: number, holdbackBp: number): number {
  const split = splitLessonPrice(priceCents, commissionBp, holdbackBp);
  return split.teacherCents + split.holdbackCents;
}

/** A commission rate in basis points as a percentage for the page: 2100 → 21, 1950 → 19.5. */
export function percentOf(basisPoints: number): number {
  return basisPoints / 100;
}
