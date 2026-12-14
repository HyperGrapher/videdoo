import type { BookingKind } from '@videdoo/shared';

export interface BookingSearch {
  length?: 25 | 50;
  kind?: BookingKind;
  /** Start of the chosen time, UTC ms. */
  slot?: number;
}

/** `/app/book/:teacherId` with the choices the page starts from (spec §8.4, decision D4). */
export function bookingHref(teacherId: string, search: BookingSearch = {}, hash?: string): string {
  const query = new URLSearchParams();
  if (search.kind) query.set('kind', search.kind);
  if (search.length) query.set('length', String(search.length));
  if (search.slot !== undefined) query.set('slot', String(search.slot));
  const text = query.toString();
  return `/app/book/${teacherId}${text ? `?${text}` : ''}${hash ? `#${hash}` : ''}`;
}

/** The address search of the booking page, with values that do not make sense dropped. */
export function parseBookingSearch(search: Record<string, unknown>): BookingSearch {
  const length = Number(search['length']);
  const slot = Number(search['slot']);
  const kind = search['kind'];
  return {
    ...(length === 25 || length === 50 ? { length } : {}),
    ...(kind === 'trial' || kind === 'single' || kind === 'package' ? { kind } : {}),
    ...(Number.isSafeInteger(slot) && slot > 0 ? { slot } : {}),
  };
}
