import { candsOf, reachable } from './items.js';
import { libraryPackage } from './resolve.js';
import { PLAYGROUND_DIRS } from './walk.js';

export const playground = (mod) => mod.rel.split('/').slice(0, -1).some((d) => PLAYGROUND_DIRS.has(d.toLowerCase()));

export function itemsMounted(mods, refTarget) {
  const mounted = [];
  for (const mod of mods.values()) {
    if (playground(mod)) continue;
    for (const m of mod.mounts) {
      const t = refTarget(mod, m.root, m.member);
      if (t?.item && !mounted.includes(t.item)) mounted.push(t.item);
    }
  }
  return mounted;
}

export function appItems({ root, mods, items, roleOf, layouts, nextRoots, mounted, refTarget, countUsage }) {
  const routing = items.filter((it) => (it.mod.routeSpecs.length || it.mod.loaderTables.length) && !playground(it.mod));
  const strongRoots = new Set([...routing, ...layouts.map((l) => l.item), ...roleOf.keys(), ...nextRoots].filter((it) => !playground(it.mod)));
  const opaque = [...mods.values()].some((mod) => !playground(mod) && mod.opaqueMounts.some((name) => {
    const b = mod.bindings.get(name);
    return b && !refTarget(mod, name, null)?.item && mod.resolved.get(b.spec)?.kind === 'package';
  }));
  const library = libraryPackage(root, mods);
  const app = strongRoots.size > 0 || (!library && !opaque && mounted.some((it) => it.uses.size > 0));
  const inRoutes = [...mods.values()].filter((mod) => (mod.routeSpecs.length || mod.loaderTables.length) && !playground(mod)).flatMap((mod) => mod.usageRefs.filter((u) => !u.owner).map((u) => refTarget(mod, u.root, u.member)?.item).filter(Boolean));
  const appRoots = app ? new Set([...strongRoots, ...mounted, ...inRoutes]) : new Set();
  const inApp = new Set(appRoots);
  for (const todo = [...appRoots]; todo.length; ) for (const u of todo.pop().uses) if (!inApp.has(u)) (inApp.add(u), todo.push(u));
  if (app) {
    const live = new Map();
    for (const it of inApp) {
      if (!live.has(it.mod)) live.set(it.mod, new Set());
      for (const l of reachable(it.mod, candsOf(it)).names) live.get(it.mod).add(l);
    }
    const rendered = [];
    for (const mod of mods.values()) {
      const own = live.get(mod);
      const entry = !playground(mod) && (mod.mounts.length > 0 || mod.routeSpecs.length > 0 || mod.loaderTables.length > 0);
      if (!own && !entry) continue;
      for (const u of mod.usageRefs) {
        if (u.owner && mod.cands.has(u.owner) ? !own?.has(u.owner) : !own && !entry) continue;
        const t = refTarget(mod, u.root, u.member);
        if (!t?.item) continue;
        rendered.push({ t, own: u.owner && mod.cands.get(u.owner) });
      }
    }
    countUsage(rendered);
  }
  return { app, inApp };
}
