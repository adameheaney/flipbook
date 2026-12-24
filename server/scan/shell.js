import { SWITCH_MIN } from './switches.js';
import { SHELLISH } from './compounds.js';
import { reachable } from './items.js';

const NAVISH = /^(nav|aside|header|NavLink|Link|NavigationMenu|Sidebar\w*|Navbar\w*|Nav\w*|SideNav\w*|TopBar\w*|Header\w*|Menu\w*|Breadcrumb\w*)$/;
const NAVISH_COMPONENT = /nav|sidebar|header|menu|topbar|rail/i;

const hasNav = (it) => it.cand.jsxNames.some((n) => NAVISH.test(n)) || [...it.uses].some((u) => NAVISH_COMPONENT.test(u.name));
const rendersChildren = (it) => Boolean(it.cand.children) || reachable(it.mod, [it.cand]).cands.some((c) => c.jsxNames.includes('Outlet'));

export function findShell({ roleOf, layouts, nextShell, refTarget, addItem, giveName, link, mountedItems }) {
  function rootFrame() {
    const mounted = mountedItems();
    for (const it of mounted) {
      if (it.cand.children || it.glue) continue;
      if (!hasNav(it) && ![...it.uses].some((u) => SHELLISH.test(u.base))) continue;
      const mod = it.mod;
      const reach = reachable(mod, [it.cand]).names;
      let best = [];
      for (const sw of mod.switches) {
        if (!sw.owner || !reach.has(sw.owner)) continue;
        const seen = new Map();
        for (const t of sw.targets) {
          const r = refTarget(mod, t.root, t.member);
          const c = r?.item ? r.item.cand : r?.local ? mod.cands.get(r.local) : null;
          if (c && c !== it.cand) seen.set(c, r);
        }
        if (seen.size > best.length) best = [...seen.keys()];
      }
      if (best.length < SWITCH_MIN) continue;
      const added = [];
      for (const l of reach) {
        const c = mod.cands.get(l);
        if (c && !c.item && c !== it.cand) added.push(addItem(mod, c, c.local, { local: true, provided: [] }));
      }
      for (const a of added) giveName(a);
      if (added.length) link();
      return { frame: it, screens: best.map((c) => c.item).filter(Boolean) };
    }
    return null;
  }
  let shell = nextShell;
  if (!shell) shell = layouts.map((l) => l.item).find((it) => rendersChildren(it) && hasNav(it)) || null;
  if (!shell) {
    for (const l of layouts) {
      if (roleOf.get(l.item)?.role === 'page') continue;
      const frame = [...l.item.uses].filter((u) => SHELLISH.test(u.base) && !roleOf.has(u) && rendersChildren(u) && hasNav(u)).sort((a, b) => /Shell/.test(b.base) - /Shell/.test(a.base))[0];
      if (frame) {
        shell = frame;
        break;
      }
    }
  }
  const routed = layouts.length > 0 || [...roleOf.values()].some((r) => r.role === 'page');
  let shellFrom = null;
  if (!shell && !routed) {
    const found = rootFrame();
    if (found) {
      shell = found.frame;
      shellFrom = 'entry';
      for (const s of found.screens) if (!roleOf.has(s)) roleOf.set(s, { role: 'page' });
    }
  }
  if (shell) roleOf.set(shell, { role: 'shell' });
  return { shell, shellFrom };
}
