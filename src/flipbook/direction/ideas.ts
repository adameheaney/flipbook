import type { PinType } from '../../board.ts';
import { MODE_WORDS, REBUILD_WORDS, YOURS, entriesOf, httpLink, type Catalog, type Entry, type Library, type Pattern, type Reference } from '../../directionCatalog.ts';

export type IdeaTab = 'flavors' | 'libraries' | 'references' | 'patterns';
export const IDEA_TABS: { id: IdeaTab; label: string }[] = [{ id: 'flavors', label: 'Flavors' }, { id: 'libraries', label: 'Libraries' }, { id: 'references', label: 'References' }, { id: 'patterns', label: 'Patterns' }];
export const TYPE_OF: Record<IdeaTab, PinType> = { flavors: 'flavor', libraries: 'library', references: 'reference', patterns: 'pattern' };

type Heard = { entry: Entry; heard: string };
const read = new WeakMap<Catalog, Heard[]>();
function heardIn(catalog: Catalog): Heard[] {
  let all = read.get(catalog);
  if (!all) read.set(catalog, (all = IDEA_TABS.flatMap((t) => entriesOf(catalog, t.id)).map((e) => ({ entry: e, heard: [e.type, e.name, e.id, e.line, ...e.facets, e.data.guidance].join(' ').toLowerCase() }))));
  return all;
}

export const allIdeas = (catalog: Catalog): Entry[] => heardIn(catalog).map((h) => h.entry);
const ideasOn = (catalog: Catalog, tab: IdeaTab) => allIdeas(catalog).filter((e) => e.type === TYPE_OF[tab]);

type Named = { id: string; label: string };

function namedGroups(catalog: Catalog, tab: IdeaTab): Named[] {
  const plain = (list: string[]) => list.map((g) => ({ id: g, label: g }));
  const groups = tab === 'flavors' ? plain(catalog.groups) : tab === 'references' ? plain(catalog.references.groups) : tab === 'patterns' ? plain(catalog.patterns.uses) : catalog.libraries.kinds.map((k) => ({ id: k.id, label: k.name }));
  return [{ id: YOURS, label: 'Yours' }, ...groups];
}

export function groupsOf(catalog: Catalog, tab: IdeaTab): Named[] {
  const used = new Set(ideasOn(catalog, tab).flatMap((e) => e.facets));
  return namedGroups(catalog, tab).filter((g) => used.has(g.id));
}

export function tagsOf(e: Entry, catalog: Catalog): string[] {
  const tab = IDEA_TABS.find((t) => TYPE_OF[t.id] === e.type)!.id;
  const groups = namedGroups(catalog, tab);
  return e.facets.map((f) => groups.find((g) => g.id === f)?.label ?? f);
}

export function ideasShown(catalog: Catalog, tab: IdeaTab, group: string, find: string): Entry[] {
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return ideasOn(catalog, tab).filter((e) => !group || e.facets.includes(group));
  return heardIn(catalog).filter((h) => words.every((w) => h.heard.includes(w))).map((h) => h.entry);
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
