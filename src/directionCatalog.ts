
export type InspirationTab = 'flavors' | 'libraries' | 'references' | 'patterns';

export type Specimen = {
  face?: 'sans' | 'serif' | 'mono';
  weight?: number;
  caps?: boolean;
  radius?: 'none' | 'sm' | 'md' | 'lg' | 'full';
  border?: 'none' | 'hair' | 'thick' | 'bevel';
  shadow?: 'none' | 'soft' | 'hard' | 'relief';
  fill?: 'surface' | 'accent' | 'ink' | 'tint' | 'glass';
  density?: 'tight' | 'normal' | 'airy';
  align?: 'start' | 'center';
  [mark: string]: unknown;
};
export type Flavor = { id: string; name: string; group: string; line: string; guidance: string; own?: boolean; specimen?: Specimen; refs?: { title: string; url: string }[] };
type DirectionLink = { title: string; url: string };
type DirectionMode = 'look' | 'anatomy' | 'both';
export type Library = { type: 'library'; id: string; name: string; link?: string; image?: string; kind: string; builtOn: string; styling: string; frameworks: string; license: string; rebuildable: 'yes' | 'partly' | 'no'; mode: DirectionMode; line: string; guidance: string; refs?: DirectionLink[] };
export type Reference = { type: 'reference'; id: string; name: string; link?: string; image?: string; logo?: string; kind: 'system' | 'app'; group: string; platforms: string; mode: DirectionMode; line: string; guidance: string; refs?: DirectionLink[] };
export type Pattern = { type: 'pattern'; id: string; name: string; uses: string[]; line: string; guidance: string; preview?: string; refs?: DirectionLink[] };
export type OwnDirection = { type: 'library' | 'reference' | 'pattern'; id: string; name: string; link: string; line: string; guidance: string; group: 'Yours'; own: true };
export type Site = { id: string; name: string; image?: string; logo?: string; needs: string[]; line: string; link: string; cost: string; terms: string; look: string; setup?: { kind: 'MCP' | 'skill'; how: string; needs: string }; hand?: boolean; ask: string; checked: string };
export type Catalog = {
  groups: string[];
  flavors: Flavor[];
  own: Flavor[];
  max: number;
  libraries: { kinds: { id: string; name: string }[]; list: Library[]; own: OwnDirection[] };
  references: { groups: string[]; list: Reference[]; own: OwnDirection[] };
  patterns: { uses: string[]; list: Pattern[]; own: OwnDirection[] };
  sites: { needs: string[]; list: Site[] };
};

export type Entry =
  | { type: 'flavor'; id: string; name: string; line: string; facets: string[]; own: boolean; data: Flavor }
  | { type: 'library'; id: string; name: string; line: string; facets: string[]; own: boolean; data: Library | OwnDirection }
  | { type: 'reference'; id: string; name: string; line: string; facets: string[]; own: boolean; data: Reference | OwnDirection }
  | { type: 'pattern'; id: string; name: string; line: string; facets: string[]; own: boolean; data: Pattern | OwnDirection };

export const YOURS = 'yours';

export function entriesOf(catalog: Catalog, tab: InspirationTab): Entry[] {
  if (tab === 'flavors') return [...catalog.own, ...catalog.flavors].map((f) => ({ type: 'flavor', id: f.id, name: f.name, line: f.line, facets: [f.own ? YOURS : f.group], own: Boolean(f.own), data: f }));
  if (tab === 'libraries')
    return [...catalog.libraries.own, ...catalog.libraries.list].map((l) => ({ type: 'library', id: l.id, name: l.name, line: l.line, facets: ['own' in l && l.own ? YOURS : (l as Library).kind], own: 'own' in l && Boolean(l.own), data: l }));
  if (tab === 'references')
    return [...catalog.references.own, ...catalog.references.list].map((r) => ({ type: 'reference', id: r.id, name: r.name, line: r.line, facets: ['own' in r && r.own ? YOURS : r.group], own: 'own' in r && Boolean(r.own), data: r }));
  return [...(catalog.patterns?.own || []), ...(catalog.patterns?.list || [])].map((p) => ({ type: 'pattern', id: p.id, name: p.name, line: p.line, facets: 'own' in p && p.own ? [YOURS] : (p as Pattern).uses || [], own: 'own' in p && Boolean(p.own), data: p }));
}

export const MODE_WORDS: Record<DirectionMode, string> = { look: 'Brings its look', anatomy: 'Brings its anatomy', both: 'Brings anatomy and look' };
export const REBUILD_WORDS: Record<Library['rebuildable'], string> = { yes: 'Rebuildable: yes', partly: 'Rebuildable: partly', no: 'Rebuildable: no' };
export const httpLink = (url: string) => /^https?:\/\/\S+$/i.test(url.trim());
export const linkText = (url: string) => {
  try {
    const u = new URL(url);
    return (u.host + u.pathname).replace(/^www\./, '').replace(/\/$/, '');
  } catch {
    return url;
  }
};

