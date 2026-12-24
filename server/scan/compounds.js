import { PASCAL } from './ast.js';

export const SHELLISH = /(Shell|Layout|Frame|Chrome|Scaffold)$/;

const ROUTE_WRAPPER = /(Provider|Guard|Route|Boundary|Gate|Shell|Layout|Frame|Chrome|Scaffold|Wrapper|Container)$|^(Require|Protected|Private|Auth|With)(?=[A-Z]|$)/;
const VOID_TAGS = new Set(['input', 'textarea', 'img', 'hr', 'br', 'embed', 'source', 'track', 'wbr', 'area', 'col']);

export function routeTarget(chain) {
  const nameOf = (c) => c?.label || '';
  const page = chain.findIndex((c) => /.(Page|Screen)$/.test(nameOf(c)));
  if (page >= 0) return page;
  const wraps = (c) => ROUTE_WRAPPER.test(nameOf(c)) || (c.children && !c.jsxNames.some((n) => /^[a-z]/.test(n)));
  const own = chain.findIndex((c) => !wraps(c));
  return own < 0 ? chain.length - 1 : own;
}

export const continues = (root, name) => name.startsWith(root) && /[A-Z]/.test(name[root.length] || '');

export const flipbookPartName = (flipbook, part) => (part.ownName ? part.name : `${flipbook}${part.suffix}`);

export const partNameIn = (item, part) => (!part ? item.name : part.suffix ? part.name : item.name + part.name.slice(item.base.length));

export function standaloneCands({ mods, next, candAt, fileOf, resolveExport }) {
  const out = new Set();
  const at = (mod, tag) => (/Provider$/.test(tag.member || tag.root) ? null : candAt(mod, tag.root, tag.member));
  const add = (mod, tag) => {
    const c = at(mod, tag);
    if (c) out.add(c);
    return c;
  };
  const defaultOf = (file) => {
    const r = file && resolveExport(file, 'default');
    const c = r?.local && mods.get(r.file)?.cands.get(r.local);
    if (c) out.add(c);
  };
  const tagsOf = (spec) => [...spec.targets, ...spec.children.flatMap(tagsOf)];
  const route = (mod, spec) => {
    const chain = spec.targets.map((tag) => at(mod, tag)).filter(Boolean);
    const c = chain[routeTarget(chain)];
    if (c) out.add(c);
    for (const c of spec.children) route(mod, c);
  };
  for (const mod of mods.values()) {
    for (const spec of [...mod.routeSpecs, ...[...mod.routeConsts.values()].flat()]) route(mod, spec);
    const routed = new Set(mod.routeSpecs.flatMap(tagsOf).map((tag) => `${tag.root}.${tag.member}`));
    for (const tag of mod.mounts) {
      const c = routed.has(`${tag.root}.${tag.member}`) ? null : add(mod, tag);
      const home = c && [...mods.values()].find((m) => m.cands.get(c.local) === c);
      for (const sw of home?.switches || []) for (const t of sw.targets) add(home, t);
    }
    for (const t of mod.loaderTables) for (const e of t.entries) defaultOf(fileOf(mod, e.spec));
    if (next && /(^|\/)(app|pages)\//.test(mod.rel)) defaultOf(mod.rel);
  }
  return out;
}

const firstWord = (name) => (/^(?:\p{Lu}+(?=\p{Lu}\p{Ll})|\p{Lu}[\p{Ll}\p{N}]*)/u.exec(name)?.[0] ?? name).replace(/(.{2})s$/, '$1');

export function compoundsIn(mod, { exportedAs, standalone, usedElsewhere }) {
  const members = new Map();
  for (const c of mod.cands.values()) {
    const exportName = c.exportNames.length && !standalone.has(c) ? exportedAs(c) : null;
    if (exportName) members.set(exportName === 'default' || c.low ? c.label : exportName, { exportName, cand: c });
  }
  for (const [exportName, local] of mod.exportsLocal) {
    if (!PASCAL.test(exportName) || members.has(exportName) || mod.resolved.get(mod.memberAliases.get(local))?.kind !== 'package') continue;
    members.set(exportName, { exportName, cand: { local, alias: true, fnName: null, isDefault: false, start: 0, end: 0, props: [], exportNames: [exportName], refs: [], jsxNames: [], hasJsx: true, fn: null, reach: new Set() } });
  }
  const holdsParts = (name, c) => !SHELLISH.test(name) && !/.(Page|Screen)$/.test(name) && !(c.jsxNames.length && c.jsxNames.every((n) => VOID_TAGS.has(n)));
  const renders = (from, target) => {
    const seen = new Set([from.local]);
    const todo = [from];
    while (todo.length) {
      for (const { root } of todo.pop().refs) {
        if (root === target.local) return true;
        if (seen.has(root)) continue;
        seen.add(root);
        if (mod.cands.has(root)) todo.push(mod.cands.get(root));
      }
    }
    return false;
  };
  const out = [];
  const claimed = new Set();
  for (const name of [...members.keys()].sort((a, b) => a.length - b.length || a.localeCompare(b))) {
    const root = members.get(name);
    if (claimed.has(name) || !holdsParts(name, root.cand)) continue;
    const parts = [...members].filter(([n, m]) => !claimed.has(n) && continues(name, n) && !renders(m.cand, root.cand)).map(([n, m]) => ({ name: n, ...m }));
    if (parts.every((p) => p.name.slice(name.length).startsWith('Group')) || [root, ...parts].every((m) => m.cand.alias)) continue;
    for (const m of [root, ...parts]) if (m.cand.alias) mod.cands.set(m.cand.local, m.cand);
    for (const n of [name, ...parts.map((p) => p.name)]) claimed.add(n);
    out.push({ name, root, parts });
  }
  return joinRoots(mod, out, [...members].filter(([n]) => !claimed.has(n)).map(([n, m]) => ({ name: n, root: m, parts: [] })), { holdsParts, usedElsewhere });
}

function joinRoots(mod, families, singles, { holdsParts, usedElsewhere }) {
  const packageOf = (c) => {
    if (c.alias) return [mod.memberAliases.get(c.local)];
    return c.refs.filter((r) => r.member && mod.resolved.get(mod.bindings.get(r.root)?.spec)?.kind === 'package').map((r) => mod.bindings.get(r.root).spec);
  };
  const wrapsPackage = (c) => packageOf({ refs: c.refs.filter((r) => /^(?:Root|Group)$/.test(r.member)) });
  const provided = (c) => c.refs.filter((r) => mod.contexts?.has(r.root)).map((r) => r.root);
  const needs = (root, unit) => {
    const [c, m] = [root.root.cand, unit.root.cand];
    const shared = wrapsPackage(c);
    if (shared.length && !wrapsPackage(m).length && packageOf(m).some((s) => shared.includes(s))) return true;
    if (provided(c).some((ctx) => [m, ...unit.parts.map((p) => p.cand)].some((x) => x.reach?.has(ctx) && !provided(x).includes(ctx)))) return true;
    return Boolean(c.children) && !continues(unit.name, root.name) && !usedElsewhere(mod, m.local) && c.refs.some((r) => r.root === m.local);
  };
  const units = [...families, ...singles];
  const joined = new Set();
  for (const root of units) {
    if (joined.has(root) || /Provider$/.test(root.name) || root.root.cand.alias || !holdsParts(root.name, root.root.cand)) continue;
    const word = firstWord(root.name);
    for (const unit of units) {
      if (unit === root || joined.has(unit) || unit.joins || firstWord(unit.name) !== word || !needs(root, unit)) continue;
      joined.add(unit);
      root.joins = true;
      for (const m of [{ name: unit.name, ...unit.root }, ...unit.parts]) {
        if (m.cand.alias) mod.cands.set(m.cand.local, m.cand);
        root.parts.push({ ...m, suffix: m.name.slice(word.length).replace(/^s(?=\p{Lu})/u, '') });
      }
    }
  }
  return units.filter((u) => u.parts.length && !joined.has(u));
}
