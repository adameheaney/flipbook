import path from 'node:path';
import { getRoot } from './root.js';
import { KIND_DIR, NAME_RE, artifactDir } from './names.js';
import { codeHash, hash, readCode, readJsonShared } from './files.js';

const DS_IMPORT = /from\s*["']@ds\/(\w+)\/\w+["']/g;
const MOST_KNOWN = 50;

const componentDir = (name) => path.join(getRoot(), KIND_DIR.component, name);

function dsImports(files) {
  const out = new Set();
  for (const [f, text] of Object.entries(files)) {
    if (!f.endsWith('.tsx')) continue;
    for (const m of text.matchAll(DS_IMPORT)) if (NAME_RE.test(m[1])) out.add(m[1]);
  }
  return [...out];
}

export function dependenciesOf(files) {
  const found = new Map();
  const walk = (code) => {
    for (const n of dsImports(code)) {
      if (found.has(n)) continue;
      const theirs = readCode(componentDir(n));
      if (!theirs[`${n}.tsx`]) continue;
      found.set(n, theirs);
      walk(theirs);
    }
  };
  walk(files);
  return found;
}

export const partsOf = (deps) => Object.fromEntries([...deps.keys()].sort().map((n) => [n, codeHash(deps.get(n))]));
export const partsLines = (parts) => Object.keys(parts).sort().map((n) => `${n}:${parts[n]}`).join('\n');
export const partsHash = (parts) => hash(partsLines(parts));

export function componentHashes() {
  const known = new Map();
  return (name) => {
    if (!known.has(name)) {
      const files = readCode(componentDir(name));
      known.set(name, files[`${name}.tsx`] ? codeHash(files) : null);
    }
    return known.get(name);
  };
}

let redraws = () => false;
export function setRedraws(fn) {
  redraws = fn || (() => false);
}

export function nextDrawn(prev, { parts, look, built }) {
  const uses = partsHash(parts);
  const first = built ? {} : { first: prev?.first ?? parts };
  if (look && prev?.look === look) return { ...prev, uses: [...prev.uses.filter((u) => u !== uses), uses].slice(-MOST_KNOWN), parts };
  if (look && prev?.look && prev.uses.includes(uses)) return { ...prev, look, parts };
  const base = built ?? prev?.first;
  const from = prev && base && prev.uses.includes(partsHash(base)) ? prev.parts : prev?.from;
  return { ...(look ? { look } : {}), uses: [uses], parts, ...(from ? { from } : {}), ...first };
}

export function changedParts(base, drawn, hashOf, willRedraw) {
  const names = Object.keys(base).filter((n) => hashOf(n) !== base[n]).sort();
  if (!names.length) return [];
  const same = Boolean(drawn?.uses.includes(partsHash(base)));
  const known = Boolean(drawn) && names.every((n) => drawn.parts[n] === hashOf(n));
  if (same && known) return [];
  if (!known && (same || !drawn) && willRedraw()) return [];
  const since = names.filter((n) => drawn?.from && drawn.from[n] !== hashOf(n));
  return since.length ? since : names;
}

export function drawnRecord(name, files = readCode(artifactDir('page', name))) {
  const kept = readJsonShared(path.join(artifactDir('page', name), 'checks.json'), null);
  return kept?.drawn && Array.isArray(kept.drawn.uses) && kept.drawn.parts && kept.code === codeHash(files) ? kept.drawn : null;
}

export function partsChangedUnder(name, built, hashOf) {
  if (built.components && Object.entries(built.components).every(([n, was]) => hashOf(n) === was)) return [];
  const drawn = drawnRecord(name);
  const base = built.components ?? drawn?.first;
  return base ? changedParts(base, drawn, hashOf, () => redraws(`page/${name}`)) : [];
}
