import path from 'node:path';
import { safeRead } from '../scan/safeRead.js';
import { parseModule, sliceModule } from './slice.js';
import { resolverFor } from '../scan/resolve.js';

const DEFAULT_MAX_BYTES = 120 * 1024;
const WHOLE_READ_BYTES = 60 * 1024;
const SLICED_READ_BYTES = 400 * 1024;

const byteLen = (s) => Buffer.byteLength(s, 'utf8');
const posix = path.posix;


const CODE_EXT = /\.(?:[cm]?[jt]sx?)$/;
const STYLE_EXT = /\.(?:css|scss|sass|less|pcss)$/;

function importSpecs(text) {
  const out = new Set();
  const re = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(text))) out.add(m[1]);
  return [...out];
}

function specTarget(scan, spec, fromFile) {
  const r = resolverFor(scan)(fromFile, spec);
  return r?.kind === 'file' ? r.file : null;
}

function missingTarget(scan, spec, fromFile) {
  return spec.startsWith('.') || Boolean(resolverFor(scan)(fromFile, spec)?.missing);
}

const MAX_LEVEL = 3;
let scanCaches = new WeakMap();
export const forgetScans = () => void (scanCaches = new WeakMap());

function cacheFor(scan) {
  let c = scanCaches.get(scan);
  if (!c) {
    const byFile = new Map();
    for (const comp of scan.components || []) {
      if (!byFile.has(comp.file)) byFile.set(comp.file, []);
      byFile.get(comp.file).push(comp);
    }
    c = { mods: new Map(), sheets: new Map(), blocks: new Map(), classes: new Map(), byFile, reals: new Map() };
    scanCaches.set(scan, c);
  }
  return c;
}

function moduleAt(ctx, p) {
  const mods = cacheFor(ctx.scan).mods;
  if (mods.has(p)) return mods.get(p);
  const r = safeRead(ctx.repo, p, SLICED_READ_BYTES, { reals: cacheFor(ctx.scan).reals });
  const m = r.text === undefined ? { path: r.path, skipped: r.skipped } : { path: r.path, text: r.text, big: byteLen(r.text) > WHOLE_READ_BYTES, mod: CODE_EXT.test(r.path) ? parseModule(r.path, r.text) : null };
  mods.set(p, m);
  if (!mods.has(m.path)) mods.set(m.path, m);
  return m;
}

function itemsIn(ctx, m) {
  const out = new Map();
  for (const c of cacheFor(ctx.scan).byFile.get(m.path) || []) {
    for (const name of [c.exportName, ...(c.parts || []).map((p) => p.exportName)]) out.set(m.mod?.exportsMap.get(name) ?? (name === 'default' ? '*default*' : name), c);
  }
  return out;
}

const localsOf = (items, id) => [...items].filter(([, c]) => c.id === id).map(([local]) => local);
const itemNames = (items) => [...new Set([...items.values()].map((c) => c.name))];

function resolveName(ctx, file, name, depth = 0) {
  const m = moduleAt(ctx, file);
  if (m.text === undefined || depth > 8) return null;
  if (!m.mod || name === '*') return { file: m.path, whole: true };
  const via = (r) => {
    const own = itemsIn(ctx, m);
    if (own.size && r.file !== m.path && !r.via) r.via = { file: m.path, names: itemNames(own) };
    return r;
  };
  const step = (spec, imported) => {
    const t = specTarget(ctx.scan, spec, m.path);
    if (!t) return null;
    const r = imported === null ? { file: moduleAt(ctx, t).path, whole: true } : resolveName(ctx, t, imported, depth + 1);
    return r && via(r);
  };
  const local = m.mod.exportsMap.get(name);
  if (local !== undefined) {
    const b = m.mod.imports.get(local);
    return b && !m.mod.declOf.has(local) ? step(b.spec, b.imported) : { file: m.path, local };
  }
  const named = m.mod.reexports.find((re) => re.exported === name);
  if (named) return step(named.spec, named.imported);
  if (name !== 'default') {
    for (const re of m.mod.reexports) {
      if (re.imported !== null || re.exported !== null) continue;
      const r = step(re.spec, name);
      if (r) return r;
    }
  }
  return m.mod.declOf.has(name) ? { file: m.path, local: name } : null;
}

function wholeSlice(mod) {
  return {
    text: mod.text,
    whole: true,
    left: [],
    imports: [...mod.imports].map(([local, b]) => ({ local, ...b })),
    sideImports: mod.stmts.filter((s) => s.kind === 'import' && !s.specs.length).map((s) => s.source),
  };
}

const shown = (names) => names.map((n) => (n === '*default*' ? 'its default export' : n));
const listed = (names, max = 8) => (names.length > max ? `${names.slice(0, max).join(', ')} and ${names.length - max} more` : names.join(', '));

function gather(ctx, comp, compText) {
  const { scan } = ctx;
  const skipped = [];
  const needs = new Map();
  const need = (file, root, level, parent, extra = {}) => {
    let n = needs.get(file);
    if (!n) {
      n = { file, roots: new Set(), values: new Set(), whole: false, level, children: [], via: null, provided: null };
      needs.set(file, n);
      if (parent) parent.children.push(n);
    }
    n.level = Math.min(n.level, level);
    if (root === null) n.whole = true;
    else n.roots.add(root);
    if (root !== null && extra.value) n.values.add(root);
    if (extra.via && !n.via) n.via = extra.via;
    if (extra.provided && !n.provided) n.provided = extra.provided;
    return n;
  };
  const target = (spec, from) => {
    const t = specTarget(scan, spec, from);
    if (!t && missingTarget(scan, spec, from)) skipped.push({ path: spec.startsWith('.') ? posix.join(posix.dirname(from), spec) : spec, reason: 'not found' });
    return t;
  };
  const compMod = moduleAt(ctx, comp.file);
  const compLocals = localsOf(itemsIn(ctx, compMod), comp.id);
  const self = need(compMod.path, compLocals[0] ?? null, 0, null);
  for (const l of compLocals) need(compMod.path, l, 0, null);
  for (const p of comp.provided || []) {
    const r = resolveName(ctx, p.file, p.name);
    const target = r ? moduleAt(ctx, r.file).path : p.file;
    need(target, r && !r.whole ? r.local : null, 1, self, { provided: p, value: true });
  }
  const bridges = new Map();
  const bridge = (barrel, name, definer, local) => {
    const exported = local === '*default*' ? 'default' : [...(definer.mod?.exportsMap || [])].find(([, l]) => l === local)?.[0];
    if (exported === undefined || exported === name) return;
    if (!bridges.has(barrel)) bridges.set(barrel, new Map());
    bridges.get(barrel).set(name, { from: definer.path, exported });
  };
  const follow = (n) => {
    const m = moduleAt(ctx, n.file);
    delete n.skip;
    if (m.text === undefined) {
      n.skip = m.skipped;
      return;
    }
    if (!m.mod) {
      n.slice = { text: m.text, whole: true, left: [], imports: [], sideImports: importSpecs(m.text) };
    } else {
      const items = itemsIn(ctx, m);
      const exclude = new Set([...items.keys()].filter((l) => !(n === self && compLocals.includes(l))));
      const part = n.whole ? null : sliceModule(m.mod, [...n.roots], exclude);
      n.slice = part && part.kept.length ? part : wholeSlice(m.mod);
      if (n !== self && items.size && !n.via) n.via = { file: m.path, names: itemNames(items) };
    }
    if (n !== self && n.slice.whole && m.big) {
      n.skip = `larger than ${Math.round(WHOLE_READ_BYTES / 1024)} KB`;
      return;
    }
    for (const spec of n.slice.sideImports) {
      const t = target(spec, m.path);
      if (!t) continue;
      if (!STYLE_EXT.test(t) && n.level < MAX_LEVEL) {
        const tm = moduleAt(ctx, t);
        need(tm.path, null, n.level + 1, n);
      }
    }
    for (const imp of n.slice.imports) {
      const t = target(imp.spec, m.path);
      if (!t) continue;
      if (STYLE_EXT.test(t)) continue;
      const deep = n.level >= MAX_LEVEL;
      const r = resolveName(ctx, t, imp.imported);
      if (!r) {
        const tm = moduleAt(ctx, t);
        if (deep) continue;
        if (tm.text === undefined) skipped.push({ path: tm.path, reason: tm.skipped });
        else need(tm.path, null, n.level + 1, n);
        continue;
      }
      const rm = moduleAt(ctx, r.file);
      if (!r.whole && rm.path === self.file && compLocals.includes(r.local)) continue;
      if (!r.whole && itemsIn(ctx, rm).has(r.local)) continue;
      if (imp.isType && (r.via || itemsIn(ctx, rm).size)) continue;
      if (deep && !needs.has(rm.path)) continue;
      const barrel = moduleAt(ctx, t).path;
      if (!r.whole && !imp.isType && rm.path !== barrel) bridge(barrel, imp.imported, rm, r.local);
      need(rm.path, r.whole ? null : r.local, n.level + 1, n, { via: r.via, value: !imp.isType });
    }
  };
  let progress = true;
  while (progress) {
    progress = false;
    for (const n of [...needs.values()].sort((a, b) => a.level - b.level)) {
      const key = n.whole ? '*' : [...n.roots].sort().join('\0');
      if (n.done === key) continue;
      n.done = key;
      progress = true;
      follow(n);
    }
  }
  const helpers = [];
  const visit = (n) => {
    for (const c of n.children) {
      if (c === self || helpers.some((h) => h.need === c)) continue;
      if (c.skip) skipped.push({ path: c.file, reason: c.skip });
      else helpers.push({ need: c, path: moduleAt(ctx, c.file).path, text: c.slice.text, role: 'helper', level: c.level, note: c.slice.whole ? '' : `only ${listed(shown([...c.roots]))} and what ${c.roots.size > 1 ? 'they use' : 'it uses'}` });
      visit(c);
    }
  };
  visit(self);
  for (const h of helpers) {
    const n = h.need;
    const names = listed(shown([...n.values]));
    const many = n.values.size > 1;
    if (n.provided) h.brief = (`The app passes ${n.provided.provider} ${n.provided.prop}={${n.provided.value}} (in ${n.provided.from}), and ${n.provided.value} comes from ${h.path}, included below: the port must cover those values too.`);
    else if (n.via && n.values.size && !n.slice.whole) h.brief = (`${names} ${many ? 'are' : 'is'} exported next to ${listed(n.via.names, 4)} (${n.via.file}); a port imports only components from the design system, so ${many ? 'they are' : 'it is'} included below to inline.`);
    delete h.need;
  }
  for (const [barrel, names] of bridges) {
    if (barrel === self.file) continue;
    const groups = new Map();
    for (const [name, b] of names) {
      if (!/^[A-Za-z_$][\w$]*$/.test(name) || !helpers.some((h) => h.path === b.from)) continue;
      if (!groups.has(b.from)) groups.set(b.from, []);
      groups.get(b.from).push(b.exported === name ? name : `${b.exported} as ${name}`);
    }
    if (!groups.size) continue;
    const spec = (to) => {
      const rel = posix.relative(posix.dirname(barrel), to);
      return rel.startsWith('.') ? rel : `./${rel}`;
    };
    const all = [...groups.values()].flat().map((x) => x.split(' as ').pop());
    const text = `${[...groups].map(([from, list]) => `import { ${list.join(', ')} } from '${spec(from)}';`).join('\n')}\nexport { ${all.join(', ')} };\n`;
    const had = helpers.find((h) => h.path === barrel);
    if (had) had.text = `${had.text.trimEnd()}\n\n${text}`;
    else helpers.push({ path: barrel, text, role: 'helper', level: 1, note: `only the re-exports of ${listed(all)}, pointed at the files that define them` });
  }
  if (self.slice && !self.slice.whole) self.slice.text += exportList(compMod.mod, comp.parts?.length ? compLocals : [], compLocals[0]);
  const selfSlice = self.slice || { text: compText, whole: true, left: []};
  const own = [comp.name, ...(comp.parts?.length ? ['its parts'] : [])];
  const selfNote = selfSlice.whole ? '' : `only ${listed(own)} and what ${own.length > 1 ? 'they use' : 'it uses'}; the rest of the file (${listed(selfSlice.left.filter((x) => x !== '*default*'))}) was left out`;
  return { self: { path: compMod.path || comp.file, text: selfSlice.text, note: selfNote }, helpers, skipped };
}

function exportList(mod, locals, root) {
  const inline = new Set(mod.stmts.filter((s) => s.kind === 'decl' && /^export\b/.test(mod.text.slice(s.start, s.end))).flatMap((s) => s.names));
  const listed = [...mod.exportsMap].filter(([name, local]) => name !== 'default' && locals.includes(local) && !inline.has(local));
  const main = mod.exportsMap.get('default') === root && !inline.has(root) && root !== '*default*' ? `\nexport default ${root};\n` : '';
  return main + (listed.length ? `\nexport { ${listed.map(([name, local]) => (name === local ? name : `${local} as ${name}`)).join(', ')} };\n` : '');
}

export function sourceOf(repo, scan, id, { maxBytes = DEFAULT_MAX_BYTES } = {}) {
  const comp = scan.components.find((c) => c.id === id);
  const empty = { id, name: comp?.name ?? id, role: comp?.role ?? 'component', files: [], uses: [], skipped: [] };
  if (!comp) return { ...empty, skipped: [{ path: id, reason: 'not in the scan' }] };
  const own = safeRead(repo, comp.file, undefined, { reals: cacheFor(scan).reals });
  if (own.text === undefined) return { ...empty, skipped: [{ path: comp.file, reason: own.skipped }] };

  const got = gather({ repo, scan }, comp, own.text);
  const skipped = [...got.skipped];
  let kept = got.helpers;
  const size = () => byteLen(got.self.text) + kept.reduce((n, f) => n + byteLen(f.text), 0);
  const order = [...kept].sort((a, b) => (a.level > 1 ? 0 : 1) - (b.level > 1 ? 0 : 1) || (a.level > 1 ? b.level - a.level : 0) || byteLen(b.text) - byteLen(a.text) || (a.path < b.path ? -1 : 1));
  while (order.length && size() > maxBytes) {
    const drop = order.shift();
    kept = kept.filter((f) => f !== drop);
    skipped.push({ path: drop.path, reason: `left out to stay within ${Math.round(maxBytes / 1024)} KB` });
  }
  const uses = (comp.uses || []).filter((u) => u !== comp.id).map((u) => scan.components.find((c) => c.id === u)).filter(Boolean).map((c) => ({ name: c.name, flipbook: c.name }));
  const file = (f, role) => ({ path: f.path, text: f.text, role, ...(f.note ? { note: f.note } : {}) });
  const notes = kept.filter((f) => f.brief).map((f) => f.brief);
  return { id, name: comp.name, role: comp.role, files: [file(got.self, 'component'), ...kept.map((f) => file(f, 'helper'))], uses, ...(notes.length ? { notes } : {}), skipped };
}
