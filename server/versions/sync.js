import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { ITEM_KINDS } from '../kinds.js';
import { damaged, DIRS, FOUNDATIONS, SINGLE_FILE, NAME_RE, recentDecisions, isItem, checkKind, base, kindDir, itemDir, indexFile, exists, current, bookkeeping, hashFiles, store, filesOf, wholeFilesOf, heldIn, refuseHeld, sweep, parse, readIndex, writeIndex, byId } from './files.js';
import { clip, changesBetween, tokensUnder, inWords, summarize } from './changes.js';
import { kebab } from '../text.js';
import { besideAppImports } from '../appImports.js';
import { removeInside } from '../paths.js';

const COALESCE_MS = 10 * 60 * 1000;

const nextNumber = (index) => Math.max(index.last || 0, index.versions.reduce((n, v) => Math.max(n, v.n), 0)) + 1;

export function add(kind, name, index, files, meta) {
  const n = nextNumber(index);
  const id = `v${n}`;
  const parent = meta.parent === undefined ? index.head || null : meta.parent;
  const parentFiles = parent && byId(index, parent) ? filesOf(byId(index, parent)) : null;
  const entry = {
    id,
    n,
    at: meta.at || new Date().toISOString(),
    hash: hashFiles(kind, files),
    label: meta.label,
    source: meta.source,
    parent,
    ...(meta.note ? { note: meta.note } : {}),
    ...(meta.request ? { request: meta.request } : {}),
    ...(isItem(kind) && tokensUnder(meta.at) ? { tokens: tokensUnder(meta.at) } : {}),
    changes: parentFiles ? changesBetween(kind, name, parentFiles, files).slice(0, 40) : [],
    ...(isItem(kind) ? { kept: meta.kept || bookkeeping(kind, name) } : {}),
    files: store(files),
  };
  index.versions.push(entry);
  index.last = n;
  if (!meta.keepHead) index.head = id;
  return entry;
}

export const runOf = (id) => {
  try {
    return S.getRun(id);
  } catch {
    return null;
  }
};

function noteOf(run, variant) {
  const notes = run?.variants?.find((v) => v.id === variant)?.notes || '';
  return clip(notes.split('\n')[0] || run?.brief || '', 160);
}

function titleOf(run, variant) {
  const first = (run?.variants?.find((v) => v.id === variant)?.notes || '').split('\n')[0];
  return /^([A-Z][^:.\n]{1,47}):\s+\S/.exec(first)?.[1] || '';
}

export function requestOf(run) {
  if (!run) return '';
  const notes = (run.picks || []).map((p) => p?.note || '').filter(Boolean);
  if (notes.length) return clip(notes.join(' '), 200);
  if (run.instruction) return clip(run.instruction, 200);
  const asked = run.parent ? runOf(run.parent)?.brief : '';
  return clip(asked || run.brief || '', 200);
}

export function approvedLabel(run, variant, tuned = []) {
  const letter = String(variant).toUpperCase();
  const title = titleOf(run, variant);
  const asked = requestOf(run);
  const name = title ? `${title} (variant ${letter})` : asked ? `Variant ${letter}: ${clip(asked, 48)}` : `Approved variant ${letter}`;
  return tuned.length ? `${name}, tuned ${tuned.join(', ')}` : name;
}

export function logMark() {
  let size = 0;
  try {
    size = fs.statSync(S.decisionsFile()).size;
  } catch {
  }
  return { size, at: new Date().toISOString() };
}

const parseLog = (text) => {
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      if (entry && typeof entry === 'object' && typeof entry.action === 'string' && typeof entry.at === 'string') out.push(entry);
    } catch {
    }
  }
  return out;
};

function decisionsAfter(mark, since) {
  if (!mark) return recentDecisions(200).filter((d) => !since || d.at > since).reverse();
  try {
    const size = fs.statSync(S.decisionsFile()).size;
    if (size < mark.size) return recentDecisions(200).filter((d) => d.at >= mark.at).reverse();
    if (size === mark.size) return [];
    const fd = fs.openSync(S.decisionsFile(), 'r');
    try {
      const buf = Buffer.alloc(size - mark.size);
      fs.readSync(fd, buf, 0, buf.length, mark.size);
      return parseLog(buf.toString('utf8'));
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return [];
  }
}

function namesItem(d, kind, name) {
  const listed = (d.touched || []).some((t) => t && t.kind === kind && (!isItem(kind) || t.name === name));
  switch (d.action) {
    case 'tokens-changed':
    case 'tokens-round-approved':
      return kind === 'tokens';
    case 'standards-changed':
      return kind === 'rules';
    case 'product-changed':
      return kind === 'product';
    case 'design-brief-changed':
      return kind === 'design-brief';
    case 'approved':
    case 'tuned':
    case 'built-in-app':
      return d.kind === kind && d.name === name;
    case 'undo':
    case 'redo':
      return listed;
    default:
      return false;
  }
}

let appRequests = 0;
export const appRequest = {
  begin: () => void (appRequests += 1),
  end: () => void (appRequests = Math.max(0, appRequests - 1)),
};

let byAgent = false;
const edit = () => ({ type: 'edit', ...(byAgent ? { by: 'agent' } : {}) });

function provenance(kind, name, changes, records) {
  const mine = records.filter((d) => namesItem(d, kind, name));
  const by = mine.at(-1);
  const what = summarize(changes);
  const described = changes.length > 0;
  const outside = {
    label: described && !changes.some((c) => c.startsWith('Styles changed') || c.startsWith('Structure')) ? what : 'Edited outside Flipbook',
    source: { type: 'external' },
    note: isItem(kind) ? 'The files changed on disk: an editor, an agent or git.' : 'The file changed on disk: an editor, an agent or git.',
  };
  if (by?.by === 'file' && !byAgent) return outside;
  switch (by?.action) {
    case 'approved': {
      const from = bookkeeping(kind, name).approvedFrom;
      if (!from || by.run !== from.run || by.variant !== from.variant) break;
      const run = runOf(from.run);
      return { label: approvedLabel(run, from.variant, by.tuned || []), source: { type: 'approved', run: from.run, variant: from.variant }, note: noteOf(run, from.variant), request: requestOf(run) };
    }
    case 'tokens-round-approved': {
      const run = runOf(by.run);
      return { label: by.label || what, source: { type: 'approved', run: by.run, variant: by.variant }, note: noteOf(run, by.variant), request: requestOf(run) };
    }
    case 'built-in-app':
      if (by.kept) break;
      return { label: 'Drawn from the app’s own code', source: { type: 'linked' }, note: 'The design was built into the app, so Flipbook shows the app’s file from here on.' };
    case 'tuned':
      return { label: `Tuned ${(by.tuned || []).join(', ')}`, source: edit() };
    case 'tokens-changed':
    case 'standards-changed':
    case 'product-changed':
    case 'design-brief-changed':
      return { label: what, source: edit() };
    case 'undo':
    case 'redo':
      return { label: `After ${by.action}: ${clip(by.what || 'a change', 60)}`, source: { type: 'undo' } };
    default:
  }
  if (byAgent || appRequests > 0) return { label: described ? what : byAgent ? 'Edited by your agent' : 'Edited in Flipbook', source: edit() };
  return outside;
}

function seed(kind, name, files) {
  const index = { names: isItem(kind) ? [name] : [], head: null, versions: [] };
  const from = isItem(kind) ? bookkeeping(kind, name).approvedFrom : null;
  const run = from ? runOf(from.run) : null;
  if (from && run) {
    const [approval] = S.findDecisions((d) => d.action === 'approved' && d.kind === kind && d.name === name && d.run === from.run && d.variant === from.variant, 1);
    add(kind, name, index, files, { at: approval?.at, label: approvedLabel(run, from.variant, (approval?.tuned || []).map((t) => inWords(t, parse(files['spec.json'], {}).knobs))), source: { type: 'approved', run: from.run, variant: from.variant }, note: noteOf(run, from.variant), request: requestOf(run) });
  } else add(kind, name, index, files, { label: 'When versions began', source: { type: 'seed' }, note: 'What was on disk when Flipbook started keeping versions.' });
  return index;
}

const renameInCode = (text, from, to) => besideAppImports(text, from, to, (code, theirs) => renamed(code, from, to, theirs));
const renamed = (text, from, to, theirs) => text.replace(new RegExp(`\\b${from}(?=[A-Z0-9_]|\\b)`, 'g'), (match, at) => (theirs.some((n) => n.startsWith(from) && text.startsWith(n, at)) ? match : to)).replace(new RegExp(`ds-${kebab(from)}(?![a-z0-9])`, 'g'), `ds-${kebab(to)}`);

function moveVersions(kind, from, to, rewrite) {
  const src = itemDir(kind, from);
  const dest = itemDir(kind, to);
  if (!exists(src) || exists(dest)) return false;
  refuseHeld(kind, from);
  const index = readIndex(kind, from);
  const called = (f) => (f.startsWith(`${from}.`) ? `${to}${f.slice(from.length)}` : f);
  for (const v of index?.versions ?? []) {
    const { files, lost } = wholeFilesOf(v);
    const next = {};
    for (const [f, text] of Object.entries(files)) {
      if (f === 'spec.json') next[f] = JSON.stringify({ ...parse(text, {}), name: to }, null, 2) + '\n';
      else next[called(f)] = /\.(tsx?|jsx?|css)$/.test(f) ? rewrite(text, from, to) : text;
    }
    v.files = { ...store(next), ...Object.fromEntries(Object.entries(lost).map(([f, hash]) => [called(f), hash])) };
    v.hash = hashFiles(kind, next);
    v.changes = (v.changes || []).map((c) => c.replace(new RegExp(` (to|in|from) ${from}$`), ` $1 ${to}`));
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(src, dest);
  for (const dir of [src, dest]) S.forgetTree(dir);
  if (!index) return true;
  index.names = [...new Set([...(index.names || [from]), from, to])];
  try {
    writeIndex(kind, to, index);
  } catch (e) {
    fs.renameSync(dest, src);
    for (const dir of [src, dest]) S.forgetTree(dir);
    throw e;
  }
  const shown = path.join(base(), '.view', DIRS[kind], from);
  removeInside(S.getRoot(), shown);
  S.forgetTree(shown);
  sweep();
  return true;
}

export function renameItem(kind, from, to, rewrite = renameInCode) {
  if (!isItem(checkKind(kind))) return false;
  S.checkName(from);
  S.checkName(to);
  return moveVersions(kind, from, to, rewrite);
}

const trashDir = (kind, name) => path.join(base(), '.trash', DIRS[kind], S.checkName(name));

export function removeItem(kind, name, { forever = false } = {}) {
  if (!isItem(checkKind(kind))) return false;
  const src = itemDir(kind, name);
  if (!exists(src)) return false;
  const dest = trashDir(kind, name);
  removeInside(S.getRoot(), dest);
  const shown = path.join(base(), '.view', DIRS[kind], name);
  removeInside(S.getRoot(), shown);
  if (forever) removeInside(S.getRoot(), src);
  else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.renameSync(src, dest);
  }
  for (const dir of [src, dest, shown]) S.forgetTree(dir);
  sweep();
  return true;
}

const NAMES = /"names"\s*:\s*\[[^\]]*\]/;
export function maybeKept(kind, name) {
  if (!isItem(kind) || exists(indexFile(kind, name))) return null;
  const mayName = (rel) => {
    if (!S.problemIn(rel, S.isVersions)) return false;
    const text = S.readText(path.join(S.getRoot(), rel));
    return !text || !NAMES.test(text) || text.includes(JSON.stringify(name));
  };
  const trashed = S.trashedRel(kind, name);
  if (S.problemIn(trashed, S.isVersions)) return trashed;
  const other = S.listDir(kindDir(kind)).find((n) => n !== name && NAME_RE.test(n) && !exists(path.join(S.artifactDir(kind, n), 'spec.json')) && mayName(S.versionsRel(kind, n)));
  return other ? S.versionsRel(kind, other) : null;
}

function adopt(kind, name, files) {
  if (!isItem(kind) || exists(itemDir(kind, name))) return true;
  let siblings = [];
  try {
    siblings = fs.readdirSync(kindDir(kind));
  } catch {
  }
  for (const other of siblings) {
    if (other === name || !NAME_RE.test(other)) continue;
    const index = readIndex(kind, other);
    if (!index || !(index.names || []).includes(name)) continue;
    if (exists(path.join(S.artifactDir(kind, other), 'spec.json'))) continue;
    if (heldIn(index)) return false;
    if (moveVersions(kind, other, name, renameInCode)) return true;
  }
  const trashed = trashDir(kind, name);
  const index = S.readJson(path.join(trashed, 'index.json'), null);
  if (index?.versions?.some((v) => isVersionOf(kind, v, hashFiles(kind, files)))) {
    fs.mkdirSync(kindDir(kind), { recursive: true });
    fs.renameSync(trashed, itemDir(kind, name));
    for (const dir of [trashed, itemDir(kind, name)]) S.forgetTree(dir);
  }
  return true;
}

const isVersionOf = (kind, version, hash) => version.hash === hash || hashFiles(kind, filesOf(version)) === hash;

const synced = new Map();
const settled = new Map();
const syncKey = (kind, name) => `${S.getRoot()}\n${kind}\n${name}`;
function inputsOf(kind, name) {
  if (!isItem(kind)) return [S.readText(path.join(S.getRoot(), SINGLE_FILE[kind]))];
  const dir = S.artifactDir(kind, name);
  return [S.readText(path.join(dir, 'spec.json')), ...Object.entries(S.readCode(dir)).flat()];
}
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const unchangedSince = (kind, name, inputs) => {
  const seen = synced.get(syncKey(kind, name));
  return Boolean(seen) && sameList(seen.inputs, inputs) && seen.index === S.readText(indexFile(kind, name));
};

function syncOne(kind, name, mark, wanted = true) {
  const key = syncKey(kind, name);
  const inputs = inputsOf(kind, name);
  let index;
  if (unchangedSince(kind, name, inputs)) index = wanted ? readIndex(kind, name) : null;
  else {
    index = syncNow(kind, name);
    if (!index) {
      synced.delete(key);
      return null;
    }
    synced.set(key, { inputs, index: S.readText(indexFile(kind, name)) });
  }
  settled.set(key, mark);
  return index;
}

export function sync(kind, name, mark = logMark()) {
  checkKind(kind);
  return syncOne(kind, name, mark);
}

export function keepBooks(kind, name) {
  const index = sync(kind, name);
  const head = index && byId(index, index.head);
  if (!head) return;
  head.kept = bookkeeping(kind, name);
  writeIndex(kind, name, index);
}

export function headOf(kind, name, mark = logMark()) {
  checkKind(kind);
  syncOne(kind, name, mark, false);
  const index = S.readJsonShared(indexFile(kind, name), null);
  return Array.isArray(index?.versions) ? index.versions.find((v) => v.id === index.head) || null : null;
}

export function forgetSyncs() {
  synced.clear();
  settled.clear();
}

function syncNow(kind, name) {
  if (damaged(kind, name)) return null;
  const files = current(kind, name);
  if (!files) return readIndex(kind, name);
  if (maybeKept(kind, name)) return null;
  if (!adopt(kind, name, files)) return null;
  let index = readIndex(kind, name);
  if (!index && exists(indexFile(kind, name))) return null;
  if (!index) {
    index = seed(kind, name, files);
    index.seen = new Date().toISOString();
    writeIndex(kind, name, index);
    return index;
  }
  const hash = hashFiles(kind, files);
  const head = byId(index, index.head);
  if (head && isVersionOf(kind, head, hash)) return index;
  const since = index.seen || head?.at || '';
  index.seen = new Date().toISOString();
  const same = index.versions.findLast((v) => isVersionOf(kind, v, hash));
  if (same) {
    if (head && head.source?.type === 'restore' && head.parent === same.id && !head.title && !head.star && !index.versions.some((v) => v.parent === head.id)) {
      index.versions = index.versions.filter((v) => v.id !== head.id);
    }
    index.head = same.id;
    writeIndex(kind, name, index);
    return index;
  }
  const headFiles = head ? filesOf(head) : null;
  const changes = headFiles ? changesBetween(kind, name, headFiles, files) : [];
  const meta = provenance(kind, name, changes, decisionsAfter(settled.get(syncKey(kind, name)), since));
  const newest = head && head.n === nextNumber(index) - 1;
  if (head && newest && head.source?.type === 'edit' && meta.source.type === 'edit' && !head.source.by && !meta.source.by && !head.title && !head.star && Date.now() - Date.parse(head.at) < COALESCE_MS) {
    const parentFiles = head.parent && byId(index, head.parent) ? filesOf(byId(index, head.parent)) : null;
    head.files = store(files);
    head.kept = bookkeeping(kind, name);
    head.hash = hash;
    head.at = new Date().toISOString();
    head.changes = parentFiles ? changesBetween(kind, name, parentFiles, files).slice(0, 40) : [];
    head.label = head.changes.some((c) => c.startsWith('Tuned ')) ? head.changes.find((c) => c.startsWith('Tuned ')) : summarize(head.changes);
    writeIndex(kind, name, index);
    sweep();
    return index;
  }
  add(kind, name, index, files, meta);
  writeIndex(kind, name, index);
  return index;
}

export function syncAll() {
  const mark = logMark();
  const quick = (kind, name) => syncOne(kind, name, mark, false);
  for (const kind of FOUNDATIONS) {
    try {
      quick(kind, kind);
    } catch {
    }
  }
  for (const kind of ITEM_KINDS) {
    for (const name of S.listDir(path.join(S.getRoot(), S.KIND_DIR[kind]))) {
      if (!NAME_RE.test(name)) continue;
      try {
        quick(kind, name);
      } catch {
      }
    }
  }
}

export function syncAgent() {
  byAgent = true;
  try {
    syncAll();
  } finally {
    byAgent = false;
  }
}
