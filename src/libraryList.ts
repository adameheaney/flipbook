import { groupItems } from './groups.ts';

type Listed = { name: string; spec: { group?: unknown } };

export const OTHER_GROUP = 'other';

export type LibrarySection<T> = { id: string; label: string; items: T[] };

export function librarySections<T extends Listed>(items: T[]): LibrarySection<T>[] {
  const { groups, ungrouped } = groupItems(items);
  if (!groups.length) return [{ id: '', label: '', items }];
  const out: LibrarySection<T>[] = groups.map((g) => ({ id: `group:${g.name}`, label: g.name, items: g.items }));
  if (ungrouped.length) out.push({ id: OTHER_GROUP, label: 'Other', items: ungrouped });
  return out;
}

