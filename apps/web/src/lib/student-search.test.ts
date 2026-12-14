import { describe, expect, it } from 'vitest';
import { filterByName } from './student-search';

const students = [{ name: 'Elif Şahin' }, { name: 'Ela Student' }, { name: 'Işık Demir' }];

describe('filterByName', () => {
  it('returns everyone for an empty search', () => {
    expect(filterByName(students, '')).toHaveLength(3);
    expect(filterByName(students, '   ')).toHaveLength(3);
  });

  it('ignores case and accents', () => {
    expect(filterByName(students, 'sahin')).toEqual([{ name: 'Elif Şahin' }]);
    expect(filterByName(students, 'ISIK')).toEqual([{ name: 'Işık Demir' }]);
  });

  it('needs every word, in any order', () => {
    expect(filterByName(students, 'student ela')).toEqual([{ name: 'Ela Student' }]);
    expect(filterByName(students, 'ela zzz')).toEqual([]);
  });
});
