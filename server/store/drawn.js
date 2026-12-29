import path from 'node:path';
import { getRoot } from './root.js';
import { KIND_DIR, NAME_RE, artifactDir } from './names.js';
import { drawnCodeHash, hash, oncePerCode, readCode, readCodeShared, readJson, readJsonShared, writeJson } from './files.js';

const DS_IMPORT = /from\s*["']@ds\/(\w+)\/\w+["']/g;

const componentDir = (name) => path.join(getRoot(), KIND_DIR.component, name);

const dsImports = oncePerCode((files) => {
  const out = new Set();
  for (const [f, text] of Object.entries(files)) {
    if (!f.endsWith('.tsx')) continue;
    for (const m of text.matchAll(DS_IMPORT)) if (NAME_RE.test(m[1])) out.add(m[1]);
  }
  return [...out];
});

export function importsOf(files) {
  const found = new Map();
  const missing = new Set();
  const walk = (code) => {
    for (const n of dsImports(code)) {
      if (found.has(n)) continue;
      const theirs = readCodeShared(componentDir(n));
      if (!theirs[`${n}.tsx`]) {
        missing.add(n);
        continue;
      }
      found.set(n, theirs);
      walk(theirs);
    }
  };
  walk(files);
  return { found, missing: [...missing] };
}

export const dependenciesOf = (files) => importsOf(files).found;
export const partsOf = (deps) => Object.fromEntries([...deps.keys()].sort().map((n) => [n, drawnCodeHash(deps.get(n))]));
export const partsLines = (parts) => Object.keys(parts).sort().map((n) => `${n}:${parts[n]}`).join('\n');
export const partsHash = (parts) => hash(partsLines(parts));

export function componentHashes() {
  const known = new Map();
  return (name) => {
    if (!known.has(name)) {
      const files = readCodeShared(componentDir(name));
      known.set(name, files[`${name}.tsx`] ? drawnCodeHash(files) : null);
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
  if (drawn && (!built || drawn.of === stampOf(built))) return { base: drawn.base, id: drawn.id };
  if (!built) return { base: null };
  return { base: built, id: drawn && partsHash(drawn.last.parts) === stampOf(built) ? drawn.last.id : undefined };
}

export function sceneNow(name) {
  const files = readCodeShared(artifactDir('page', name));
  const { found, missing } = importsOf(files);
  return { code: drawnCodeHash(files), parts: partsOf(found), missing };
}

function stillUsed(base, { parts, missing }) {
  const kept = Object.keys(parts).map((n) => [n, base[n] ?? parts[n]]);
  return Object.fromEntries([...kept, ...missing.filter((n) => base[n]).map((n) => [n, base[n]])]);
}

export function nextDrawn(prev, now, { look, built, lookOf }) {
  const { parts, code } = now;
  const kept = approvedWith(built, prev);
  const base = kept.base ? stillUsed(kept.base, now) : parts;
  if (!Object.keys(base).length) return null;
  const sameCode = prev?.code === code;
  const baseId = sameCode ? kept.id : undefined;
  const sameParts = Boolean(prev) && partsHash(prev.last.parts) === partsHash(parts);
  const id = (sameCode && (sameParts ? prev.last.id : partsHash(parts) === partsHash(base) && baseId)) || hash(`${code}\n${partsLines(parts)}`);
  const was = baseId && lookOf(baseId);
  const gone = Object.keys(base).some((n) => !parts[n]);
  const like = (known) => Object.entries(parts).every(([n, h]) => h === known?.[n]);
  const record = (from, fromId, last) => ({ of: stampOf(built), code, base: from, ...(fromId ? { id: fromId } : {}), last: { parts, id, ...last } });
  if (!gone && (like(base) || like(built) || (look && look === was))) return record(parts, id);
  const sure = (look && was) || (prev && !prev.last.unsure && Object.keys(base).every((n) => parts[n] === base[n] || parts[n] === prev.last.parts[n]));
  return record(base, baseId, sure ? {} : { unsure: true });
}

const NONE = { names: [], sure: true };

export function changedParts(built, drawn, { hashOf, now, willRedraw }) {
  const { base } = approvedWith(built, drawn);
  if (!base) return NONE;
  const changed = Object.keys(base).filter((n) => hashOf(n) !== base[n]).sort();
  if (!changed.length) return NONE;
  const { parts, missing } = now();
  const names = changed.filter((n) => parts[n] || missing.includes(n));
  if (!names.length || (!missing.length && Object.entries(parts).every(([n, h]) => h === built?.[n]))) return NONE;
  const upToDate = Boolean(drawn) && Object.entries(drawn.last.parts).every(([n, was]) => hashOf(n) === was);
  const sure = upToDate && !drawn.last.unsure;
  if (names.some((n) => hashOf(n) === null)) return { names, sure };
  const stillFine = !drawn || partsHash(drawn.last.parts) === partsHash(base);
  return !upToDate && stillFine && willRedraw() ? NONE : { names, sure };
}

export function drawnRecord(name) {
  const drawn = readJsonShared(path.join(artifactDir('page', name), 'checks.json'), null)?.drawn;
  return drawn?.base && drawn.last?.parts && drawn.last.id && typeof drawn.of === 'string' ? drawn : null;
}

export function renameDrawn(name, move, components, { code: codeWas, id }) {
  const file = path.join(artifactDir('page', name), 'checks.json');
  const drawn = drawnRecord(name);
  if (!drawn) return;
  const code = drawn.code === codeWas ? drawnCodeHash(readCode(artifactDir('page', name))) : drawn.code;
  writeJson(file, { ...readJson(file, {}), drawn: { of: stampOf(components), code, base: components, ...(id ? { id } : {}), last: { ...drawn.last, parts: move(drawn.last.parts) } } });
}

export const partsChangedUnder = (name, built, hashOf) =>
  changedParts(built.components, drawnRecord(name), { hashOf, now: () => sceneNow(name), willRedraw: () => redraws(`page/${name}`) });
