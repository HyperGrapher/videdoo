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

/**
 * "Book again" with a teacher: the booking page opens on what the student last used with them, a
 * lesson from their package when one is left, else a single lesson at the length it is priced in.
 */
export function bookAgainHref(teacher: {
  profileId: string;
  lessonPrice: { minutes: number } | null;
  package: { lessonsLeft: number; durationMin: number } | null;
}): string {
  const pkg = teacher.package && teacher.package.lessonsLeft > 0 ? teacher.package : null;
  const length = pkg?.durationMin ?? teacher.lessonPrice?.minutes;
  return bookingHref(teacher.profileId, {
    kind: pkg ? 'package' : 'single',
    ...(length === 25 || length === 50 ? { length } : {}),
  });
}
