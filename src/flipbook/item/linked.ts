export type Library = { shown: number; new: number; changed: number; gone: number; scenes?: number; goneNames?: string[] };
export type LeftOut = { id: string; name: string; file: string; hint: string; places: number; fresh: boolean };
export type Linked = { library: Library | null; ready: boolean; leftOut: LeftOut[] };
export type News = { title: string; line: string; update?: boolean } | null;

const some = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function newsOf(library: Library | null | undefined, ready: boolean): News {
  if (!library || !ready) return null;
  const { shown, new: fresh, changed, gone, scenes } = library;
  const noun = scenes ? 'design' : 'component';
  if (!shown && !scenes && fresh) return { title: `Your app has ${some(fresh, 'component')}`, line: `Sync to bring in the building blocks, or add them yourself under Left out.${gone ? ` ${some(gone, noun)} listed here ${gone === 1 ? 'is' : 'are'} gone from it.` : ''}` };
  const also = [changed && fresh && `${fresh} new under Left out.`, (changed || fresh) && gone && `${gone} more ${gone === 1 ? 'is' : 'are'} gone from it.`].filter(Boolean).join(' ');
  if (changed) return { title: `${some(changed, noun)} changed in your app`, line: also || 'They’re drawn from the app’s own files. This updates their props.', update: true };
  if (fresh) return { title: `${some(fresh, 'new component')} in your app`, line: ['Sync to have your agent pick, or add what you want under Left out.', also].filter(Boolean).join(' ') };
  if (gone) return { title: `${some(gone, noun)} gone from your app`, line: `${gone === 1 ? 'It’s' : 'They’re'} still listed here. Sync to see which, then delete what you no longer want.` };
  return null;
}

const TITLES: Record<string, string> = { 'app shell': 'App shell', 'building block': 'Building blocks', 'page part': 'Parts of a page', 'one job': 'For one job' };
const FEW = 12;

export function leftOutGroups(all: LeftOut[], find: string): { title: string; items: LeftOut[] }[] {
  const text = find.trim().toLowerCase();
  const items = text ? all.filter((c) => `${c.name.replace(/([a-z\d])([A-Z])/g, '$1 $2')} ${c.name}`.toLowerCase().includes(text)) : all;
  if (items.length <= FEW) return items.length ? [{ title: '', items }] : [];
  return [
    { title: 'New', items: items.filter((c) => c.fresh) },
    ...Object.entries(TITLES).map(([hint, title]) => ({ title, items: items.filter((c) => c.hint === hint && !c.fresh) })),
  ].filter((g) => g.items.length);
}
