import { describe, expect, it } from 'vitest';
import { activeFilterKeys, searchKey, withoutFilter, withoutFilters } from './teacher-filters';

const base = { sort: 'recommended' as const };

describe('teacher filters', () => {
  it('lists the filters that are set, not the text or the sort', () => {
    expect(activeFilterKeys(base)).toEqual([]);
    expect(
      activeFilterKeys({ ...base, q: 'exam', language: 'tr', maxPrice: 10, sort: 'priceAsc' }),
    ).toEqual(['language', 'maxPrice']);
  });

  it('removes one filter or all of them and keeps the text and sort', () => {
    const search = { ...base, q: 'exam', language: 'tr' as const, type: 'community' as const };
    expect(withoutFilter(search, 'language')).toMatchObject({ q: 'exam', type: 'community' });
    expect(withoutFilter(search, 'language').language).toBeUndefined();
    expect(withoutFilters({ ...search, sort: 'priceDesc' })).toEqual({
      q: 'exam',
      sort: 'priceDesc',
    });
  });

  it('gives another key when anything that changes the list changes', () => {
    expect(searchKey(base)).toBe(searchKey({ ...base }));
    expect(searchKey(base)).not.toBe(searchKey({ ...base, language: 'de' }));
    expect(searchKey(base)).not.toBe(searchKey({ ...base, sort: 'priceAsc' }));
  });
});
