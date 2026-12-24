import { routeTarget } from './compounds.js';

const NEXT_APP_FILES = /^(layout|template|loading|error|not-found|global-error|default)$/;

export function findRoutes({ mods, deps, fileOf, resolveExport, refTarget }) {
  const roleOf = new Map();
  const layouts = [];
  const defaultItemOf = (mod, spec) => {
    const file = fileOf(mod, spec);
    const r = file && resolveExport(file, 'default');
    return (r && r.local && mods.get(r.file)?.cands.get(r.local)?.item) || null;
  };
  const joinRoute = (parent, seg) => {
    let p = seg === null || seg === '' ? parent : seg.startsWith('/') ? seg : `${parent === '/' ? '' : parent}/${seg}`;
    p = p.replace(/\/{2,}/g, '/');
    if (p.length > 1) p = p.replace(/\/$/, '');
    return p || '/';
  };
  const walkSpec = (mod, spec, parent) => {
    const full = spec.index ? parent : joinRoute(parent, spec.path);
    const chain = spec.targets.map((x) => refTarget(mod, x.root, x.member)).filter((t) => t?.item && t.cand === t.item.cand).map((t) => t.item);
    const at = routeTarget(chain.map((x) => x.cand));
    const it = chain[at];
    for (const wrapper of chain.slice(0, Math.max(0, at))) layouts.push({ item: wrapper, path: full });
    if (it) {
      if (!spec.children.length) {
        if (!roleOf.has(it)) roleOf.set(it, { role: 'page', route: full });
      } else layouts.push({ item: it, path: full });
    }
    for (const c of spec.children) walkSpec(mod, c, full);
  };
  for (const mod of mods.values()) {
    for (const ri of mod.routeImports) {
      const file = fileOf(mod, ri.spec);
      const r = file && resolveExport(file, ri.imported);
      const target = r && mods.get(r.file);
      const specs = target && r.local && target.routeConsts.get(r.local);
      if (specs && !target.routeSpecs.length) target.routeSpecs.push(...specs);
    }
  }
  for (const mod of mods.values()) for (const spec of mod.routeSpecs) walkSpec(mod, spec, '/');

  for (const mod of mods.values()) {
    if (!mod.loaderTables.length) continue;
    const paths = new Map();
    const near = [mod.rel, ...[...mod.resolved.values()].filter((r) => r.kind === 'file').map((r) => r.file)];
    for (const f of near) for (const t of mods.get(f)?.pathTables || []) for (const [k, v] of t) if (!paths.has(k)) paths.set(k, v);
    const modItems = [...mod.cands.values()].map((c) => c.item).filter(Boolean);
    const defaultItem = modItems.find((it) => it.exportName === 'default');
    for (const t of mod.loaderTables) {
      const loaded = t.entries.map((e) => ({ ...e, it: defaultItemOf(mod, e.spec) })).filter((e) => e.it);
      if (loaded.filter((e) => paths.has(e.key)).length < 2) continue;
      const own = t.owner && mod.cands.get(t.owner)?.item;
      const pickers = own ? [own] : defaultItem ? [defaultItem] : modItems;
      let base = '/';
      for (const p of pickers) {
        const r = roleOf.get(p);
        if (r?.role === 'page') {
          base = (r.route || '/').replace(/\/\*$/, '') || '/';
          roleOf.delete(p);
        }
        if (!layouts.some((l) => l.item === p)) layouts.push({ item: p, path: base });
      }
      for (const { it, key } of loaded) {
        if (roleOf.has(it) || pickers.includes(it)) continue;
        const e = { key };
        const p = paths.get(e.key);
        roleOf.set(it, { role: 'page', ...(p !== undefined ? { route: joinRoute(base, p) } : {}) });
      }
    }
  }

  let nextShell = null;
  const nextRoots = new Set();
  if (deps.has('next')) {
    for (const mod of mods.values()) {
      const m = /^(?:(?:.*\/)?src\/|(?:.*\/)?)?(app|pages)\/(.*)$/.exec(mod.rel);
      if (!m) continue;
      const top = mod.rel.slice(0, mod.rel.length - m[2].length - m[1].length - 1);
      if (top.split('/').filter(Boolean).some((s) => s === 'node_modules')) continue;
      const rest = m[2];
      const def = resolveExport(mod.rel, 'default');
      const c = def && def.local && mods.get(def.file)?.cands.get(def.local);
      const it = c && c.item;
      if (!it) continue;
      const segs = rest.replace(/\.[a-z]+$/i, '').split('/');
      const leaf = segs.pop();
      if (m[1] === 'app') {
        if (segs.some((s) => s.startsWith('@') || s.startsWith('(.'))) continue;
        const folders = segs.filter((s) => !/^\(.*\)$/.test(s));
        if (leaf === 'page') {
          if (!roleOf.has(it)) roleOf.set(it, { role: 'page', route: `/${folders.join('/')}` });
        } else if (NEXT_APP_FILES.test(leaf)) {
          nextRoots.add(it);
          if (leaf === 'layout' && segs.length === 0 && !nextShell) nextShell = it;
        }
      } else {
        if (segs.length === 0 && (leaf === '_app' || leaf === '_document')) nextRoots.add(it);
        if (leaf.startsWith('_') || segs[0] === 'api') continue;
        const parts = leaf === 'index' ? segs : [...segs, leaf];
        if (!roleOf.has(it)) roleOf.set(it, { role: 'page', route: `/${parts.join('/')}` });
      }
    }
  }
  return { roleOf, layouts, nextShell, nextRoots };
}
