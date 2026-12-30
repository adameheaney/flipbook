import type { Artifact, Kind, Run } from '../../types';
import { NOW, cardsOf } from '../flip/cards.ts';
import { ROOM_NAMES, addressOf, itemPlace, placeOf, placeOfRound, type Room } from '../shell/address.ts';
import { PAGE_NAMES, roundLine, roundName, spoken, tabsOf, waitingRounds, type Data } from '../shell/places.ts';
import { niceName } from '../tokens/sheets.ts';

export type Group = 'Waiting for you' | 'Designs' | 'Pages' | 'Rounds' | 'Tokens' | 'Rules' | 'Do' | 'Your agent';
export type Hit = { id: string; group: Group; label: string; note: string; href?: string; token?: string };
export type Entry = Hit & { more: string; parts?: string[]; aside?: boolean };

const NOUNS: Record<Kind, string> = { page: 'Scene', component: 'Component', shell: 'App shell' };
const ALSO: Record<string, string> = {
  activity: 'home inbox waiting review start', scenes: 'pages screens', components: 'system parts library', shells: 'system frame layout navigation',
  saved: 'system design system reuse share save projects template kit start', tokens: 'system colors type fonts spacing motion foundations brand logo contrast readable accessibility', product: 'direction audience voice', brief: 'direction look feel brand logo', rules: 'direction standards', mood: 'direction pins inspiration references brand logo',
  how: 'help', together: 'help share team teammate friend invite collaborate git github commit push', told: 'help prompt instructions tools', fix: 'help broken problem error stopped', words: 'help glossary', keys: 'help shortcuts keyboard',
  agent: 'settings connect mcp claude codex antigravity', app: 'settings theme dark light checks', space: 'settings folder storage clean up disk',
};

const line = (text: string) => text.replace(/\s+/g, ' ').trim();
const low = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' ').toLowerCase();

function pages(): Entry[] {
  const page = (room: Room, tab: string, label: string): Entry => ({ id: `page:${room}/${tab}`, group: 'Pages', label, note: label === ROOM_NAMES[room] ? '' : ROOM_NAMES[room], href: addressOf(placeOf(room, tab ? { tab } : {})), more: ALSO[tab || room] });
  const named: Record<string, string> = { components: 'Components', shells: 'App shells' };
  return [
    page('activity', '', 'Activity'),
    page('scenes', '', 'Scenes'),
    ...(['system', 'direction', 'help', 'settings'] as Room[]).flatMap((room) => tabsOf(room).map((tab) => page(room, tab, named[tab] ?? PAGE_NAMES[tab]))),
    page('saved', '', ROOM_NAMES.saved),
    { id: 'page:ideas', group: 'Pages', label: 'Explore ideas', note: ROOM_NAMES.direction, href: addressOf(placeOf('direction', { tab: 'mood', item: 'explore' })), more: 'looks libraries apps patterns styles sites gradients shaders illustrations icons skills mcp' },
    { id: 'page:explore', group: 'Pages', label: 'Explore rules', note: ROOM_NAMES.direction, href: addressOf(placeOf('direction', { tab: 'rules', item: 'explore' })), more: 'recommended accessibility catalog' },
  ];
}

function design(a: Artifact): Entry[] {
  const place = itemPlace(a.kind, a.name);
  if (!place) return [];
  const parts = [...(a.spec.examples ?? []), ...(a.spec.states ?? [])].filter((x) => x && x.id !== 'default').map((x) => x.label || x.id);
  return [{ id: `design:${a.kind}/${a.name}`, group: 'Designs', label: spoken(a.name), note: NOUNS[a.kind], href: addressOf(place), more: low(a.name, a.spec.description, a.spec.group), parts: [...new Set(parts)] }];
}

function round(run: Run, waiting: boolean): Entry {
  const options = cardsOf(run, undefined).filter((c) => c.id !== NOW).map((c) => c.name);
  return { id: `round:${run.id}`, group: waiting ? 'Waiting for you' : 'Rounds', label: roundName(run), note: line(run.brief) || roundLine(run), href: addressOf(waiting ? placeOf('activity', { round: run.id }) : placeOfRound(run)), more: low('round', run.name, ...options) };
}

export function entriesOf(data: Data | null): Entry[] {
  if (!data) return pages();
  const { project, runs } = data;
  const waiting = new Set(waitingRounds(runs));
  return [
    ...runs.filter((r) => waiting.has(r)).map((r) => round(r, true)),
    ...project.artifacts.flatMap(design),
    ...(project.flows ?? []).map((f): Entry => ({ id: `flow:${f.id}`, group: 'Designs', label: f.name, note: 'Flow', href: addressOf(placeOf('scenes', { flow: f.id })), more: low('flow', f.id, ...f.pages.map((p) => p.label)) })),
    ...pages(),
    ...runs.filter((r) => !waiting.has(r) && r.variants.length).map((r) => round(r, false)),
    ...project.tokens.flat.map((t): Entry => ({ id: `token:${t.path}`, group: 'Tokens', label: niceName(t.path), note: line(String(t.value)), token: t.path, more: low(t.path, t.description, t.type) })),
    ...project.standards.map((r): Entry => ({ id: `rule:${r.id}`, group: 'Rules', label: r.title || 'A rule', note: line(r.rule), href: addressOf(placeOf('direction', { tab: 'rules', item: r.id })), more: '' })),
  ];
}

function score(entry: Entry, words: string[]): number {
  const label = entry.label.toLowerCase();
  const note = entry.note.toLowerCase();
  const more = `${entry.more} ${low(...(entry.parts ?? []))}`;
  let total = 0;
  if (entry.aside && !words.some((w) => label.includes(w) || more.includes(w))) return 0;
  for (const w of words) {
    const at = label.indexOf(w);
    if (label === w) total += 120;
    else if (at === 0) total += 100;
    else if (at > 0 && !/[\p{L}\p{N}]/u.test(label[at - 1])) total += 70;
    else if (at > 0) total += 40;
    else if (entry.group === 'Do' && more.split(/\s+/).includes(w)) total += 30;
    else if (note.includes(w)) total += 25;
    else if (more.includes(w)) total += 10;
    else return 0;
  }
  return total / words.length - Math.min(label.length, 60) / 100;
}

const whyNot = (entry: Entry, words: string[]) => {
  const said = low(entry.label, entry.note);
  const part = words.some((w) => !said.includes(w)) && entry.parts?.find((p) => words.some((w) => !said.includes(w) && p.toLowerCase().includes(w)));
  return part ? `${entry.note}, has ${part}` : entry.note;
};

export const MOST = 5;
const NAMED = 70;
const DESIGNS: Group[] = ['Designs', 'Waiting for you'];
export type Section = { title: Group; hits: Hit[] };

export function find(entries: Entry[], query: string): Section[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const groups = new Map<Group, { hit: Hit; score: number }[]>();
  for (const e of entries) {
    const s = score(e, words);
    if (s <= 0) continue;
    const hit: Hit = { id: e.id, group: e.group, label: e.label, note: e.note, ...(e.href === undefined ? {} : { href: e.href }), ...(e.token === undefined ? {} : { token: e.token }) };
    const list = groups.get(e.group) ?? [];
    if (!list.length) groups.set(e.group, list);
    list.push({ hit: { ...hit, note: whyNot(e, words) }, score: s });
  }
  const sorted = [...groups].map(([title, list]) => ({ title, list: list.sort((a, b) => b.score - a.score).slice(0, MOST) }));
  const design = Math.max(0, ...sorted.filter((s) => DESIGNS.includes(s.title)).map((s) => s.list[0].score));
  const rank = ({ title, list }: (typeof sorted)[number]) => (title === 'Do' && design >= NAMED - 1 ? Math.min(list[0].score, design - 1) : list[0].score);
  return sorted
    .sort((a, b) => rank(b) - rank(a))
    .map(({ title, list }) => ({ title, hits: list.map((x) => x.hit) }));
}

export function atRest(entries: Entry[], doing: Entry[]): Section[] {
  const of = (title: Group, list: Entry[]) => ({ title, hits: list as Hit[] });
  return [of('Waiting for you', entries.filter((e) => e.group === 'Waiting for you').slice(0, MOST)), of('Do', doing), of('Pages', entries.filter((e) => e.group === 'Pages' && ['page:activity/', 'page:scenes/', 'page:system/components', 'page:system/tokens', 'page:direction/product', 'page:settings/agent'].includes(e.id)))].filter((s) => s.hits.length);
}

export const countSaid = (n: number) => (n ? `${n} ${n === 1 ? 'result' : 'results'}` : 'No results');
export const askHit = (query: string, app = ''): Section => ({ title: 'Your agent', hits: [{ id: 'ask', group: 'Your agent', label: `Ask your agent: ${line(query)}`, note: app ? `Copies it and opens ${app}` : 'Copies it, ready to paste in its chat' }] });
export const askText = (query: string) => `Use Flipbook: ${line(query)}`;
