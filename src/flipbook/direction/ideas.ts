import type { PinType } from '../../board.ts';
import { MODE_WORDS, REBUILD_WORDS, YOURS, entriesOf, httpLink, type Catalog, type Entry, type Library, type Pattern, type Reference } from '../../directionCatalog.ts';

export type IdeaTab = 'flavors' | 'libraries' | 'references' | 'patterns';
export const IDEA_TABS: { id: IdeaTab; label: string }[] = [{ id: 'flavors', label: 'Flavors' }, { id: 'libraries', label: 'Libraries' }, { id: 'references', label: 'References' }, { id: 'patterns', label: 'Patterns' }];
export const TYPE_OF: Record<IdeaTab, PinType> = { flavors: 'flavor', libraries: 'library', references: 'reference', patterns: 'pattern' };

export function groupsOf(catalog: Catalog, tab: IdeaTab): { id: string; label: string }[] {
  const plain = (list: string[]) => list.map((g) => ({ id: g, label: g }));
  const groups = tab === 'flavors' ? plain(catalog.groups) : tab === 'references' ? plain(catalog.references.groups) : tab === 'patterns' ? plain(catalog.patterns.uses) : catalog.libraries.kinds.map((k) => ({ id: k.id, label: k.name }));
  const used = new Set(entriesOf(catalog, tab).flatMap((e) => e.facets));
  return [{ id: YOURS, label: 'Yours' }, ...groups].filter((g) => used.has(g.id));
}

export function tagsOf(e: Entry, catalog: Catalog): string[] {
  const tab = IDEA_TABS.find((t) => TYPE_OF[t.id] === e.type)!.id;
  const groups = groupsOf(catalog, tab);
  return e.facets.map((f) => groups.find((g) => g.id === f)?.label ?? f);
}

export const allIdeas = (catalog: Catalog): Entry[] => IDEA_TABS.flatMap((t) => entriesOf(catalog, t.id));

export function ideasShown(catalog: Catalog, tab: IdeaTab, group: string, find: string): Entry[] {
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return entriesOf(catalog, tab).filter((e) => !group || e.facets.includes(group));
  const hay = (e: Entry) => [e.type, e.name, e.id, e.line, ...e.facets, e.data.guidance].join(' ').toLowerCase();
  return allIdeas(catalog).filter((e) => words.every((w) => hay(e).includes(w)));
}

export const linkOf = (e: Entry) => {
  const link = 'link' in e.data ? (e.data.link ?? '') : '';
  return httpLink(link) ? link : '';
};

export function traitsOf(e: Entry, catalog: Catalog): string[] {
  if (e.own) return ['Your own'];
  if (e.type === 'flavor') return [e.data.group];
  if (e.type === 'pattern') return (e.data as Pattern).uses;
  if (e.type === 'library') {
    const l = e.data as Library;
    return [catalog.libraries.kinds.find((k) => k.id === l.kind)?.name ?? l.kind, l.builtOn && `Built on ${l.builtOn}`, l.styling, l.frameworks, l.license, REBUILD_WORDS[l.rebuildable], MODE_WORDS[l.mode]].filter(Boolean);
  }
  const r = e.data as Reference;
  return [r.kind === 'system' ? 'Design system' : 'App', r.group === 'Design systems' ? '' : r.group, r.platforms, MODE_WORDS[r.mode]].filter(Boolean);
}

export const saidIn = (guidance: string) => guidance.split(/\s+(?=[A-Z][a-z]+(?: [a-z]+){0,2}: )/).filter(Boolean);

export function urlIn(text: string): string {
  const first = text.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('#')) ?? '';
  return httpLink(first) && first.length <= 300 ? first : '';
}
