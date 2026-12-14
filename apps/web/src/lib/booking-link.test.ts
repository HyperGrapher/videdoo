import { describe, expect, it } from 'vitest';
import { bookingHref, parseBookingSearch } from './booking-link';

describe('booking link', () => {
  it('writes only the choices that are set', () => {
    expect(bookingHref('abc')).toBe('/app/book/abc');
    expect(bookingHref('abc', { kind: 'trial', length: 25, slot: 1_800_000_000_000 })).toBe(
      '/app/book/abc?kind=trial&length=25&slot=1800000000000',
    );
    expect(bookingHref('abc', {}, 'packages')).toBe('/app/book/abc#packages');
  });

  it('reads them back and drops what does not make sense', () => {
    expect(parseBookingSearch({ kind: 'trial', length: '50', slot: '1800000000000' })).toEqual({
      kind: 'trial',
      length: 50,
      slot: 1_800_000_000_000,
    });
    expect(parseBookingSearch({ kind: 'gift', length: 30, slot: -4 })).toEqual({});
    expect(parseBookingSearch({ slot: 'soon' })).toEqual({});
  });
});
