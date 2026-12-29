import fs from 'node:fs';
import path from 'node:path';
import { appHash, standInsUsed } from '../app/files.js';
import { redesigns } from '../app/redesigns.js';
import { getRoot, repoRoot, HttpError } from './root.js';
import { getTokens, resolvedTokens, assertTokensReadable, usedTokenNames } from './tokens.js';
import { KIND_DIR, NAME_RE, checkName, checkNewName, checkKind, artifactDir } from './names.js';
import { hash, readText, jsonEntry, readJsonShared, readJson, writeJson, listDir, readCode, codeHash, earlierCodeHashes, refuseOutside, checkFoldersIn } from './files.js';
import { isObject, refuseUnreadable, specRel } from './unreadable.js';
import { standardsFor, standardHash } from './rules.js';
import { approvedWith, componentHashes, dependenciesOf, drawnRecord, partsChangedUnder, partsOf } from './drawn.js';
import { logDecision } from './log.js';
import { personSpec, withoutMarks } from '../rounds/personExamples.js';

const NOT_DESIGN = ['builtAgainst', 'approvedFrom', 'status', 'specDirty', 'name', 'kind', 'default', 'contentWidths', 'group', 'builtInApp'];
export const designFields = (spec) => Object.fromEntries(Object.entries(spec || {}).filter(([k]) => !NOT_DESIGN.includes(k)));
export const designOf = (spec) => withoutMarks(designFields(spec));

export const MAX_GROUP = 40;
export const keptGroup = (spec) => (typeof spec?.group === 'string' && spec.group.trim() ? { group: spec.group } : {});

export function groupProblem(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return 'group is text: the name of a group, or "" to take the item out of its group.';
  if (value.trim().length > MAX_GROUP) return `group is a name up to ${MAX_GROUP} characters.`;
  return '';
}

export function withGroup(spec, value) {
  const { group: _old, ...rest } = spec;
  const group = typeof value === 'string' ? value.trim() : '';
  return group ? { ...rest, group } : rest;
}

export function shellIndex() {
  const base = path.join(getRoot(), KIND_DIR.shell);
  const byName = new Map();
  for (const name of listDir(base)) {
    if (!NAME_RE.test(name)) continue;
    const spec = readJson(path.join(base, name, 'spec.json'), null);
    if (!isObject(spec)) continue;
    byName.set(name, { spec, hasCode: Boolean(readText(path.join(base, name, `${name}.tsx`))) });
  }
  const names = [...byName.keys()];
  const defaultName = names.find((n) => byName.get(n).spec.default === true) || names[0] || null;
  const hashes = new Map();
  const withSlots = (code, name) => hash(`${code}\n${JSON.stringify(byName.get(name)?.spec.slots || [])}`);
  const hashOf = (name) => {
    if (!hashes.has(name)) hashes.set(name, withSlots(codeHash(readCode(path.join(base, name))), name));
    return hashes.get(name);
  };
  const accepted = new Map();
  const hashesOf = (name) => {
    if (!accepted.has(name)) accepted.set(name, [hashOf(name), ...earlierCodeHashes(path.join(base, name)).map((code) => withSlots(code, name))]);
    return accepted.get(name);
  };
  const isHashOf = (name, stored) => stored === hashOf(name) || hashesOf(name).includes(stored);
  return { byName, defaultName, hashOf, hashesOf, isHashOf, componentHash: componentHashes() };
}

export function shellFor(spec, index = shellIndex()) {
  const own = spec?.shell;
  if (own === 'none') return null;
  const want = own && typeof own === 'object' ? own : {};
  const chosen = typeof want.name === 'string' && index.byName.has(want.name);
  const name = chosen ? want.name : index.defaultName;
  if (!name) return null;
  const props = want.props && typeof want.props === 'object' && !Array.isArray(want.props) ? want.props : {};
  return { name, props, chosen };
}

export function previewShell(spec) {
  if (spec?.kind !== 'page') return null;
  if (spec.name) {
    const current = readJson(path.join(artifactDir('page', spec.name), 'spec.json'), null);
    if (current) spec = { ...spec, shell: keptShell(current.shell, spec.shell, current.status === 'draft') };
  }
  const index = shellIndex();
  const sh = shellFor(spec, index);
  return sh && index.byName.get(sh.name)?.hasCode ? { name: sh.name, props: sh.props } : null;
}

export function keptShell(own, designed, first = false) {
  if (own === 'none') return 'none';
  const name = own && typeof own === 'object' && typeof own.name === 'string' ? own.name : undefined;
  if (first && designed === 'none' && !name) return 'none';
  const props = designed && typeof designed === 'object' && designed.props && typeof designed.props === 'object' ? designed.props : own && typeof own === 'object' ? own.props : undefined;
  return name || (props && Object.keys(props).length) ? { ...(name ? { name } : {}), props: props || {} } : undefined;
}

export function setDefaultShell(name) {
  const index = shellIndex();
  if (!index.byName.has(checkName(name))) throw new HttpError(404, `There is no app shell named ${name}.`);
  for (const [n, s] of index.byName) {
    const want = n === name;
    if (Boolean(s.spec.default) !== want) saveSpec('shell', n, { ...s.spec, default: want });
  }
  logDecision({ action: 'default-shell', kind: 'shell', name });
}

export function shellStamp(kind, spec, index) {
  if (kind !== 'page') return null;
  const sh = shellFor(spec, index);
  if (!sh || !index.byName.get(sh.name)?.hasCode) return null;
  return { name: sh.name, hash: index.hashOf(sh.name) };
}

export function tokenValues(names) {
  const resolved = resolvedTokens();
  const tokens = {};
  for (const n of names) if (n in resolved) tokens[n] = resolved[n];
  const inDark = resolvedTokens('dark');
  const dark = {};
  for (const n of Object.keys(tokens)) if (inDark[n] !== tokens[n]) dark[n] = inDark[n];
  return { tokens, ...(Object.keys(dark).length ? { dark } : {}) };
}

const sameValue = (a, b) => a === b || (typeof a === 'string' && typeof b === 'string' && a.startsWith('#') && a.toLowerCase() === b.toLowerCase());

export function tokenChanges(had) {
  const reasons = [];
  const resolved = resolvedTokens();
  const tokens = getTokens().broken ? {} : had.tokens || {};
  for (const [name, was] of Object.entries(tokens)) {
    if (!(name in resolved)) reasons.push({ type: 'token', id: name, text: `Token --${name} was removed` });
    else if (!sameValue(resolved[name], was)) reasons.push({ type: 'token', id: name, text: `Token --${name} changed from ${was} to ${resolved[name]}`, was, now: resolved[name] });
  }
  const inDark = resolvedTokens('dark');
  for (const [name, light] of Object.entries(tokens)) {
    if (!(name in resolved)) continue;
    const own = Boolean(had.dark && name in had.dark);
    const was = own ? had.dark[name] : light;
    const now = inDark[name];
    if (sameValue(now, was) || (!own && now === resolved[name])) continue;
    reasons.push({ type: 'token', id: name, text: own ? `Token --${name} changed in dark from ${was} to ${now}` : `Token --${name} has a dark value now: ${now}`, dark: true, ...(own ? { was } : {}), now });
  }
  return reasons;
}

const knownChanges = new WeakMap();
function sharedTokenChanges(built) {
  if (!isObject(built)) return tokenChanges(built);
  const [light, dark] = [resolvedTokens(), resolvedTokens('dark')];
  const known = knownChanges.get(built);
  if (known?.light === light && known.dark === dark) return known.reasons;
  const reasons = tokenChanges(built);
  knownChanges.set(built, { light, dark, reasons });
  return reasons;
}

export function stampFor(kind, files, spec = {}, name = '') {
  const values = tokenValues(usedTokenNames(files));
  const standards = Object.fromEntries(standardsFor(kind, name).map((s) => [s.id, standardHash(s)]));
  const shell = shellStamp(kind, spec, shellIndex());
  const components = kind === 'page' ? partsOf(dependenciesOf(files)) : {};
  const standIns = repoRoot() ? standInsUsed(files, { app: repoRoot(), root: getRoot() }) : {};
  return { ...(Object.keys(standIns).length ? { standIns } : {}), ...values, standards, ...(shell ? { shell } : {}), ...(Object.keys(components).length ? { components } : {}), ...(spec.replaces && repoRoot() ? { app: appHash(repoRoot(), spec.replaces) } : {}), at: new Date().toISOString() };
}

function staleReasons(kind, name, spec, shells = null, changesOf = tokenChanges) {
  const built = spec.builtAgainst;
  if (!built || spec.builtInApp) return [];
  const reasons = [];
  if (built.app && spec.replaces && repoRoot()) {
    const now = appHash(repoRoot(), spec.replaces);
    if (now === null) reasons.push({ type: 'app', id: spec.replaces.file, text: `The app no longer has ${spec.replaces.file}, which this redesigns` });
    else if (now !== built.app) reasons.push({ type: 'app', id: spec.replaces.file, text: `The app's own ${spec.replaces.file} changed since this redesign was approved. If the redesign was built into the app, your agent can say so (flipbook_library, action "built"); otherwise it is based on older code` });
  }
  if (built.standIns && repoRoot()) {
    for (const [file, was] of Object.entries(built.standIns)) {
      const now = appHash(repoRoot(), { file });
      if (now !== was && !redesigns(getRoot()).byFile.has(file.toLowerCase())) reasons.push({ type: 'app', id: file, text: now === null ? `The app no longer has ${file}, which a stand-in here copies` : `The app's own ${file} changed, so the stand-in used here may look out of date` });
    }
  }
  reasons.push(...changesOf(built));
  if (kind === 'page') {
    const index = shells || shellIndex();
    const was = built.shell || null;
    const now = shellStamp(kind, spec, index);
    if (was && now && was.name === now.name && !index.isHashOf(now.name, was.hash)) reasons.push({ type: 'shell', id: now.name, text: `App shell ${now.name} changed` });
    else if (was && now && was.name !== now.name) reasons.push({ type: 'shell', id: now.name, text: `Now drawn in app shell ${now.name}, not ${was.name}` });
    else if (was && !now) reasons.push({ type: 'shell', id: was.name, text: `No longer drawn in app shell ${was.name}` });
    else if (!was && now) reasons.push({ type: 'shell', id: now.name, text: `Now drawn in app shell ${now.name}` });
    if (!spec.link) {
      const { names, sure } = partsChangedUnder(name, built, index.componentHash);
      const said = (part) => (!index.componentHash(part) ? 'is gone, and this scene uses it' : sure ? 'changed, and this scene uses it' : 'changed, and this scene may look different');
      reasons.unshift(...names.map((part) => ({ type: 'component', id: part, text: `Component ${part} ${said(part)}` })));
    }
  }
  return reasons;
}

export function getArtifact(kind, name, shells, { shared = false } = {}) {
  const dir = artifactDir(kind, name);
  const spec = (shared ? readJsonShared : readJson)(path.join(dir, 'spec.json'), null);
  if (!isObject(spec)) {
    refuseUnreadable(specRel(kind, name));
    throw new HttpError(404, `${name} not found.`);
  }
  const hasCode = Boolean(readText(path.join(dir, `${name}.tsx`)));
  return { kind, name, dir: `${KIND_DIR[kind]}/${name}`, spec, hasCode, imported: spec.imported || undefined, stale: hasCode ? staleReasons(kind, name, spec, shells, shared ? sharedTokenChanges : tokenChanges) : [] };
}

export function listArtifacts() {
  const out = [];
  for (const kind of Object.keys(KIND_DIR)) checkFoldersIn(path.join(getRoot(), KIND_DIR[kind]));
  const shells = shellIndex();
  for (const kind of Object.keys(KIND_DIR)) {
    const base = path.join(getRoot(), KIND_DIR[kind]);
    for (const name of listDir(base)) {
      const entry = NAME_RE.test(name) ? jsonEntry(path.join(base, name, 'spec.json')) : null;
      if (!entry?.ok || !isObject(entry.value)) continue;
      out.push(getArtifact(kind, name, shells, { shared: true }));
    }
  }
  return out;
}

export function itemHomes(name) {
  const want = String(name || '').toLowerCase();
  const out = [];
  for (const kind of Object.keys(KIND_DIR)) {
    for (const own of listDir(path.join(getRoot(), KIND_DIR[kind]))) {
      if (own.toLowerCase() === want && NAME_RE.test(own) && jsonEntry(path.join(getRoot(), KIND_DIR[kind], own, 'spec.json'))) out.push({ kind, name: own });
    }
  }
  return out;
}

export function saveSpec(kind, name, spec) {
  refuseUnreadable(specRel(kind, name));
  writeJson(path.join(artifactDir(kind, name), 'spec.json'), { ...spec, name, kind });
}

export function savePersonSpec(kind, name, change) {
  const next = personSpec(getArtifact(kind, name).spec, change || {});
  if (next.shell === null) delete next.shell;
  saveSpec(kind, name, next);
}

export function setGroup(kind, name, value) {
  const problem = groupProblem(value);
  if (problem) throw new HttpError(400, problem);
  const art = getArtifact(checkKind(kind), checkName(String(name || '')));
  const next = withGroup(art.spec, value);
  if ((art.spec.group || '') !== (next.group || '')) saveSpec(art.kind, art.name, next);
  return { ok: true, ...(next.group ? { group: next.group } : {}) };
}

export function createArtifact(kind, name, description) {
  checkNewName(name);
  const dir = artifactDir(kind, name);
  refuseOutside(dir);
  if (fs.existsSync(path.join(dir, 'spec.json'))) throw new HttpError(409, `${name} already exists.`);
  saveSpec(kind, name, {
    status: 'draft',
    description: description || '',
    props: [],
    states: [{ id: 'default', label: 'Default', via: {} }],
    transitions: [],
    uses: { components: [] },
    ...(kind === 'shell' ? { slots: [], default: !shellIndex().defaultName } : {}),
  });
  logDecision({ action: 'created', kind, name });
}

export const withoutBefore = (built) => (built && typeof built === 'object' ? Object.fromEntries(Object.entries(built).filter(([k]) => k !== 'before')) : built);

export function markReviewed(kind, name, { by } = {}) {
  assertTokensReadable();
  const art = getArtifact(kind, name);
  const stamp = stampFor(kind, readCode(artifactDir(kind, name)), art.spec, name);
  const was = art.spec.builtAgainst;
  const { base } = kind === 'page' && was ? approvedWith(was.components, drawnRecord(name)) : {};
  const before = was && art.stale.length ? { ...withoutBefore(was), ...(base ? { components: base } : {}) } : was?.before;
  saveSpec(kind, name, { ...art.spec, builtAgainst: { ...stamp, ...(before ? { before } : {}) } });
  logDecision({ action: 'reviewed', kind, name, cleared: art.stale.map((r) => r.text), ...(by ? { by } : {}) });
}

export function reopenReview(kind, name, { by, said } = {}) {
  assertTokensReadable();
  const art = getArtifact(kind, name);
  const before = art.spec.builtAgainst?.before;
  if (!before) throw new HttpError(409, `${name} has no mark to put back: it was not marked reviewed since it was last approved.`);
  const spec = { ...art.spec, builtAgainst: before };
  const reasons = staleReasons(kind, name, spec);
  if (!reasons.length) throw new HttpError(409, `${name} has nothing to review against the tokens, components and shell as they are now, so there is no mark to put back.`);
  saveSpec(kind, name, spec);
  logDecision({ action: 'review-reopened', kind, name, reasons: reasons.map((r) => r.text), ...(by ? { by } : {}), ...(said ? { said } : {}) });
  return reasons;
}
