import path from 'node:path';
import { PASCAL, pascal } from './ast.js';
import { compoundsIn, continues, standaloneCands } from './compounds.js';

const PLAIN_DIRS = /^(?:src|source|lib|app|apps|packages|components?|widgets?|elements?|parts?|fragments?|common|shared|features?|modules?|pages?|views?|screens?|resources|js|jsx|ts|code|client|index|_.*|\(.*\)|\[.*\]|@.*)$/i;

export const candsOf = (it) => [it.cand, ...it.parts.map((p) => p.cand)];

export function reachable(mod, start) {
  const names = new Set(start.map((c) => c.local));
  const todo = [...start];
  const cands = [];
  while (todo.length) {
    const c = todo.pop();
    cands.push(c);
    for (const l of c.localRefs || []) {
      if (names.has(l)) continue;
      names.add(l);
      const lc = mod.cands.get(l);
      if (lc) todo.push(lc);
    }
  }
  return { names, cands };
}

export function collectItems({ mods, deps, locate, eachIn, fileOf, resolveExport }) {
  for (const mod of mods.values()) {
    mod.usageRefs = eachIn(mod, mod.usageRefs);
    for (const c of [...mod.cands.values(), ...mod.low.values()]) c.refs = eachIn(mod, c.refs);
  }
  for (const mod of mods.values()) for (const u of mod.usageRefs) {
    const r = locate(mod, u.root, u.member);
    const at = r && mods.get(r.file);
    const c = at?.low.get(r.local);
    if (!c) continue;
    at.low.delete(r.local);
    at.cands.set(r.local, c);
  }

  const byId = new Map();
  const items = [];
  const exportedAs = (c) => {
    const named = c.exportNames.filter((n) => n !== 'default' && (c.low || PASCAL.test(n)));
    return named.includes(c.local) ? c.local : named[0] || (c.exportNames.includes('default') ? 'default' : null);
  };
  const candAt = (mod, root_, member) => {
    const r = locate(mod, root_, member);
    return (r && mods.get(r.file).cands.get(r.local)) || null;
  };
  const standalone = standaloneCands({ mods, next: deps.has('next'), candAt, fileOf, resolveExport });
  const addItem = (mod, c, exportName, extra = {}) => {
    const item = { mod, cand: c, parts: [], exportName, id: `${mod.rel}#${exportName}`, base: exportName === 'default' || c.low ? c.label : exportName, ...extra };
    c.item = item;
    byId.set(item.id, item);
    items.push(item);
    return item;
  };
  const addPart = (item, part) => {
    item.parts.push(part);
    part.cand.item = item;
  };
  let importedAway = null;
  const usedElsewhere = (mod, local) => {
    if (!importedAway) {
      importedAway = new Set();
      for (const m of mods.values()) for (const b of m.bindings.values()) {
        const file = b.isType ? null : fileOf(m, b.spec);
        const r = file && b.imported !== '*' ? resolveExport(file, b.imported) : null;
        if (r?.local && r.file !== m.rel) importedAway.add(`${r.file}\0${r.local}`);
      }
    }
    return importedAway.has(`${mod.rel}\0${local}`);
  };
  for (const mod of mods.values()) {
    for (const { root: r, parts } of compoundsIn(mod, { exportedAs, standalone, usedElsewhere })) {
      const item = addItem(mod, r.cand, r.exportName);
      for (const p of parts) addPart(item, p);
    }
    for (const c of mod.cands.values()) {
      if (!c.exportNames.length || c.item) continue;
      const exportName = exportedAs(c);
      if (exportName) addItem(mod, c, exportName);
    }
  }
  const bareOf = (mod, root_, member) => {
    const r = locate(mod, root_, member);
    const c = r && mods.get(r.file).bare.get(r.local);
    return c ? { mod: mods.get(r.file), c } : null;
  };
  for (const mod of mods.values()) {
    for (const u of mod.usageRefs) {
      const hit = bareOf(mod, u.root, u.member);
      if (!hit || hit.c.item) continue;
      const exportName = exportedAs(hit.c);
      const name = exportName === 'default' ? hit.c.label : exportName;
      const compound = exportName && hit.c.renders && items.find((it) => it.mod === hit.mod && it.parts.length && continues(it.base, name));
      if (compound) addPart(compound, { name, exportName, cand: hit.c });
      else if (exportName) addItem(hit.mod, hit.c, exportName, hit.c.renders ? {} : { glue: 'renders-nothing' });
    }
  }
  return { items, addItem };
}

export function nameItems(items) {
  const taken = new Set();
  const groups = new Map();
  for (const it of items) {
    if (!groups.has(it.base)) groups.set(it.base, []);
    groups.get(it.base).push(it);
  }
  for (const [base, list] of groups) if (list.length === 1) {
    list[0].name = base;
    taken.add(base);
  }
  const nameApart = (it) => {
    const base = it.base;
    const dirs = path.posix.dirname(it.mod.rel).split('/').filter((s) => s && s !== '.');
    let name = '';
    for (const dir of dirs.filter((d) => !PLAIN_DIRS.test(d)).reverse()) {
      const cand = pascal(dir) + base;
      if (!name && PASCAL.test(cand) && !taken.has(cand) && !base.startsWith(pascal(dir))) name = cand;
    }
    for (let k = 1; k <= dirs.length && !name; k++) {
      const cand = pascal(dirs.slice(-k).join(' ')) + base;
      if (PASCAL.test(cand) && !taken.has(cand)) name = cand;
    }
    for (let n = 2; !name; n++) if (!taken.has(`${base}${n}`)) name = `${base}${n}`;
    it.name = name;
    taken.add(name);
  };
  for (const [, list] of groups) {
    if (list.length === 1) continue;
    list.sort((a, b) => a.mod.rel.localeCompare(b.mod.rel));
    for (const it of list) nameApart(it);
  }
  return (it) => {
    if (taken.has(it.base)) return nameApart(it);
    it.name = it.base;
    taken.add(it.base);
  };
}
