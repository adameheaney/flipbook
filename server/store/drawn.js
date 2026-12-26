import path from 'node:path';
import { getRoot } from './root.js';
import { KIND_DIR, NAME_RE, artifactDir } from './names.js';
import { codeHash, hash, readCode, readJson, readJsonShared, writeJson } from './files.js';

const DS_IMPORT = /from\s*["']@ds\/(\w+)\/\w+["']/g;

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

const stampOf = (built) => (built ? partsHash(built) : '');

export function approvedWith(built, drawn) {
  if (drawn && drawn.of === stampOf(built)) return { base: drawn.base, look: drawn.look };
  if (!built) return { base: drawn?.base ?? null, look: drawn?.look };
  return { base: built, look: drawn && partsHash(drawn.last.parts) === stampOf(built) ? drawn.last.look : undefined };
}

export function nextDrawn(prev, { parts, look, built }) {
  const kept = approvedWith(built, prev);
  const base = kept.base ?? parts;
  const record = (now, shown) => ({ of: stampOf(built), base: now, ...(shown ? { look: shown } : {}), last: { parts, ...(look ? { look } : {}) } });
  if ([partsHash(base), stampOf(built)].includes(partsHash(parts))) return record(parts, look || kept.look);
  return look && look === kept.look ? record(parts, look) : record(base, kept.look);
}

export function changedParts(built, drawn, hashOf, willRedraw) {
  if (built && Object.entries(built).every(([n, was]) => hashOf(n) === was)) return [];
  const { base } = approvedWith(built, drawn);
  if (!base) return [];
  const names = Object.keys(base).filter((n) => hashOf(n) !== base[n]).sort();
  if (!names.length || names.some((n) => hashOf(n) === null)) return names;
  const upToDate = drawn && Object.entries(drawn.last.parts).every(([n, was]) => hashOf(n) === was);
  const stillFine = !drawn || partsHash(drawn.last.parts) === partsHash(base);
  return !upToDate && stillFine && willRedraw() ? [] : names;
}

export function drawnRecord(name) {
  const drawn = readJsonShared(path.join(artifactDir('page', name), 'checks.json'), null)?.drawn;
  return drawn?.base && drawn.last?.parts && typeof drawn.of === 'string' ? drawn : null;
}

export function renameDrawn(name, move, components) {
  const file = path.join(artifactDir('page', name), 'checks.json');
  const drawn = drawnRecord(name);
  if (!drawn) return;
  writeJson(file, { ...readJson(file, {}), drawn: { ...drawn, of: stampOf(components), base: components, last: { ...drawn.last, parts: move(drawn.last.parts) } } });
}

export const partsChangedUnder = (name, built, hashOf) => changedParts(built.components, drawnRecord(name), hashOf, () => redraws(`page/${name}`));
