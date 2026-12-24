import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { applyTokensPatch } from '../rounds/context.js';
import { isUntouched } from './library.js';

const THEIRS = ['tokens.*', 'product.md', 'design-brief.md', 'design-guide.md', 'standards.json', 'board.json', 'board/**', 'flavors.json', 'libraries.json', 'references.json', 'patterns.json', 'library.json', 'decisions.jsonl', 'pages/**', 'runs/**', 'versions/**'];

const isUnfinishedShell = (a) => a.kind === 'shell' && a.hasCode && a.spec.status !== 'approved';

export function whatIsHere() {
  const items = S.listArtifacts();
  const { flat } = S.getTokens();
  return {
    root: S.getRoot(),
    items: new Set(items.filter((a) => !isUnfinishedShell(a)).map((a) => `${a.kind}/${a.name}`)),
    locked: items.filter((a) => a.kind !== 'page' && !isUnfinishedShell(a) && !isUntouched(a)).map(({ kind, name }) => ({ kind, name })),
    tokens: new Map(flat.map((t) => [t.path, t])),
    wrote: new Map(),
    wroteFonts: new Set(),
    differs: new Map(),
    sameName: new Map(),
  };
}

export const isMerge = (here) => here.items.size > 0 || here.tokens.size > 0;
export const lockedPaths = (here) => [...THEIRS, ...here.locked.map(({ kind, name }) => `${S.KIND_DIR[kind]}/${name}/**`)];
export function lockedPlaces(here) {
  const root = S.getRoot();
  const paths = lockedPaths(here);
  for (const p of paths.filter((x) => x.endsWith('/**'))) fs.mkdirSync(path.join(root, p.slice(0, -3)), { recursive: true });
  const files = fs.readdirSync(root).filter((f) => f.startsWith('tokens.'));
  return paths.flatMap((p) => (p === 'tokens.*' ? files : [p.replace(/\/\*\*$/, '')])).filter((p) => fs.existsSync(path.join(root, p)));
}
export const isLocked = (here, kind, name) => here.locked.some((l) => l.kind === kind && l.name.toLowerCase() === String(name).toLowerCase());

const object = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const cleanPath = (p) => String(p).split('.').map((k) => k.trim()).join('.');
const entries = (x) => Object.entries(object(x)).map(([p, v]) => [cleanPath(p), v]);
const plain = (value) => {
  const text = String(value ?? '').replace(/["']/g, '').replace(/\s+/g, ' ').replace(/\s*([(),/])\s*/g, '$1').trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])([0-9a-f])?$/.exec(text);
  const full = short ? `#${short.slice(1).filter(Boolean).map((c) => c + c).join('')}` : text;
  return /^#[0-9a-f]{6}ff$/.test(full) ? full.slice(0, 7) : full;
};

const stamp = (t) => JSON.stringify(t);
const family = (f) => String(f?.family ?? '').trim().toLowerCase();

export function noteWrote(here, sent) {
  const { flat, fonts } = S.getTokens();
  const paths = new Set([...Object.keys(sent.set), ...Object.keys(sent.dark), ...Object.keys(sent.from)]);
  for (const t of flat) if (paths.has(t.path) && !here.tokens.has(t.path)) here.wrote.set(t.path, stamp(t));
  if (sent.fonts) for (const f of fonts) if (!sent.fontsKept.includes(family(f))) here.wroteFonts.add(family(f));
}

export function mergeTokens(here, raw, patch) {
  const flat = S.flattenTokens(raw);
  const theirs = new Map([...here.tokens, ...flat.filter((t) => here.wrote.get(t.path) !== stamp(t)).map((t) => [t.path, t])]);
  const byName = new Map([...theirs.values()].map((t) => [t.name, t.path]));
  const own = (p) => (theirs.has(p) ? p : (byName.get(p.replaceAll('.', '-')) ?? p));
  const mine = (x) => entries(x).map(([p, v]) => [own(p), v]);
  const set = mine(patch.set);
  const known = new Map([...flat, ...set.filter(([p, t]) => !theirs.has(p) && object(t).$value !== undefined).map(([p, t]) => ({ path: p, name: p.replaceAll('.', '-'), value: String(t.$value) }))].map((t) => [t.path, t]));
  const byPath = [...known.values()];
  const drawn = (value, mode) => S.resolveTokens([...byPath, { path: ' ', name: ' ', value: String(value) }], mode)[' '];
  const same = (a, b, mode) => plain(a) === plain(b) || plain(drawn(a, mode)) === plain(drawn(b, mode));
  const nowOf = (p) => flat.find((t) => t.path === p) ?? theirs.get(p);
  const apps = new Map(set.filter(([p, t]) => theirs.has(p) && object(t).$value !== undefined).map(([p, t]) => [p, String(t.$value)]));
  const there = (p) => flat.some((t) => t.path === p);
  const agrees = (p) => there(p) && apps.has(p) && same(nowOf(p).value, apps.get(p));
  const dark = mine(patch.dark);
  const from = mine(patch.from);
  const differs = [];
  const note = (p, mode, yours, app) => {
    const names = from.find(([q]) => q === p)?.[1];
    differs.push({ path: p, name: p.replaceAll('.', '-'), mode, yours, app, ...(names ? { from: [names].flat() } : {}) });
  };
  for (const [p, app] of apps) if (there(p) && !agrees(p)) note(p, 'light', nowOf(p).value, app);
  const keptDark = dark.filter(([p, value]) => {
    if (!theirs.has(p)) return true;
    if (!there(p)) return false;
    const has = nowOf(p).dark ?? nowOf(p).value;
    if (value && !same(has, value, 'dark')) note(p, 'dark', has, value);
    return false;
  });
  const out = {
    set: Object.fromEntries(set.filter(([p]) => !theirs.has(p))),
    remove: (Array.isArray(patch.remove) ? patch.remove : []).map(cleanPath).filter((p) => !theirs.has(own(p)) && ![...theirs.keys()].some((t) => t.startsWith(`${p}.`))),
    dark: Object.fromEntries(keptDark),
    from: Object.fromEntries(from.filter(([p]) => !theirs.has(p) || (agrees(p) && !nowOf(p).from?.length))),
  };
  if (Array.isArray(patch.fonts)) {
    const kept = S.getTokens().fonts.filter((f) => !here.wroteFonts.has(family(f)));
    out.fontsKept = kept.map(family);
    out.fonts = [...kept, ...patch.fonts.filter((f) => !out.fontsKept.includes(family(f)))];
  }
  const said = [...apps.keys()].map((p) => `light ${p}`).concat(dark.filter(([p]) => theirs.has(p)).map(([p]) => `dark ${p}`));
  return { patch: out, differs, said };
}

export function noteDiffers(here, { differs, said }) {
  for (const key of said) here.differs.delete(key);
  for (const d of differs) here.differs.set(`${d.mode} ${d.path}`, d);
}

export function stillDiffers(here) {
  const now = new Map(S.getTokens().flat.map((t) => [t.path, t]));
  return [...here.differs.values()].flatMap((d) => {
    const t = now.get(d.path);
    const yours = t && (d.mode === 'dark' ? (t.dark ?? t.value) : t.value);
    return yours === undefined || plain(yours) === plain(d.app) ? [] : [{ path: d.path, name: d.name, mode: d.mode, yours, app: d.app }];
  });
}

export function takeFromApp(here, picks) {
  S.forget(path.join(S.getRoot(), 'tokens.json'));
  const open = new Set(stillDiffers(here).map((d) => `${d.mode} ${d.path}`));
  const taken = picks.map((k) => here.differs.get(k)).filter((d) => d && open.has(`${d.mode} ${d.path}`));
  if (!taken.length) throw new S.HttpError(409, 'Nothing is left to change there.');
  const light = taken.filter((d) => d.mode === 'light');
  const raw = applyTokensPatch(S.getTokens().raw, {
    set: Object.fromEntries(light.map((d) => [d.path, { $value: d.app }])),
    dark: Object.fromEntries(taken.filter((d) => d.mode === 'dark').map((d) => [d.path, d.app])),
    from: Object.fromEntries(light.filter((d) => d.from).map((d) => [d.path, d.from])),
  });
  return { raw, names: taken.map((d) => d.name) };
}
