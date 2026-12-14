/** Lower case without accents, so "Elif Sahin" finds "Elif Şahin" and "ISIK" finds "ışık". */
function fold(text: string): string {
  return text.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
}

/** The students whose name contains every word of the search (spec §9.6: client-side). */
export function filterByName<T extends { name: string }>(
  students: readonly T[],
  query: string,
): T[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...students];
  return students.filter((student) => {
    const name = fold(student.name);
    return words.every((word) => name.includes(word));
  });
}
