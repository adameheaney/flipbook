import fs from 'node:fs';
import path from 'node:path';
import { appHash, appTarget } from '../app/files.js';
import { isCurrentFinding } from '../checks/findings.js';
import { packageVersions, sharingLookups } from '../compile/packages.js';
import { getRoot, repoRoot, HttpError } from './root.js';
import { getTokens, resolvedTokens, usedTokenNames } from './tokens.js';
import { artifactDir } from './names.js';
import { dependenciesOf, drawnRecord, nextDrawn, partsHash, partsLines, partsOf, sceneNow } from './drawn.js';
import { lookOf, saveLook, sawIt } from './looks.js';
import { shellIndex, shellStamp, listArtifacts } from './items.js';
import { hash, forget, readCode, readCodeShared, readJson, readJsonShared, refuseOutside, writeText, drawnCodeHash } from './files.js';
import { listAllRuns } from './runs.js';

export function readChecks(kind, name) {
  return checksRecord(kind, name) || [];
}

const tokenInputs = new Map();
const MAX_TOKEN_INPUTS = 1000;

function tokensInputOf(files, deps, key) {
  const hit = tokenInputs.get(key);
  if (hit !== undefined) return hit;
  const names = new Set(usedTokenNames(files));
  for (const code of deps.values()) for (const n of usedTokenNames(code)) names.add(n);
  const light = resolvedTokens();
  const values = Object.fromEntries([...names].sort().map((n) => [n, n in light ? light[n] : null]));
  const dark = resolvedTokens('dark');
  const value = { light: hash(JSON.stringify({ light: values })), dark: hash(JSON.stringify([...names].sort().map((n) => dark[n] ?? null))) };
  if (tokenInputs.size >= MAX_TOKEN_INPUTS) tokenInputs.delete(tokenInputs.keys().next().value);
  tokenInputs.set(key, value);
  return value;
}

const targets = new Map();
function appFileHash(spec, app) {
  const key = `${app}\n${spec}`;
  const had = targets.get(key);
  const known = had ? appHash(app, { file: had }) : null;
  if (known !== null) return `${had}:${known}`;
  const at = appTarget(spec, { app, root: getRoot() });
  if (!at) return null;
  const file = path.relative(app, at).replace(/\\/g, '/');
  if (targets.size > 5000) targets.clear();
  targets.set(key, file);
  return `${file}:${appHash(app, { file })}`;
}

const APP_FILE = /["'](@app\/[^"'?\n]+)/g;
function appSourceHash(sets) {
  const app = repoRoot();
  if (!app) return '';
  const used = new Set();
  for (const set of sets) for (const text of Object.values(set)) for (const m of text.matchAll(APP_FILE)) {
    const at = appFileHash(m[1], app);
    if (at) used.add(at);
  }
  return used.size ? hash([...used].sort().join('\n')) : '';
}

export function checkInputs(kind, name, files = readCodeShared(artifactDir(kind, name)), shells = null) {
  const deps = dependenciesOf(files);
  const code = drawnCodeHash(files);
  const uses = partsLines(partsOf(deps));
  const inputs = tokensInputOf(files, deps, `${getTokens().hash}\n${code}\n${uses}`);
  const against = { tokens: inputs.light };
  if (kind === 'page') {
    const spec = readJsonShared(path.join(artifactDir(kind, name), 'spec.json'), null) || {};
    const shell = shellStamp(kind, spec, shells ?? shellIndex());
    if (shell) against.shell = shell.hash;
    if (deps.size) against.sees = hash(JSON.stringify([inputs.dark, spec.examples ?? null, spec.states ?? null]));
  }
  if (deps.size) against.uses = hash(uses);
  const codeOf = (set) => Object.entries(set).filter(([f]) => /\.[cm]?[jt]sx?$/.test(f)).map(([, text]) => text);
  const packages = packageVersions([...codeOf(files), ...[...deps.values()].flatMap(codeOf)]);
  if (packages.length) against.packages = hash(packages.join('\n'));
  const app = appFolderHash();
  if (app) against.app = app;
  const source = appSourceHash([files, ...deps.values()]);
  if (source) against.source = source;
  against.code = code;
  return against;
}

const cleanFindings = (list) => list.filter((f) => isCurrentFinding(f) && typeof f.text === 'string');

export const checksState = (kind, name, shells) => checksStateWith(kind, name, shells).state;

function checksStateWith(kind, name, shells) {
  const dir = artifactDir(kind, name);
  const kept = readJsonShared(path.join(dir, 'checks.json'), null);
  const files = readCodeShared(dir);
  if (!kept || !Array.isArray(kept.findings) || kept.code !== drawnCodeHash(files)) return { files, state: { checked: false, current: false, findings: [], at: null, changed: [] } };
  const findings = structuredClone(cleanFindings(kept.findings));
  const at = typeof kept.at === 'string' ? kept.at : null;
  const was = kept.against;
  if (!was || typeof was !== 'object') return { files, state: { checked: true, current: false, findings, at, changed: [] } };
  const now = checkInputs(kind, name, files, shells);
  const changed = [];
  if (!getTokens().broken && was.tokens !== now.tokens) changed.push('tokens');
  if ((was.shell ?? null) !== (now.shell ?? null)) changed.push('shell');
  if ((was.uses ?? null) !== (now.uses ?? null)) changed.push('components');
  if ((was.packages ?? null) !== (now.packages ?? null)) changed.push('packages');
  if ((was.app ?? null) !== (now.app ?? null)) changed.push('app');
  if ((was.source ?? null) !== (now.source ?? null)) changed.push('source');
  return { files, now, state: { checked: true, current: !changed.length, findings, at, changed } };
}

export function checksRecord(kind, name) {
  const state = checksState(kind, name);
  return state.current ? state.findings : null;
}

function drawnNow(kind, name, against, look) {
  if (kind !== 'page' || look === undefined) return null;
  const now = sceneNow(name);
  const known = drawnRecord(name);
  if (partsHash(now.parts) !== (against.uses ?? partsHash({}))) return known;
  const built = readJson(path.join(artifactDir(kind, name), 'spec.json'), null)?.builtAgainst?.components;
  const drawn = nextDrawn(known, now, { look, built, lookOf: (id) => lookOf(name, id) });
  if (drawn) saveLook(name, drawn.last.id, look, { ...against, code: now.code }, drawn.id);
  return drawn;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function saveChecks(kind, name, findings, checked = false, against = checkInputs(kind, name), look = undefined) {
  const dir = artifactDir(kind, name);
  refuseOutside(dir);
  const file = path.join(dir, 'checks.json');
  if (!findings.length && !checked) {
    if (fs.existsSync(file)) {
      fs.rmSync(file);
      forget(file);
    }
    return;
  }
  if (!fs.existsSync(path.join(dir, 'spec.json'))) throw new HttpError(404, `${name} not found.`);
  const { code: drawn, sees, ...inputs } = against && typeof against === 'object' && !Array.isArray(against) ? against : checkInputs(kind, name);
  const code = drawnCodeHash(readCode(dir));
  if (typeof drawn === 'string' && drawn !== code) return { stale: true };
  const kept = readJson(file, null);
  const known = typeof kept?.at === 'string' && kept.code === code && same(kept.against, inputs);
  const seen = drawnNow(kind, name, sees === undefined ? inputs : { ...inputs, sees }, look);
  const at = known ? kept.at : new Date().toISOString();
  const next = { code, against: inputs, at, findings, ...(seen ? { drawn: seen } : {}) };
  if (!same(kept, next)) writeText(file, JSON.stringify(next, null, 2) + '\n');
  return { stale: false };
}

export const checksDue = () => sharingLookups(dueNow);

function dueNow() {
  const out = [];
  const items = listArtifacts();
  const shells = shellIndex();
  for (const a of items) {
    if (!a.hasCode || a.spec.status !== 'approved') continue;
    const { state, files, now } = checksStateWith(a.kind, a.name, shells);
    const unseen = a.kind === 'page' && !a.spec.link && Boolean(now?.uses) && !sawIt(a.name, drawnRecord(a.name)?.last.id, now, { anyInputs: Boolean(getTokens().broken) });
    if (state.current && !unseen) continue;
    const drew = Boolean(a.spec.link) && drewBefore(state);
    out.push({ kind: a.kind, name: a.name, against: now || checkInputs(a.kind, a.name, files, shells), ...(drew || (state.checked && !a.spec.link) ? {} : { first: true }), ...(a.spec.link ? { linked: true } : {}) });
  }
  return out.sort((a, b) => Number(Boolean(b.first)) - Number(Boolean(a.first)));
}

const AROUND_IT = ['app', 'tokens', 'components', 'packages', 'shell'];
export const drewBefore = (state) => state.checked && !state.current && state.changed.length > 0 && state.changed.every((c) => AROUND_IT.includes(c)) && !state.findings.some((f) => f.rule === 'render-error' || f.rule === 'blank');

export function appFiles(root = getRoot()) {
  const base = path.join(root, 'app');
  const out = [];
  const walk = (rel) => {
    let entries;
    try {
      entries = fs.readdirSync(path.join(base, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const at = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(at);
      else out.push(at);
    }
  };
  walk('');
  return out.sort();
}

let appSeen = null;
export function appFolderHash(root = getRoot()) {
  if (appSeen?.root === root) return appSeen.hash;
  const files = appFiles(root);
  appSeen = { root, hash: files.length ? hash(files.map((f) => `${f}:${appHash(path.join(root, 'app'), { file: f })}`).join('\n')) : '' };
  queueMicrotask(() => {
    appSeen = null;
  });
  return appSeen.hash;
}

export function checkBasis() {
  const app = appFolderHash();
  return app ? `${getTokens().hash}-${app}` : getTokens().hash;
}

export function variantWantsCheck(run, v, tokensHash = checkBasis()) {
  if (!run || !v || v.status !== 'ready') return false;
  if (run.import && run.approved === v.id) return !v.checked;
  if (v.checked && v.checkedTokens === tokensHash) return false;
  return !run.approved;
}

export const CHECK_BACKLOG = 12;

export function checkWindow(runs = listAllRuns(), tokensHash = checkBasis()) {
  const out = [];
  for (const run of runs) {
    if (!run || run.kind === 'tokens' || run.import || !Array.isArray(run.variants)) continue;
    for (const v of run.variants) if (variantWantsCheck(run, v, tokensHash)) out.push({ key: `${run.id}/${v.id}`, at: v.writtenAt || v.finishedAt || 0 });
  }
  return new Set(out.sort((a, b) => b.at - a.at).slice(0, CHECK_BACKLOG).map((j) => j.key));
}
