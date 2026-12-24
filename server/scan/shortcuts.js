import { builtinModules } from 'node:module';

const BUILTIN = new Set(builtinModules);
const EXT = /\.(?:[cm]?[jt]sx?|css|s[ac]ss|less|svg|png|jpe?g|webp|gif|json|vue|svelte)$/i;
const bare = (file) => file.replace(/\.(?:[cm]?[jt]sx?)$/i, '');

function indexOf(files) {
  const byEnd = new Map();
  const add = (key, at) => {
    const last = key.slice(key.lastIndexOf('/') + 1);
    if (!byEnd.has(last)) byEnd.set(last, new Set());
    byEnd.get(last).add(at);
  };
  for (const file of files) {
    const stem = bare(file);
    add(stem, stem);
    if (stem !== file || EXT.test(file)) add(file, file);
    if (stem.endsWith('/index')) add(stem.slice(0, -6), stem.slice(0, -6));
  }
  return byEnd;
}

function basesFor(suffix, index) {
  const last = suffix.slice(suffix.lastIndexOf('/') + 1);
  const out = new Set();
  for (const at of index.get(last) ?? []) {
    if (at === suffix) out.add('');
    else if (at.endsWith(`/${suffix}`)) out.add(at.slice(0, -suffix.length - 1));
  }
  return out;
}

const join = (dir, name) => (dir ? `${dir}/${name}` : name);
const shared = (a, b) => {
  const x = a.split('/');
  const y = b.split('/');
  let n = 0;
  while (n < x.length && n < y.length && x[n] === y[n]) n += 1;
  return n;
};

export function learnShortcuts({ unresolved, files, isPackage, scopeOf }) {
  const index = indexOf(files);
  const groups = new Map();
  for (const { from, spec } of unresolved) {
    const clean = spec.split('?')[0].replace(/\/+$/, '');
    const parts = clean.split('/');
    const name = clean.startsWith('@') && parts.length > 1 && parts[0].length > 1 ? parts.slice(0, 2).join('/') : parts[0];
    if (!clean || clean.startsWith('.') || BUILTIN.has(name) || clean.startsWith('node:') || isPackage(name)) continue;
    const scope = scopeOf(from) || '';
    const key = `${scope}\0${parts[0]}`;
    if (!groups.has(key)) groups.set(key, { scope, find: parts[0], specs: new Map() });
    groups.get(key).specs.set(clean, from);
  }
  const out = [];
  for (const { scope, find, specs } of groups.values()) {
    const votes = new Map();
    const vote = (rule, spec) => {
      const id = `${rule.find}\0${rule.to}`;
      if (!votes.has(id)) votes.set(id, { ...rule, specs: new Set() });
      votes.get(id).specs.add(spec);
    };
    for (const spec of specs.keys()) {
      const parts = spec.split('/');
      for (const base of basesFor(spec, index)) vote({ find, to: join(base, find), whole: true }, spec);
      if (parts.length > 1) for (const base of basesFor(parts.slice(1).join('/'), index)) vote({ find, to: base }, spec);
      if (parts.length > 2 && find.startsWith('@')) for (const base of basesFor(parts.slice(2).join('/'), index)) vote({ find: parts.slice(0, 2).join('/'), to: base }, spec);
    }
    const near = (rule) => shared(rule.to, scope) + (rule.whole ? 0.5 : 0);
    const left = new Set(specs.keys());
    while (left.size) {
      const best = [...votes.values()]
        .map((r) => ({ ...r, hits: [...r.specs].filter((s) => left.has(s)) }))
        .filter((r) => r.hits.length)
        .sort((a, b) => b.hits.length - a.hits.length || near(b) - near(a) || a.to.length - b.to.length)[0];
      if (!best) break;
      out.push({ scope, find: best.find, to: best.to, count: best.hits.length });
      for (const s of best.hits) left.delete(s);
    }
  }
  return out;
}
