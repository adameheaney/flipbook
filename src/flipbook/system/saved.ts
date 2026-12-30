import { folderSlug } from '../../../server/folderSlug.js';
import type { Kind, Token } from '../../types';
import { dayOf } from '../item/history.ts';
import { spoken } from '../shell/places.ts';
import type { Workspace } from '../shell/live.ts';
import { BEGIN, type Begin } from '../setup/begin.ts';

export type Named = { kind: Kind; name: string };
export type Color = { name: string; light: string; dark: string };
export type System = { id: string; name: string; savedAt: string | null; from: { name: string; path?: string } | null; path: string; colors: Color[]; look?: Record<Mode, Record<string, string>>; fonts: string[]; items: (Named & { description: string })[]; tokens: number; rules: number; open: boolean; usedHere?: string; broken?: string };
export type Systems = { systems: System[] };
export const usable = (systems: System[] | undefined) => (systems ?? []).filter((s) => !s.broken);
export const holding = (systems: System[] | undefined, kind: Kind) => usable(systems).filter((s) => !s.open && s.items.some((x) => x.kind === kind));
export type Way = { path: string | null; name: string };
export function wayOut({ recent }: Pick<Workspace, 'recent'>, from: string | null | undefined): Way {
  const there = recent.filter((x) => x.path && x.exists !== false);
  const at = from === null ? undefined : (there.find((x) => x.path === from) ?? there[0]);
  return at ? { path: at.path, name: at.name } : { path: null, name: 'the sample workspace' };
}
export type Offer = { name: string; tokens: number; rules: number; product: boolean; items: (Named & { linked: boolean; needs: string[] })[] };
export type Saved = { id: string; name: string; replaced: boolean; saved: Named[]; leftOut: (Named & { why: string })[]; lostFonts?: string[]; unstyled: { name: string; missing: string[]; byName?: boolean }[] };
export type State = 'new' | 'same' | 'update' | 'edited' | 'clash' | 'removed' | 'blocked';
export type Item = Named & { key: string; needs: string[] };
export type PlanItem = Item & { state: State; uses?: string };
export type Value = { value: string; dark?: string };
export type PlanToken = { key: string; path: string; name: string; type: string; theirs: Value; mine?: Value; state: State };
export type PlanRule = { key: string; id: string; title: string; state: State };
export type Plan = { id: string; name: string; items: PlanItem[]; tokens: PlanToken[]; rules: PlanRule[] };
export type Added = { name: string; added: Named[]; updated: Named[]; kept: (Named & { why: string })[]; tokens: number; tokensKept: number; rules: number; fonts: string[]; lostFonts?: string[]; packages: string[] };
export type Mode = 'light' | 'dark';

const KINDS: { kind: Kind; title: string; one: string; many: string }[] = [
  { kind: 'component', title: 'Components', one: 'component', many: 'components' },
  { kind: 'shell', title: 'App shells', one: 'app shell', many: 'app shells' },
  { kind: 'page', title: 'Scenes', one: 'scene', many: 'scenes' },
];

export const shortCounts = (s: System) => [...countParts(s.items), ...(s.tokens ? [some(s.tokens, 'token')] : []), ...(s.items.length || s.tokens || !s.rules ? [] : [some(s.rules, 'rule')])].slice(0, 3).join(' · ') || 'Nothing in it';
const some = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const listed = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? ''));
export const few = (names: string[], most = 4) => listed(names.length > most ? [...names.slice(0, most), `${names.length - most} more`] : names);
const unstopped = (text: string) => text.trim().replace(/\.$/, '');

export const keyOf = ({ kind, name }: Named) => `${kind}/${name}`;
export const nameOfKey = (key: string) => spoken(key.slice(key.indexOf('/') + 1));
export const withKeys = <T extends Named>(items: T[]) => items.map((x) => ({ ...x, key: keyOf(x) }));

export const byKind = <T extends Named>(items: T[]) =>
  KINDS.map(({ kind, title }) => ({ kind, title, items: items.filter((x) => x.kind === kind).sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.items.length);

const countParts = (items: Named[]) => KINDS.map(({ kind, one, many }) => [items.filter((x) => x.kind === kind).length, one, many] as const).filter(([n]) => n).map(([n, one, many]) => some(n, one, many));
export const countsLine = ({ items, tokens, rules }: { items: Named[]; tokens: number; rules: number }) =>
  listed([...countParts(items), ...(tokens ? [some(tokens, 'token')] : []), ...(rules ? [some(rules, 'rule')] : [])]) || 'Nothing in it';

const said = (day: string) => (/^(Today|Yesterday)$/.test(day) ? day.toLowerCase() : `on ${day}`);
export function savedLine({ savedAt, from }: Pick<System, 'savedAt' | 'from'>, now = Date.now()): string {
  const day = dayOf(savedAt ?? undefined, now);
  return ['Saved', day && said(day), from?.name && `from ${from.name}`].filter(Boolean).join(' ');
}
export function usedLine(usedHere: string | undefined, now = Date.now()): string {
  const day = dayOf(usedHere, now);
  return day ? `Used in this project, last ${said(day)}` : '';
}

export function reach(items: Item[], keys: Iterable<string>): Set<string> {
  const known = new Map(items.map((x) => [x.key, x]));
  const out = new Set<string>();
  const queue = [...keys];
  for (const key of queue) {
    if (out.has(key) || !known.has(key)) continue;
    out.add(key);
    queue.push(...known.get(key)!.needs);
  }
  return out;
}
export const bringsOf = (items: Item[], key: string) => [...reach(items, [key])].filter((k) => k !== key);

export type Change = { on: Set<string>; also: string[]; picked: boolean; key: string };
const any = () => true;

export function toggled(items: Item[], on: Set<string>, key: string, comes: (key: string) => boolean = any): Change {
  if (!on.has(key)) {
    const also = bringsOf(items, key).filter((k) => !on.has(k) && comes(k));
    return { on: new Set([...on, key, ...also]), also, picked: true, key };
  }
  const also = [...on].filter((k) => k !== key && bringsOf(items, k).includes(key));
  return { on: new Set([...on].filter((k) => k !== key && !also.includes(k))), also, picked: false, key };
}

export function changeLine({ also, picked, key }: Change): string {
  if (!also.length) return '';
  const names = few(also.map(nameOfKey), 6);
  return picked ? `Also picked ${names}, which ${nameOfKey(key)} needs.` : `Also took off ${names}, which ${also.length === 1 ? 'needs' : 'need'} ${nameOfKey(key)}.`;
}
export const bringsLine = (items: Item[], key: string) => {
  const names = bringsOf(items, key).map(nameOfKey);
  return names.length ? `Brings ${few(names)}` : '';
};

export const matching = <T extends Named>(items: T[], find: string) => {
  const words = find.trim().toLowerCase();
  return words ? items.filter((x) => `${spoken(x.name)} ${x.name}`.toLowerCase().includes(words)) : items;
};

export function takenBy(systems: System[], name: string): System | undefined {
  return name.trim() ? systems.find((s) => s.id === folderSlug(name.replace(/[\s\p{Cc}]+/gu, ' ').trim())) : undefined;
}

export type SaveChoice = { name: string; on: Set<string>; tokens: boolean; rules: boolean; product: boolean };
export const tokensCome = ({ on, tokens }: Pick<SaveChoice, 'on' | 'tokens'>) => tokens || on.size > 0;
export const canSave = (c: SaveChoice, offer: Offer) => Boolean(c.name.trim()) && (c.on.size > 0 || (c.tokens && offer.tokens > 0) || (c.rules && offer.rules > 0));
export const saveRequest = (c: SaveChoice, replace: boolean) => ({ name: c.name.trim(), items: [...c.on], tokens: tokensCome(c), rules: c.rules, product: c.product, replace });
export const nothingToSave = (offer: Offer) => !offer.items.length && !offer.tokens && !offer.rules;

export const savedText = (s: Saved) => `${s.replaced ? 'Replaced' : 'Saved'} ${s.name}${s.saved.length ? `, with ${listed(countParts(s.saved))}` : ''}`;
export type SaveNote = { title: string; rows: { name: string; why: string }[] };
export function saveNotes({ leftOut, lostFonts = [], unstyled }: Saved): SaveNote[] {
  return [
    { title: 'Left out', rows: leftOut.map((x) => ({ name: spoken(x.name), why: unstopped(x.why) })) },
    { title: 'May look different', rows: unstyled.map((x) => ({ name: spoken(x.name), why: x.missing.length ? `it uses ${few(x.missing)}, which your tokens don’t have` : 'your app styles its elements by name, not by class, and that wasn’t copied' })) },
    { title: 'Fonts left out', rows: lostFonts.map((name) => ({ name, why: 'its file wasn’t found' })) },
  ].filter((n) => n.rows.length);
}
export const savedAloud = (s: Saved) => [savedText(s), ...saveNotes(s).map((n) => `${n.title}: ${n.rows.map((r) => `${r.name} (${r.why})`).join(', ')}`)].join('. ');

const TICKED: State[] = ['new', 'update', 'removed'];
const DIFFERS: State[] = ['clash', 'edited'];
export const isTicked = ({ state }: { state: State }) => TICKED.includes(state);
export const differs = ({ state }: { state: State }) => DIFFERS.includes(state);
export const isChoice = (x: { state: State }) => differs(x) || x.state === 'removed';

export type UseChoice = { on: Set<string>; taken: Set<string>; tokens: boolean; rules: boolean };

const comesIn = (items: PlanItem[]) => {
  const ticked = new Set(items.filter(isTicked).map((x) => x.key));
  return (key: string) => ticked.has(key);
};
const closed = (items: PlanItem[], keys: string[]) => {
  const comes = comesIn(items);
  return new Set([...keys, ...[...reach(items, keys)].filter(comes)]);
};
export const startUse = ({ items }: Plan): UseChoice => ({ on: closed(items, items.filter((x) => x.state === 'new' || x.state === 'update').map((x) => x.key)), taken: new Set(), tokens: true, rules: true });
export const toggleItem = (items: PlanItem[], on: Set<string>, key: string) => toggled(items, on, key, comesIn(items));

export function pickEvery(items: PlanItem[], on: Set<string>, all: boolean): Set<string> {
  const kept = items.filter((x) => differs(x) && on.has(x.key)).map((x) => x.key);
  if (all) return closed(items, [...on, ...items.filter((x) => x.state === 'new' || x.state === 'update').map((x) => x.key)]);
  return new Set(kept.filter((key) => !bringsOf(items, key).some(comesIn(items))));
}

export const differing = (plan: Plan, c: Pick<UseChoice, 'tokens' | 'rules'>) => ({
  items: plan.items.filter(differs).map((x) => x.key),
  values: [...(c.tokens ? plan.tokens : []), ...(c.rules ? plan.rules : [])].filter(differs).map((x) => x.key),
});
export function takeAll(plan: Plan, c: UseChoice, theirs: boolean): UseChoice {
  const { items, values } = differing(plan, c);
  if (theirs) return { ...c, on: closed(plan.items, [...c.on, ...items]), taken: new Set([...c.taken, ...values]) };
  return { ...c, on: new Set([...c.on].filter((k) => !items.includes(k))), taken: new Set([...c.taken].filter((k) => !values.includes(k))) };
}
export function sideOf(plan: Plan, c: UseChoice): 'mine' | 'theirs' | '' {
  const { items, values } = differing(plan, c);
  const theirs = items.filter((k) => c.on.has(k)).length + values.filter((k) => c.taken.has(k)).length;
  return !theirs ? 'mine' : theirs === items.length + values.length ? 'theirs' : '';
}

export function addRequest(plan: Plan, c: UseChoice) {
  const ticked = comesIn(plan.items);
  const settled = plan.items.filter((x) => x.state === 'same' && [...reach(plan.items, [x.key])].every((k) => !ticked(k) || c.on.has(k))).map((x) => x.key);
  const values = [...(c.tokens ? plan.tokens : []), ...(c.rules ? plan.rules : [])].filter((x) => isChoice(x) && c.taken.has(x.key)).map((x) => x.key);
  return { id: plan.id, items: [...c.on, ...settled], tokens: c.tokens, rules: c.rules, take: [...plan.items.filter((x) => differs(x) && c.on.has(x.key)).map((x) => x.key), ...values] };
}

const arrives = (taken: Set<string>) => (x: { key: string; state: State }) => x.state === 'new' || x.state === 'update' || (isChoice(x) && taken.has(x.key));
export function willAdd(plan: Plan, c: UseChoice): string {
  const tokens = c.tokens ? plan.tokens.filter(arrives(c.taken)).length : 0;
  const rules = c.rules ? plan.rules.filter(arrives(c.taken)).length : 0;
  const items = plan.items.filter((x) => c.on.has(x.key));
  return items.length + tokens + rules ? countsLine({ items, tokens, rules }) : '';
}

export function valuesLine(list: { state: State }[]): string {
  const of = (state: State) => list.filter((x) => x.state === state).length;
  const differ = list.filter(differs).length;
  const parts = [
    [of('new'), `${of('new')} new`],
    [of('update'), `${of('update')} changed in the design system`],
    [differ, `${differ} ${differ === 1 ? 'differs' : 'differ'} from yours`],
    [of('same'), `${of('same')} already here`],
    [of('removed'), `${of('removed')} you deleted here`],
    [of('blocked'), `${of('blocked')} can’t come along`],
  ] as const;
  return parts.filter(([n]) => n).map(([, words]) => words).join(', ');
}

export function stateLine(plan: Plan, item: PlanItem, on: Set<string>): string {
  if (item.state === 'blocked' && item.uses) return `It uses ${spoken(item.uses)}, which can’t come along`;
  if (item.state === 'blocked') return 'Another design here has that name, so this one can’t come along';
  const users = item.state === 'removed' && on.has(item.key) ? [...on].filter((k) => k !== item.key && bringsOf(plan.items, k).includes(item.key)) : [];
  const about = { new: '', same: 'Already here', update: 'Changed in the design system since you added it', edited: 'You changed it here', clash: 'Different from the one here', removed: users.length ? `You deleted it here, but ${few(users.map(nameOfKey), 2)} ${users.length === 1 ? 'needs' : 'need'} it` : 'You deleted it here' }[item.state];
  return [about, bringsLine(plan.items, item.key)].filter(Boolean).join('. ');
}

type Values = Pick<Token, 'path' | 'value' | 'dark'>;
export function shadesOf(tokens: Values[]) {
  const known = new Map(tokens.map((t) => [t.path, t]));
  const read = (value: string, mode: Mode, deep = 0): string =>
    deep > 12 ? value : String(value).replace(/\{([^}]+)\}/g, (whole, path) => {
      const t = known.get(path.trim());
      return t ? read((mode === 'dark' ? t.dark : undefined) ?? t.value, mode, deep + 1) : whole;
    });
  return ({ value, dark }: Value) => ({ light: read(value, 'light'), dark: read(dark ?? value, 'dark') });
}
export const theirValues = (plan: Plan): Values[] => plan.tokens.map((t) => ({ path: t.path, ...t.theirs }));

const needsHands = ({ packages, lostFonts = [] }: Pick<Added, 'packages' | 'lostFonts'>, most = 1) => [
  ...(packages.length ? [`Install ${few(packages, most)} to see everything drawn`] : []),
  ...(lostFonts.length ? [`No file was found for the ${lostFonts.length === 1 ? 'font' : 'fonts'} ${listed(lostFonts)}`] : []),
];
export const addNotes = ({ packages, lostFonts = [] }: Pick<Added, 'packages' | 'lostFonts'>) => [
  ...(packages.length ? [{ title: 'Install these to see everything drawn', line: 'Run this in the project’s folder.', code: `npm install ${packages.join(' ')}` }] : []),
  ...(lostFonts.length ? [{ title: 'No file was found for', line: `${listed(lostFonts)}.`, code: '' }] : []),
];
export const hasNews = (a: Added) => needsHands(a).length > 0;
export function addedText(a: Added, most = 1): string {
  const items = [...a.added, ...a.updated];
  const what = items.length + a.tokens + a.rules ? `Added ${countsLine({ items, tokens: a.tokens, rules: a.rules })} from ${a.name}` : a.fonts.length ? `Added the fonts of ${a.name}` : `Nothing new in ${a.name}`;
  const kept = a.kept.map((x) => spoken(x.name));
  return [what, ...(kept.length ? [`${few(kept)} stayed as ${kept.length === 1 ? 'it is' : 'they are'} here`] : []), ...needsHands(a, most)].join('. ');
}

export type Started = { system?: Added; systemError?: string };
export function afterStart({ system, systemError }: Started, onward: Partial<Begin>): Partial<Begin> {
  if (systemError) return { ...onward, told: `Your project is made, but the design system wasn’t added. ${unstopped(systemError)}. You can try again from Saved design systems, in the workspace menu`, bad: true };
  if (!system) return onward;
  const settled = system.added.length + system.updated.length + system.tokens > 0;
  return { ...(settled ? BEGIN : onward), told: addedText(system, system.packages.length), bad: false };
}
