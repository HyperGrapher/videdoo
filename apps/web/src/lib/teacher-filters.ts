import type { TeacherSearchParams } from '@videdoo/shared';

/** The filters that show as removable chips (the text search and the sort have their own controls). */
export const FILTER_KEYS = [
  'language',
  'type',
  'specialty',
  'speaks',
  'minPrice',
  'maxPrice',
] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

export function activeFilterKeys(search: TeacherSearchParams): FilterKey[] {
  return FILTER_KEYS.filter((key) => search[key] !== undefined);
}

/** The address without one filter. */
export function withoutFilter(search: TeacherSearchParams, key: FilterKey): TeacherSearchParams {
  return { ...search, [key]: undefined };
}

/** The address without any filter: the text search and the sort stay. */
export function withoutFilters(search: TeacherSearchParams): TeacherSearchParams {
  return { q: search.q, sort: search.sort };
}

/** Whether a card slot or filter change should start the list again from the first page. */
export function searchKey(search: TeacherSearchParams): string {
  return JSON.stringify([
    search.q,
    search.language,
    search.type,
    search.specialty,
    search.speaks,
    search.minPrice,
    search.maxPrice,
    search.sort,
  ]);
}

/** The package of results a "Show more" click reveals. */
export const PAGE_SIZE = 10;
