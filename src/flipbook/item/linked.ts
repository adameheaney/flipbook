export type Library = { picked?: boolean; shown: number; new: number; changed: number; gone: number; scenes?: number; goneNames?: string[] };
export type LeftOut = { id: string; name: string; file: string; hint: string; places: number; fresh: boolean };
export type Linked = { library: Library | null; ready: boolean; leftOut: LeftOut[] };
export type News = { title: string; line: string; update?: boolean } | null;

const some = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const FEW = 12;
export const waitsForPick = (linked: Linked | null | undefined) => Boolean(linked?.ready && linked.library?.picked === false && linked.leftOut.length > FEW);
const SYNC_FIRST = 'Sync first, so your agent picks the building blocks.';

export function newsOf(library: Library | null | undefined, ready: boolean, waits = false): News {
  if (!library || !ready) return null;
  const { shown, new: fresh, changed, gone, scenes } = library;
  const noun = scenes ? 'design' : 'component';
  const goneToo = gone ? ` ${some(gone, noun)} listed here ${gone === 1 ? 'is' : 'are'} gone from it.` : '';
  if (!waits && !shown && !scenes && fresh) return { title: `Your app has ${some(fresh, 'component')}`, line: `Sync to bring in the building blocks, or add them yourself under Left out.${goneToo}` };
  const also = [changed && fresh && `${fresh} new under Left out.`, (changed || fresh) && gone && `${gone} more ${gone === 1 ? 'is' : 'are'} gone from it.`].filter(Boolean).join(' ');
  if (waits && !changed) return { title: shown || scenes ? `${some(fresh, 'more component')} in your app` : `Your app has ${some(fresh, 'component')}`, line: `${SYNC_FIRST}${goneToo}` };
  if (changed) return { title: `${some(changed, noun)} changed in your app`, line: also || 'They’re drawn from the app’s own files. This updates their props.', update: true };
  if (fresh) return { title: `${some(fresh, 'new component')} in your app`, line: ['Sync to have your agent pick, or add what you want under Left out.', also].filter(Boolean).join(' ') };
  if (gone) return { title: `${some(gone, noun)} gone from your app`, line: `${gone === 1 ? 'It’s' : 'They’re'} still listed here. Sync to see which, then delete what you no longer want.` };
  return null;
}

export function pickLine(linked: Linked | null | undefined): string {
  if (!waitsForPick(linked)) return '';
  const byName = 'To add one yourself, find it by name.';
  return newsOf(linked!.library, true, true)?.update ? `${SYNC_FIRST} ${byName}` : byName;
}

export const addedText = (name: string, unstyled?: boolean) => `${name} added${unstyled ? ', but your app’s styles aren’t loaded here, so it may look unstyled. Sync with your agent to fix that' : ''}`;

const TITLES: Record<string, string> = { 'building block': 'Building blocks', 'app shell': 'App shell', 'page part': 'Parts of a page', 'one job': 'For one job' };
export type LeftOutGroup = { title: string; items: LeftOut[]; fresh: number; open: boolean };

export function leftOutGroups(all: LeftOut[], find: string): LeftOutGroup[] {
  const text = find.trim().toLowerCase();
  const items = text ? all.filter((c) => `${c.name.replace(/([a-z\d])([A-Z])/g, '$1 $2')} ${c.name}`.toLowerCase().includes(text)) : all;
  const fresh = (list: LeftOut[]) => list.filter((c) => c.fresh).length;
  if (items.length <= FEW) return items.length ? [{ title: '', items, fresh: fresh(items), open: true }] : [];
  const groups = Object.entries(TITLES).map(([hint, title]) => ({ title, hint, items: items.filter((c) => c.hint === hint).sort((a, b) => Number(b.fresh) - Number(a.fresh)) })).filter((g) => g.items.length);
  return groups.map(({ title, hint, items: own }) => ({ title, items: own, fresh: fresh(own), open: Boolean(text) || groups.length === 1 || hint === 'building block' }));
}
