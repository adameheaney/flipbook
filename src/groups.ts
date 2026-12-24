export const GROUP_MAX = 40;

type Grouped = { spec: { group?: unknown } };

export function groupOf(item: Grouped): string {
  const g = item.spec?.group;
  return typeof g === 'string' ? g.trim() : '';
}

export const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' }) || a.localeCompare(b);

export function groupItems<T extends Grouped>(items: T[]): { groups: { name: string; items: T[] }[]; ungrouped: T[] } {
  const found = new Map<string, T[]>();
  const ungrouped: T[] = [];
  for (const item of items) {
    const g = groupOf(item);
    if (!g) {
      ungrouped.push(item);
      continue;
    }
    const list = found.get(g);
    if (list) list.push(item);
    else found.set(g, [item]);
  }
  const groups = [...found.entries()].sort(([a], [b]) => byName(a, b)).map(([name, list]) => ({ name, items: list }));
  return { groups, ungrouped };
}

export function groupNames(items: Grouped[]): string[] {
  return [...new Set(items.map(groupOf).filter(Boolean))].sort(byName);
}

