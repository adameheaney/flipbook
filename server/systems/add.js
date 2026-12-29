import path from 'node:path';
import * as S from '../store.js';
import { fontPackageDir, fontsOf } from '../fonts.js';
import { isInstalled, packageNames } from '../compile/packages.js';
import { copyFonts } from './save.js';
import { isOpen, itemKey, itemOf, itemsIn, noteUsed, readSystem, systemFolder, usedHere, withNeeds } from './folder.js';

const settledMark = (theirs, mine) => (mine === theirs ? theirs : `${mine} ${theirs}`);
const tokenMark = (t) => S.hash(JSON.stringify([t.value, t.dark ?? null, t.type]));
const NOT_COMPARED = new Set(['link', 'replaces', 'imported', 'uses']);
const ordered = (x) => (Array.isArray(x) ? x.map(ordered) : S.isObject(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, ordered(x[k])])) : x);
const itemMark = ({ files, spec }) => S.hash(JSON.stringify([S.codeHash(files), ordered(Object.fromEntries(Object.entries(S.designOf(spec)).filter(([k]) => !NOT_COMPARED.has(k))))]));
const ruleMark = (r) => S.hash(S.ruleKey({ ...r, source: undefined }));

function stateOf(theirs, mine, known) {
  const added = known === undefined ? undefined : String(known);
  if (mine === undefined) return added === undefined ? 'new' : 'removed';
  if (mine === theirs) return 'same';
  if (added === undefined) return 'clash';
  if (added === `${mine} ${theirs}`) return 'same';
  if (mine === added.split(' ')[0]) return 'update';
  return theirs === added.split(' ').at(-1) ? 'edited' : 'clash';
}

function nodesOf(raw) {
  const out = new Map();
  const walk = (node, trail) => {
    if (!node || typeof node !== 'object') return;
    if ('$value' in node) return void out.set(trail.join('.'), { trail, node });
    for (const key of Object.keys(node)) if (!key.startsWith('$')) walk(node[key], [...trail, key]);
  };
  walk(raw, []);
  return out;
}

function withoutBlocked(items) {
  const byKey = new Map(items.map((p) => [p.key, p]));
  for (let again = true; again; ) {
    again = false;
    for (const p of items) {
      if (p.state === 'same' || p.state === 'blocked') continue;
      const stop = p.needs.find((k) => byKey.get(k)?.state === 'blocked');
      if (!stop) continue;
      Object.assign(p, { state: 'blocked', uses: byKey.get(stop).name });
      again = true;
    }
  }
  return items;
}

export function planSystem(id) {
  const system = readSystem(id);
  const had = S.isObject(usedHere()[id]) ? usedHere()[id] : {};
  const mineTokens = new Map(S.getTokens().flat.map((t) => [t.path, t]));
  const mineNames = new Set([...mineTokens.values()].map((t) => t.name));
  const mineTrails = [...nodesOf(S.getTokens().raw).values()].map((n) => n.trail);
  const theirNodes = nodesOf(system.raw);
  const within = (a, b) => a.length < b.length && a.every((key, i) => key === b[i]);
  const nameTaken = (t) => mineNames.has(t.name) || mineTrails.some((here) => within(here, theirNodes.get(t.path).trail) || within(theirNodes.get(t.path).trail, here));
  const mineItems = itemsIn(S.getRoot());
  const mineRules = new Map(S.getStandards().filter((r) => r?.id).map((r) => [r.id, r]));
  return {
    system,
    items: withoutBlocked([...system.items.values()].map((item) => {
      const key = itemKey(item);
      const homes = S.itemHomes(item.name);
      const other = homes.find((h) => h.kind !== item.kind || h.name !== item.name);
      const mine = homes.length && !other ? itemMark(mineItems.get(key) ?? { files: {}, spec: {} }) : undefined;
      return { key, kind: item.kind, name: item.name, needs: item.needs, state: other ? 'blocked' : stateOf(itemMark(item), mine, had.items?.[key]) };
    })),
    tokens: system.flat.map((t) => {
      const mine = mineTokens.get(t.path);
      return { key: `token/${t.path}`, path: t.path, name: t.name, type: t.type, theirs: { value: t.value, dark: t.dark }, ...(mine ? { mine: { value: mine.value, dark: mine.dark } } : {}), state: !mine && nameTaken(t) ? 'blocked' : stateOf(tokenMark(t), mine && tokenMark(mine), had.tokens?.[t.path]) };
    }),
    rules: system.rules.map((r) => {
      const mine = mineRules.get(r.id);
      return { key: `rule/${r.id}`, id: r.id, title: r.title, state: stateOf(ruleMark(r), mine && ruleMark(mine), had.rules?.[r.id]) };
    }),
  };
}

export function systemPlan(id) {
  const { system, ...plan } = planSystem(id);
  return { id: system.id, name: system.name, ...plan };
}

const VAR = /var\(\s*--([\w-]+)/g;
const MOTION = /motionTokens\.(?:duration|easing)\.(\w+)/g;
const camel = (s) => s.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
const ALIAS = /\{([^}]+)\}/g;

function tokensOf(items, flat) {
  const byPath = new Map(flat.map((t) => [t.path, t]));
  const out = new Set();
  const visit = (t) => {
    if (!t || out.has(t.path)) return;
    out.add(t.path);
    for (const m of `${t.value} ${t.dark ?? ''}`.matchAll(ALIAS)) visit(byPath.get(m[1].trim()));
  };
  for (const text of items.flatMap((i) => Object.values(i.files))) {
    const names = new Set([...text.matchAll(VAR)].map((m) => m[1]));
    const motion = new Set([...text.matchAll(MOTION)].map((m) => m[1]));
    flat.filter((t) => names.has(t.name) || (['duration', 'cubicBezier'].includes(t.type) && motion.has(camel(t.path.split('.').pop())))).forEach(visit);
  }
  return out;
}

function place(raw, parts, node) {
  let here = raw;
  for (const key of parts.slice(0, -1)) {
    if (!Object.hasOwn(here, key)) Object.defineProperty(here, key, { value: {}, enumerable: true, writable: true, configurable: true });
    here = here[key];
    if (!S.isObject(here) || '$value' in here) return false;
  }
  const had = Object.hasOwn(here, parts.at(-1)) ? here[parts.at(-1)] : undefined;
  if (had !== undefined && !(S.isObject(had) && '$value' in had)) return false;
  const from = had ? S.fromOf(had) : [];
  Object.defineProperty(here, parts.at(-1), { value: from.length ? S.withFrom(node, from) : node, enumerable: true, writable: true, configurable: true });
  return true;
}

function mergeTokens(system, paths) {
  const raw = structuredClone(S.getTokens().raw ?? {});
  const placed = [];
  const blocked = [];
  const here = nodesOf(raw);
  const theirs = nodesOf(system.raw);
  for (const t of system.flat.filter((x) => paths.has(x.path))) (place(raw, (here.get(t.path) ?? theirs.get(t.path)).trail, structuredClone(theirs.get(t.path).node)) ? placed : blocked).push(t);
  const now = new Map(S.flattenTokens(raw).map((t) => [t.path, t]));
  const nodes = nodesOf(raw);
  const pointsAt = (t) => [...`${t?.value ?? ''} ${t?.dark ?? ''}`.matchAll(ALIAS)].map((m) => m[1].trim());
  const loops = (at) => {
    const seen = new Set();
    const visit = (p) => p === at || (!seen.has(p) && Boolean(seen.add(p)) && pointsAt(now.get(p)).some(visit));
    return pointsAt(now.get(at)).some(visit);
  };
  const [light, dark] = [S.resolveTokens(system.flat), S.resolveTokens(system.flat, 'dark')];
  for (const t of placed) {
    if (pointsAt(t).every((p) => now.has(p)) && !loops(t.path)) continue;
    const { trail, node } = nodes.get(t.path);
    const flatValue = { ...node, $value: light[t.name] };
    place(raw, trail, S.withDark(flatValue, light[t.name] === dark[t.name] ? undefined : dark[t.name]));
    now.set(t.path, { ...t, value: light[t.name], dark: dark[t.name] });
  }
  return { raw, placed, blocked };
}

function mergeFonts(raw, system) {
  const mine = fontsOf(raw);
  const has = new Set(mine.map((f) => f.family.toLowerCase()));
  const wanted = fontsOf(system.raw).filter((f) => !has.has(f.family.toLowerCase()));
  const repo = S.repoRoot();
  const usable = wanted.filter((f) => f.package || repo);
  const { fonts, lost } = copyFonts(usable, systemFolder(system.id), repo ?? S.getRoot());
  if (fonts.length) raw.$extensions = { ...raw.$extensions, fonts: [...(Array.isArray(raw.$extensions?.fonts) ? raw.$extensions.fonts : []), ...fonts] };
  return { fonts, lost: [...new Set([...lost, ...wanted.filter((f) => !usable.includes(f)).map((f) => f.family)])] };
}

const KEEP = new Set(['same', 'edited', 'blocked']);
const WHY = {
  blocked: 'another design here has that name',
  clash: 'the one here is different, and was kept',
  edited: 'you changed it here, and it was kept',
  removed: 'you deleted it here',
};

export function addSystem(id, { items, tokens = true, rules = true, take = [] } = {}) {
  S.assertTokensReadable();
  S.assertStandardsReadable();
  const { system, ...plan } = planSystem(id);
  if (isOpen(id)) throw new S.HttpError(409, `${system.name} is the project that is open. Open the project to use it in first.`);
  const asked = items === undefined ? null : new Set((Array.isArray(items) ? items : []).map((k) => itemKey(itemOf(k))));
  const unknown = [...(asked ?? [])].find((k) => !system.items.has(k));
  if (unknown) throw new S.HttpError(404, `${system.name} has no ${unknown.replace('/', ' ')}.`);
  const theirs = new Set(Array.isArray(take) ? take : []);
  const plans = new Map(plan.items.map((p) => [p.key, p]));
  const first = asked ?? new Set(plan.items.filter((p) => p.state !== 'removed').map((p) => p.key));
  const wants = ({ key, state }) => state === 'new' || state === 'update' || state === 'removed' || (theirs.has(key) && state !== 'same' && state !== 'blocked');
  const wantsValue = (p) => wants(p) && (p.state !== 'removed' || theirs.has(p.key));
  const chosen = withNeeds([...first], system.items, (key) => Boolean(asked) || wants(plans.get(key)));
  const writes = [...chosen].map((k) => plans.get(k)).filter(wants).map((p) => ({ ...system.items.get(p.key), state: p.state }));
  const kept = plan.items.filter((p) => (chosen.has(p.key) ? !wants(p) && p.state !== 'same' : p.state === 'removed' && !asked)).map((p) => ({ kind: p.kind, name: p.name, why: p.uses ? `it uses ${p.uses}, which cannot be added here` : WHY[p.state] }));
  for (const { kind, name } of writes) S.refuseUnreadable(S.specRel(kind, name));

  const used = tokensOf(writes, system.flat);
  const paths = new Set(plan.tokens.filter((t) => (used.has(t.path) && ['new', 'removed'].includes(t.state)) || (tokens && wantsValue(t))).map((t) => t.path));
  const merged = mergeTokens(system, paths);
  const fonts = tokens ? mergeFonts(merged.raw, system) : { fonts: [], lost: [] };
  if (merged.placed.length || fonts.fonts.length) S.saveTokens(merged.raw);

  const newRules = rules ? plan.rules.filter(wantsValue) : [];
  if (newRules.length) {
    const byId = new Map(system.rules.map((r) => [r.id, r]));
    const incoming = new Set(newRules.map((r) => r.id));
    const mine = S.getStandards();
    const here = new Set(mine.map((r) => r?.id));
    S.saveStandards([...mine.map((r) => (incoming.has(r?.id) ? byId.get(r.id) : r)), ...newRules.filter((r) => !here.has(r.id)).map((r) => byId.get(r.id))]);
  }

  const hadShell = S.shellIndex().defaultName;
  const before = new Map(writes.map((w) => [itemKey(w), S.readJson(path.join(S.artifactDir(w.kind, w.name), 'spec.json'), null)]));
  for (const { kind, name, files } of writes) S.replaceCode(S.artifactDir(kind, name), files);
  for (const w of [...writes].sort((a, b) => Number(a.kind === 'page') - Number(b.kind === 'page'))) {
    const was = before.get(itemKey(w));
    const replaces = was?.replaces ?? was?.link;
    const spec = {
      ...S.withGroup(w.spec, was ? was.group : w.spec.group),
      status: 'approved',
      specDirty: false,
      ...(w.kind === 'shell' ? { default: was ? Boolean(was.default) : !hadShell && Boolean(w.spec.default) } : {}),
      ...(replaces ? { replaces: { file: replaces.file, export: replaces.export, ...(replaces.access ? { access: replaces.access } : {}) } } : {}),
    };
    S.saveSpec(w.kind, w.name, { ...spec, builtAgainst: S.stampFor(w.kind, w.files, spec, w.name) });
  }

  const had = S.isObject(usedHere()[id]) ? usedHere()[id] : {};
  const placed = new Set(merged.placed.map((t) => t.path));
  const settled = (list, wrote) => list.filter((p) => p.state === 'same' || wrote(p));
  const wroteItems = new Set(writes.map(itemKey));
  const wroteRules = new Set(newRules.map((r) => r.id));
  const byId = new Map(system.rules.map((r) => [r.id, r]));
  const byPath = new Map(system.flat.map((t) => [t.path, t]));
  const here = itemsIn(S.getRoot());
  noteUsed(id, {
    name: system.name,
    at: new Date().toISOString(),
    items: { ...had.items, ...Object.fromEntries(settled(plan.items.filter((p) => chosen.has(p.key)), (p) => wroteItems.has(p.key)).map((p) => [p.key, settledMark(itemMark(system.items.get(p.key)), itemMark(here.get(p.key)))])) },
    tokens: { ...had.tokens, ...Object.fromEntries((tokens ? settled(plan.tokens, (t) => placed.has(t.path)) : plan.tokens.filter((t) => placed.has(t.path))).map((t) => [t.path, settledMark(tokenMark(byPath.get(t.path)), tokenMark(S.getTokens().flat.find((x) => x.path === t.path)))])) },
    rules: { ...had.rules, ...(rules ? Object.fromEntries(settled(plan.rules, (r) => wroteRules.has(r.id)).map((r) => [r.id, ruleMark(byId.get(r.id))])) : {}) },
  });
  const inCode = packageNames(writes.flatMap((w) => Object.values(w.files))).filter((n) => !isInstalled(n, S.getRoot()));
  const inFonts = fonts.fonts.flatMap((f) => (f.package && !fontPackageDir(f.package, S.repoRoot()) ? [f.package] : []));
  const packages = [...new Set([...inCode, ...inFonts])].sort();
  S.logDecision({ action: 'system-added', system: system.name, count: writes.length });
  return {
    name: system.name,
    added: writes.filter((w) => w.state !== 'update').map(({ kind, name }) => ({ kind, name })),
    updated: writes.filter((w) => w.state === 'update').map(({ kind, name }) => ({ kind, name })),
    kept,
    tokens: merged.placed.length,
    tokensKept: tokens ? plan.tokens.filter((t) => !placed.has(t.path) && (!KEEP.has(t.state) || t.state === 'edited')).length : 0,
    rules: newRules.length,
    fonts: fonts.fonts.map((f) => f.family),
    ...(fonts.lost.length ? { lostFonts: fonts.lost } : {}),
    packages,
  };
}
