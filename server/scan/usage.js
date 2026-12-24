import path from 'node:path';
import { playground } from './appItems.js';
import { PASCAL } from './ast.js';
import { partNameIn } from './compounds.js';
import { candsOf, reachable } from './items.js';
import { CODE_EXT } from './walk.js';

const NOT_A_VARIANT = /^(?:old|bak|backup|copy|orig|original|prev|previous|legacy|new|v?\d+)$/i;

export function itemLinks({ mods, items, locate }) {
  const refTarget = (mod, root_, member) => {
    const r = locate(mod, root_, member);
    const c = r && (mods.get(r.file).cands.get(r.local) || mods.get(r.file).bare.get(r.local));
    if (c?.item) return { item: c.item, cand: c };
    return c && r.file === mod.rel ? { local: c.local } : null;
  };
  const countUsage = (refs) => {
    const seen = new Map();
    for (const { t, own } of refs) if (own?.item !== t.item) seen.set(t.cand, (seen.get(t.cand) || 0) + 1);
    for (const it of items) it.usage = Math.max(...candsOf(it).map((c) => seen.get(c) || 0));
  };

  const link = () => {
    for (const it of items) it.uses = new Set();
    const rendered = [];
    for (const mod of mods.values()) {
      for (const u of mod.usageRefs) {
        const t = refTarget(mod, u.root, u.member);
        if (t?.item) rendered.push({ t, own: u.owner && mod.cands.get(u.owner) });
      }
      for (const c of [...mod.cands.values(), ...mod.bare.values()]) {
        c.edges = new Set();
        c.localRefs = new Set();
        for (const r of c.refs) {
          const t = refTarget(mod, r.root, r.member);
          if (!t) continue;
          if (t.item) c.edges.add(t.item);
          else c.localRefs.add(t.local);
        }
      }
    }
    countUsage(rendered);
    for (const it of items) {
      for (const c of reachable(it.mod, candsOf(it)).cands) for (const e of c.edges) if (e !== it) it.uses.add(e);
    }
    for (const it of items) it.usedBy = new Set();
    for (const it of items) for (const u of it.uses) u.usedBy.add(it);
  };
  return { refTarget, countUsage, link };
}

export function noteProvided({ mods, items, fileOf, refTarget }) {
  for (const it of items) it.provided = [];
  for (const mod of mods.values()) {
    for (const p of mod.providerProps) {
      const t = refTarget(mod, p.root, null);
      const b = mod.bindings.get(p.ident);
      if (!t?.item || !b || b.isType || b.imported === '*') continue;
      const file = fileOf(mod, b.spec);
      if (!file || !CODE_EXT.has(path.extname(file).slice(1).toLowerCase()) || file === t.item.mod.rel) continue;
      const entry = { provider: t.cand === t.item.cand ? t.item.name : partNameIn(t.item, t.item.parts.find((x) => x.cand === t.cand)), prop: p.prop, value: p.ident, file, name: b.imported, from: mod.rel };
      const pm = t.item.mod;
      const contexts = t.cand.jsxNames.filter((n) => /^[A-Z]/.test(n) && !pm.cands.has(n) && !pm.bindings.has(n));
      const reads = (it) => it === t.item || contexts.some((n) => candsOf(it).some((c) => c.reach?.has(n)));
      for (const it of items) if (it.mod === pm && reads(it) && !it.provided.some((x) => x.file === file && x.name === entry.name && x.prop === entry.prop)) it.provided.push(entry);
    }
  }
}

export function placesSeen({ mods, items, refTarget, locate }) {
  const seenAt = new Map();
  const mountedApp = new Set();
  const rendered = new Set();
  const passedOn = new Set();
  for (const mod of mods.values()) {
    if (playground(mod)) continue;
    const met = new Set();
    for (const u of mod.usageRefs) {
      const t = refTarget(mod, u.root, u.member);
      if (!t?.item || (u.owner && mod.cands.get(u.owner)?.item === t.item)) continue;
      seenAt.set(t.item, (seenAt.get(t.item) ?? 0) + 1);
      met.add(t.item);
      rendered.add(t.item);
    }
    for (const local of mod.bindings.keys()) {
      const item = mod.cands.has(local) ? null : refTarget(mod, local)?.item;
      if (item && item.mod !== mod && !/^\p{Lu}/u.test(local)) passedOn.add(item);
      if (item && item.mod !== mod && !met.has(item)) seenAt.set(item, (seenAt.get(item) ?? 0) + 1);
    }
    for (const tag of mod.mounts) {
      const item = refTarget(mod, tag.root, tag.member)?.item;
      if (item && !tag.framed) mountedApp.add(item);
    }
  }
  for (const name of new Set([...mods.values()].flatMap((mod) => (playground(mod) ? [] : mod.loose)))) {
    const at = items.filter((it) => it.mod.via.get(it.exportName)?.endsWith(`.${name}`));
    if (at.length === 1 && !seenAt.get(at[0])) seenAt.set(at[0], 1);
  }
  const itemAt = new Map(items.map((it) => [`${it.mod.rel}\0${it.exportName}`, it]));
  for (const it of items) {
    const [, stem, word, ext] = /^(.+)\.([\w-]+)(\.[a-z]+)$/.exec(it.mod.rel) ?? [];
    const main = stem && !NOT_A_VARIANT.test(word) ? itemAt.get(`${stem}${ext}\0${it.exportName}`) : null;
    if (!main || seenAt.get(it) || !seenAt.get(main)) continue;
    seenAt.set(it, seenAt.get(main));
    it.usage = it.usage || main.usage;
  }
  if (mountedApp.size > 1) mountedApp.clear();
  const called = new Set();
  for (const mod of mods.values()) for (const name of mod.calls) {
    if (!PASCAL.test(name)) continue;
    const r = locate(mod, name, null);
    if (r) called.add(mods.get(r.file).cands.get(r.local));
  }
  return { seenAt, mountedApp, rendered, passedOn, called };
}
