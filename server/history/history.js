import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { blobDir, putText, getText } from './blobs.js';
import { ITEM_KINDS, dirOf, kindOfDir } from '../kinds.js';
import { refusePicked } from '../rounds/dropped.js';
import { isPlainName, staysIn } from '../paths.js';

const MAX = 40;
const TRACKED_DIRS = [...ITEM_KINDS.map(dirOf), S.FLOW_DIR];
const TRACKED_FILES = ['tokens.json', 'standards.json', 'product.md', 'design-brief.md', 'design-guide.md', 'flavors.json', 'libraries.json', 'references.json', 'patterns.json', 'board.json', 'library.json', 'systems.json'];
export const TEXT = /\.(tsx?|jsx?|css|json|md)$/;

const dir = () => path.join(S.getRoot(), 'runs', '.history');
const indexFile = () => path.join(dir(), 'index.json');
const isHeld = (entry) => Boolean(entry) && !entry.ok && entry.load === undefined;
function readIndex(onHeld = () => {}) {
  let entry = S.jsonEntry(indexFile());
  if (isHeld(entry) && !S.heldShut(indexFile())) entry = S.jsonEntry(indexFile());
  if (isHeld(entry)) onHeld('the Undo history');
  if (entry?.ok && S.isUndo(entry.value)) return structuredClone(entry.value);
  return { entries: [], at: -1, ...(entry ? { broken: true } : {}) };
}
function tidy(file) {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    return;
  }
}

function writeIndex({ broken, ...index }) {
  const next = path.join(dir(), 'index.tmp');
  try {
    if (broken) fs.copyFileSync(indexFile(), `${indexFile()}.broken`);
    S.writeJson(next, index, { compact: true });
    try {
      fs.renameSync(next, indexFile());
    } catch {
      S.writeJson(indexFile(), index, { compact: true });
    }
  } catch (e) {
    if (e?.path) e.path = 'the Undo history';
    throw e;
  } finally {
    S.forget(indexFile());
    tidy(next);
  }
}
const snapFile = (id) => path.join(dir(), `${id}.json`);

function packChanges(changes) {
  const refs = {};
  for (const [rel, change] of Object.entries(changes)) {
    refs[rel] = { before: change.before === null ? null : putText(change.before), after: change.after === null ? null : putText(change.after) };
  }
  return refs;
}

function isTracked(rel) {
  const parts = rel.split('/');
  if (!parts.every(isPlainName)) return false;
  if (parts.length === 1) return TRACKED_FILES.includes(rel);
  if (parts[0] === S.FLOW_DIR) return parts.length === 2 && parts[1].endsWith('.json');
  return (TRACKED_DIRS.includes(parts[0]) || (parts[0] === 'runs' && S.RUN_RE.test(parts[1]))) && parts.length > 2;
}

function readStep(id) {
  const snap = S.readJson(snapFile(id), null);
  if (!snap?.refs || !Object.keys(snap.refs).every((rel) => isTracked(rel) && staysIn(S.getRoot(), path.join(S.getRoot(), rel)))) return null;
  const changes = {};
  for (const [rel, ref] of Object.entries(snap.refs)) {
    const before = ref.before === null ? null : getText(ref.before);
    const after = ref.after === null ? null : getText(ref.after);
    if ((ref.before !== null && before === null) || (ref.after !== null && after === null)) return null;
    changes[rel] = { before, after };
  }
  return { changes, runs: snap.runs, homes: snap.homes };
}

export function historyRefs() {
  const out = new Set();
  let names = [];
  try {
    names = fs.readdirSync(dir());
  } catch {
    return out;
  }
  for (const f of names) {
    if (!f.endsWith('.json') || f === 'index.json') continue;
    const snap = S.readJsonShared(path.join(dir(), f), null);
    for (const ref of Object.values(snap?.refs || {})) for (const h of [ref.before, ref.after]) if (typeof h === 'string') out.add(h);
  }
  return out;
}

export function refuseHeldHistory() {
  S.refuseUnreadable(S.UNDO_REL, S.isUndo);
  for (const { id } of readIndex(notMoved).entries) if (S.heldShut(snapFile(id))) notMoved();
}

export function recordedTexts(rel) {
  const out = [];
  for (const e of readIndex().entries) {
    const ref = S.readJsonShared(snapFile(e.id), null)?.refs?.[rel];
    for (const h of [ref?.before, ref?.after]) {
      const text = typeof h === 'string' ? getText(h) : null;
      if (text !== null) out.push(text);
    }
  }
  return out;
}

export function strayHistoryFiles() {
  if (S.linkOutside(dir())) return [];
  const listed = new Set(readIndex().entries.map((e) => `${e.id}.json`));
  try {
    return fs.readdirSync(dir()).filter((f) => f.endsWith('.json') && f !== 'index.json' && !listed.has(f)).map((f) => path.join(dir(), f));
  } catch {
    return [];
  }
}

const BINARY = '\u0000base64:';

function readAny(file) {
  let data;
  try {
    data = fs.readFileSync(file);
  } catch {
    return null;
  }
  const text = data.toString('utf8');
  return Buffer.from(text, 'utf8').equals(data) ? text : `${BINARY}${data.toString('base64')}`;
}

const inRound = (rel) => rel.startsWith('runs/');
const readTracked = (root, rel) => (inRound(rel) && !TEXT.test(rel) ? readAny(path.join(root, rel)) : S.readExact(path.join(root, rel)));

const notRead = (file) => {
  throw new S.HttpError(409, `Flipbook could not open ${path.basename(file)}, so nothing was changed. Another program may hold it. Try again in a moment.`);
};

const notKept = (file) => {
  throw new S.HttpError(409, `Flipbook could not open ${path.basename(file)} to keep an Undo step, so it took the change back. Another program may hold it. Try again in a moment.`);
};

function textOf(root, rel, onHeld) {
  const text = readTracked(root, rel);
  if (text !== null || !S.heldShut(path.join(root, rel))) return text ?? readTracked(root, rel);
  onHeld(rel);
  return null;
}

function walk(base, rel, out, onHeld) {
  for (const e of fs.readdirSync(path.join(base, rel), { withFileTypes: true })) {
    const next = `${rel}/${e.name}`;
    if (e.isDirectory()) walk(base, next, out, onHeld);
    else if (e.isFile() && (inRound(next) || TEXT.test(e.name))) {
      const text = textOf(base, next, onHeld);
      if (text !== null) out[next] = text;
    }
  }
}

function capture(dirs = [], onHeld = notRead) {
  const root = S.getRoot();
  const files = {};
  for (const f of TRACKED_FILES) {
    const text = textOf(root, f, onHeld);
    if (text !== null) files[f] = text;
  }
  for (const d of [...TRACKED_DIRS, ...dirs]) if (fs.existsSync(path.join(root, d))) walk(root, d, files, onHeld);
  return files;
}

const RUN_FIELDS = ['approvedAt', 'dismissed', 'draft', 'chosen', 'recommend', 'recommends', 'plan', 'planned'];
const VARIANT_FIELDS = ['finishedAt', 'dropped', 'dismissed', 'alike'];
const pickFields = (from, keys) => Object.fromEntries(keys.map((k) => [k, from[k] ?? null]));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function marksOf(runId) {
  let run;
  try {
    run = S.getStoredRun(runId);
  } catch {
    return null;
  }
  return {
    name: run.name,
    approved: run.approved ?? null,
    fields: pickFields(run, RUN_FIELDS),
    variants: Object.fromEntries(run.variants.map((v) => [v.id, { status: v.status, ...pickFields(v, VARIANT_FIELDS) }])),
    entries: run.variants,
  };
}

function changed(before, after, keys) {
  const out = { before: {}, after: {} };
  for (const key of keys) {
    if (same(before[key], after[key])) continue;
    out.before[key] = before[key];
    out.after[key] = after[key];
  }
  return Object.keys(out.before).length ? out : null;
}

function runChange(before, after) {
  if (!before || !after) return null;
  const fields = changed(before.fields, after.fields, RUN_FIELDS);
  const variants = changed(before.variants, after.variants, Object.keys(before.variants).filter((id) => after.variants[id]));
  const removed = before.entries.map((entry, at) => ({ at, entry })).filter(({ entry }) => !after.variants[entry.id]);
  if (before.approved === after.approved && !fields && !variants && !removed.length) return null;
  return { before: before.approved, after: after.approved, ...(fields ? { fields } : {}), ...(variants ? { variants } : {}), ...(removed.length ? { removed, name: after.name } : {}) };
}

function homeOf(id) {
  try {
    const { kind, name } = S.getStoredRun(id);
    return S.itemHomes(name).some((h) => h.kind === kind && h.name === name) ? { kind, name } : null;
  } catch {
    return null;
  }
}

const runFile = (id) => `runs/${id}/run.json`;
const besides = (id) => [runFile(id), `runs/.comments/${id}.json`];
const runTexts = (ids, onHeld = notRead) => Object.fromEntries(ids.flatMap(besides).map((rel) => [rel, textOf(S.getRoot(), rel, onHeld)]));
const stampIn = (rel) => {
  try {
    const { size, mtimeMs, ctimeMs } = fs.statSync(path.join(S.getRoot(), rel));
    return `${size}:${mtimeMs}:${ctimeMs}`;
  } catch {
    return '';
  }
};

const safeIds = (ids) => ids.filter((id) => typeof id === 'string' && /^[a-z0-9-]+$/.test(id));

function rollBack({ dirs, ids, before, texts, stamps, writes }) {
  const left = [];
  let unknown = false;
  try {
    const onHeld = (rel) => left.push(rel);
    const now = { ...capture(dirs, onHeld), ...runTexts(ids, onHeld) };
    const was = { ...before, ...texts };
    const undo = {};
    for (const rel of new Set([...Object.keys(was), ...Object.keys(now)])) {
      if (!left.includes(rel) && (was[rel] ?? null) !== (now[rel] ?? null)) undo[rel] = { before: was[rel] ?? null, after: now[rel] ?? null };
    }
    for (const side of [(c) => c.before === null, (c) => c.before !== null]) {
      for (const [rel, change] of Object.entries(undo).filter(([, c]) => side(c))) {
        try {
          write({ [rel]: change }, 'before', { stop: false });
        } catch {
          left.push(rel);
        }
      }
    }
  } catch {
    unknown = true;
  }
  const missed = left.filter((rel) => {
    const was = before[rel] ?? texts[rel] ?? null;
    if (was === null) return fs.existsSync(path.join(S.getRoot(), rel));
    return readTracked(S.getRoot(), rel) !== was && (!stamps[rel] || stampIn(rel) !== stamps[rel] || S.wroteSince(path.join(S.getRoot(), rel), writes));
  });
  if (unknown) missed.push('the files of the change');
  try {
    S.compileTokens();
  } catch {
    missed.push('tokens.css');
  }
  return missed;
}

function failed(e, left) {
  if (left.length && e && typeof e === 'object') e.notPutBack = left;
  return e;
}

function start(runIds, runDirs) {
  const ids = safeIds(runIds);
  const dirs = safeIds(runDirs).map((id) => `runs/${id}`);
  const writes = S.writesNow();
  const before = capture(dirs);
  const texts = runTexts(ids);
  return { writes, ids, dirs, before, texts, stamps: Object.fromEntries(Object.keys({ ...before, ...texts }).map((rel) => [rel, stampIn(rel)])) };
}

async function whole(was, action) {
  const logged = [];
  try {
    return await S.collectingDecisions(logged, action);
  } catch (e) {
    const left = rollBack(was);
    S.takeBackDecisions(logged);
    throw failed(e, left);
  }
}

export const atomically = async (action, { runDirs = [], runIds = [] } = {}) => whole(start(runIds, runDirs), action);

export async function track(label, action, runIds = [], { runDirs = [], onStep = () => {} } = {}) {
  S.refuseOutside(dir());
  readIndex(notRead);
  const was = start(runIds, runDirs);
  const marksBefore = Object.fromEntries(was.ids.map((id) => [id, marksOf(id)]));
  const homesBefore = Object.fromEntries(safeIds(runDirs).map((id) => [id, homeOf(id)]));
  let step;
  const out = await whole(was, async () => {
    const done = await action();
    step = keepStep(label, { ...was, marksBefore, homesBefore });
    return done;
  });
  if (step) onStep(step);
  return out;
}

function keepStep(label, { ids, dirs, before, marksBefore, homesBefore }) {
  const after = capture(dirs, notKept);
  runTexts(ids, notKept);
  const changes = {};
  for (const rel of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[rel] !== after[rel] && plain(before[rel] ?? null) !== plain(after[rel] ?? null)) changes[rel] = { before: before[rel] ?? null, after: after[rel] ?? null };
  }
  const runs = {};
  for (const id of ids) {
    const marksAfter = marksOf(id);
    if (marksBefore[id] && marksAfter) delete changes[runFile(id)];
    const change = runChange(marksBefore[id], marksAfter);
    if (change) runs[id] = change;
  }
  if (!Object.keys(changes).length && !Object.keys(runs).length) return null;
  const homes = Object.fromEntries(Object.entries(homesBefore).filter(([id, home]) => home && changes[runFile(id)]?.after === null));
  const index = readIndex(notKept);
  const old = index.entries.splice(index.at + 1).map((e) => e.id);
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  index.entries.push({ id, label, at: new Date().toISOString() });
  while (index.entries.length > MAX) old.push(index.entries.shift().id);
  index.at = index.entries.length - 1;
  try {
    S.writeJson(snapFile(id), { v: 2, refs: packChanges(changes), ...(Object.keys(runs).length ? { runs } : {}), ...(Object.keys(homes).length ? { homes } : {}) }, { compact: true });
    writeIndex(index);
  } catch (e) {
    tidy(snapFile(id));
    throw e;
  }
  for (const gone of old) tidy(snapFile(gone));
  return id;
}

function recordedFiles(id) {
  const snap = S.readJsonShared(snapFile(id), null);
  const files = snap?.refs || snap?.changes;
  return files ? [...Object.keys(files), ...Object.keys(snap.runs || {}).map(runFile)] : null;
}

const stepRuns = (id) => S.readJsonShared(snapFile(id), null)?.runs || {};

function stepFiles(id) {
  const snap = S.readJsonShared(snapFile(id), null);
  return Object.keys(snap?.refs || snap?.changes || {}).map((rel) => /^runs\/([a-z0-9-]+)\/([^/]+)/.exec(rel)).filter(Boolean).map(([, run, part]) => ({ run, part }));
}

export function recordedVariants(entries = readIndex().entries) {
  const out = new Set();
  for (const e of entries) {
    for (const [runId, change] of Object.entries(stepRuns(e.id))) {
      for (const side of ['before', 'after']) for (const variant of Object.keys(change.variants?.[side] || {})) out.add(`${runId}/${variant}`);
    }
    for (const { run, part } of stepFiles(e.id)) out.add(`${run}/${part}`);
  }
  return out;
}

export function recordedItems(entries = readIndex().entries) {
  const out = new Set();
  for (const e of entries) {
    for (const rel of recordedFiles(e.id) ?? []) {
      const [folder, name, ...rest] = rel.split('/');
      if (rest.length && TRACKED_DIRS.includes(folder)) out.add(`${folder}/${name}`);
    }
  }
  return out;
}

export const recordedRuns = (entries = readIndex().entries) => new Set(entries.flatMap((e) => [...Object.keys(stepRuns(e.id)), ...stepFiles(e.id).map((f) => f.run)]));

function stillAt(v, recorded) {
  if (!recorded) return false;
  const status = v.status === recorded.status || (recorded.status === 'generating' && v.status === 'stopped');
  return status && ['dropped', 'dismissed'].every((key) => !(key in recorded) || same(v[key], recorded[key]));
}

function setField(target, key, value) {
  if (value === null) delete target[key];
  else target[key] = value;
}

function writeRuns(runs = {}, side) {
  for (const [id, change] of Object.entries(runs)) {
    let run;
    try {
      run = S.getStoredRun(id);
    } catch {
      continue;
    }
    const other = side === 'after' ? 'before' : 'after';
    if (change.before !== change.after) setField(run, 'approved', change[side]);
    for (const [key, value] of Object.entries(change.fields?.[side] || {})) if (same(run[key], change.fields[other][key])) setField(run, key, value);
    for (const { at, entry } of change.removed || []) {
      const had = run.variants.some((v) => v.id === entry.id);
      if (side === 'before' && !had) run.variants.splice(at, 0, structuredClone(entry));
      if (side === 'after' && had) run.variants = run.variants.filter((v) => v.id !== entry.id);
    }
    for (const [variantId, state] of Object.entries(change.variants?.[side] || {})) {
      const v = run.variants.find((x) => x.id === variantId);
      if (!v || !stillAt(v, change.variants?.[other]?.[variantId])) continue;
      const next = state.status === 'generating' ? { ...state, status: 'stopped', finishedAt: Date.now() } : state;
      v.status = next.status;
      for (const key of VARIANT_FIELDS) if (key in next) setField(v, key, next[key]);
    }
    S.saveStoredRun(run);
  }
}

const runOfFile = (rel) => /^runs\/([a-z0-9-]+)\/run\.json$/.exec(rel)?.[1];

function finishRound(root, id, text, stop) {
  const dir = path.join(root, 'runs', id);
  if (text === null) fs.rmSync(dir, { recursive: true, force: true });
  else {
    const run = JSON.parse(text);
    const variants = (run.variants || []).filter((v) => S.VARIANT_ID_RE.test(v?.id));
    for (const v of variants) fs.mkdirSync(path.join(dir, v.id), { recursive: true });
    const writing = variants.filter((v) => stop && v.status === 'generating');
    for (const v of writing) Object.assign(v, { status: 'stopped', finishedAt: Date.now() });
    if (writing.length) S.saveStoredRun(run);
  }
  S.forgetTree(dir);
}

const AN_ITEM = /[\\/](?:components|pages|shells)[\\/][^\\/]+$/;
function dropChecksLeftIn(folder) {
  if (!AN_ITEM.test(folder) || !fs.existsSync(folder)) return;
  const left = fs.readdirSync(folder);
  if (left.length === 1 && left[0] === 'checks.json') fs.rmSync(path.join(folder, 'checks.json'), { force: true });
}

function write(changes, side, { stop = true } = {}) {
  const root = S.getRoot();
  for (const [rel, change] of Object.entries(changes)) {
    const file = path.join(root, rel);
    S.forget(file);
    const text = runOfFile(rel) && change[side] !== null ? withChosenNow(file, change[side]) : change[side];
    if (text === null) {
      fs.rmSync(file, { force: true });
      const folder = path.dirname(file);
      dropChecksLeftIn(folder);
      if (folder !== root && fs.existsSync(folder) && !fs.readdirSync(folder).length) fs.rmdirSync(folder);
    } else {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      S.writeText(file, text.startsWith(BINARY) ? Buffer.from(text.slice(BINARY.length), 'base64') : text);
    }
    if (rel === 'product.md' || rel === 'design-brief.md' || rel === 'design-guide.md') S.noteMarkdown(file);
  }
  for (const [rel, change] of Object.entries(changes)) if (runOfFile(rel)) finishRound(root, runOfFile(rel), change[side], stop);
  S.compileTokens();
}

const plain = (text) => (text === null ? null : text.replace(/^﻿/, '').replace(/\r+\n/g, '\n'));

const inOrder = (value) => (Array.isArray(value) ? value.map(inOrder) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, inOrder(value[k])])) : value);

const CHECK_FIELDS = ['checked', 'checkedTokens', 'shape', 'contentWidths', 'alike'];

function withoutChecks(v) {
  const kept = Object.fromEntries(Object.entries(v || {}).filter(([key]) => !CHECK_FIELDS.includes(key)));
  return { ...kept, warnings: (Array.isArray(v?.warnings) ? v.warnings : []).filter((w) => w?.file !== S.RENDERED) };
}

function withChosenNow(file, text) {
  const now = S.readJson(file, null);
  if (!now) return text;
  const { chosen, yourNotes, combine, ...run } = JSON.parse(text);
  if (same(chosen, now.chosen) && same(yourNotes, now.yourNotes) && same(combine, now.combine)) return text;
  return JSON.stringify({ ...run, ...(now.chosen ? { chosen: now.chosen } : {}), ...(now.yourNotes ? { yourNotes: now.yourNotes } : {}), ...(now.combine ? { combine: now.combine } : {}) }, null, 2) + '\n';
}

function roundPrint(text) {
  try {
    const { chosen, yourNotes, combine, ...rest } = JSON.parse(text);
    const run = combine?.state === 'working' ? { ...rest, combine } : rest;
    const variants = (run.variants || []).map(withoutChecks).map((v) => (['generating', 'stopped'].includes(v?.status) ? { ...v, status: 'stopped', finishedAt: 0 } : v));
    return JSON.stringify(inOrder({ ...run, variants }));
  } catch {
    return null;
  }
}

function sameDesign(rel, now, expected) {
  if (plain(now) === plain(expected) || path.basename(rel) === 'checks.json') return true;
  if (runOfFile(rel) && now !== null && expected !== null) return roundPrint(now) !== null && roundPrint(now) === roundPrint(expected);
  if (path.basename(rel) !== 'spec.json' || now === null || expected === null) return false;
  const design = (text) => {
    try {
      const spec = JSON.parse(text);
      return JSON.stringify([S.designOf(spec), spec?.group ?? null]);
    } catch {
      return null;
    }
  };
  const mine = design(now);
  return mine !== null && mine === design(expected);
}

const FROM_APPROVAL = ['approvedFrom', 'builtAgainst', 'status', 'specDirty', 'builtInApp'];

function withLaterApproval(rel, change, side) {
  if (path.basename(rel) !== 'spec.json' || change.before === null || change.after === null) return change[side];
  try {
    const [before, after, now] = [change.before, change.after, readTracked(S.getRoot(), rel)].map((text) => JSON.parse(plain(text)));
    const from = (spec) => JSON.stringify(spec.approvedFrom ?? null);
    if (from(before) !== from(after) || from(now) === from(after)) return change[side];
    const target = side === 'before' ? before : after;
    const next = Object.fromEntries(Object.entries(target).filter(([k]) => !FROM_APPROVAL.includes(k)));
    for (const k of FROM_APPROVAL) if (now[k] !== undefined) next[k] = now[k];
    return `${JSON.stringify(next, null, 2)}\n`;
  } catch {
    return change[side];
  }
}

const keepingLater = (changes, side) => Object.fromEntries(Object.entries(changes).map(([rel, change]) => [rel, { ...change, [side]: withLaterApproval(rel, change, side) }]));

function changedSince(changes, side, needs) {
  const root = S.getRoot();
  const target = side === 'after' ? 'before' : 'after';
  return Object.entries(changes)
    .filter(([rel, change]) => {
      const file = path.join(root, rel);
      S.forget(file);
      const now = readTracked(root, rel);
      return !sameDesign(rel, now, change[side]) && (needs(rel) || !sameDesign(rel, now, change[target]));
    })
    .map(([rel]) => rel);
}

function fileWords(rel) {
  if (runOfFile(rel)) return 'The round';
  const [folder, name] = rel.split('/').slice(-2);
  return name === 'spec.json' ? `${folder}/${name}` : (name ?? rel);
}

function refuseOverwrite(which, label, moved) {
  const [first, ...others] = [...new Set(moved.map(fileWords))];
  const shown = `${first}${others.length ? ` and ${others.length} more` : ''}`;
  const versioned = moved.some((rel) => !/^(?:(?:flavors|libraries|references|patterns|board)\.json$|runs\/|flows\/)/.test(rel));
  return new S.HttpError(409, `Can't ${which} "${label}". ${shown} ${others.length ? 'were' : 'was'} changed ${which === 'undo' ? 'after it' : 'since'}, so nothing was changed.${versioned ? ' Earlier versions are under Versions.' : ''}`);
}

function filesIn(root, rel) {
  try {
    return fs.readdirSync(path.join(root, rel), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
  } catch {
    return [];
  }
}

function leftBy(run, change, side) {
  if ((run.approved ?? null) !== (change[side] ?? null)) return false;
  if (!Object.entries(change.fields?.[side] || {}).every(([key, value]) => same(run[key], value))) return false;
  if ((change.removed || []).some(({ entry }) => run.variants.some((v) => v.id === entry.id) !== (side === 'before'))) return false;
  return Object.entries(change.variants?.[side] || {}).every(([id, recorded]) => stillAt(run.variants.find((v) => v.id === id) || {}, recorded));
}

function roundsChanged(snap, target, since, needs) {
  const root = S.getRoot();
  const moved = [];
  const unknownIn = (rel) => filesIn(root, rel).filter((file) => !(file in snap.changes));
  for (const [id, home] of Object.entries(snap.homes || {})) {
    const here = S.itemHomes(home.name).some((h) => h.kind === home.kind && h.name === home.name);
    if (target === 'before' && !here && !snap.changes[`${dirOf(home.kind)}/${home.name}/spec.json`]?.before) moved.push(runFile(id));
  }
  for (const [rel, change] of Object.entries(snap.changes)) {
    const id = runOfFile(rel);
    if (!id || change[target] !== null || !fs.existsSync(path.join(root, rel))) continue;
    moved.push(...unknownIn(`runs/${id}`));
    refusePicked(id, S.getStoredRun(id).variants.map((v) => v.id), { forGood: true });
  }
  for (const [rel, change] of Object.entries(snap.changes)) {
    const [, folder, name] = /^(\w+)\/([A-Z][A-Za-z0-9]*)\/spec\.json$/.exec(rel) || [];
    if (!name || change[target] !== null || !fs.existsSync(path.join(root, rel))) continue;
    const open = S.listRuns(kindOfDir(folder), name).filter((r) => !r.approved && r.createdAt > since);
    moved.push(...open.map((r) => runFile(r.id)));
  }
  for (const [id, change] of Object.entries(snap.runs || {})) {
    let run;
    try {
      run = S.getStoredRun(id);
    } catch {
      if (needs(runFile(id))) moved.push(runFile(id));
      continue;
    }
    if (needs(runFile(id)) && !leftBy(run, change, target === 'before' ? 'after' : 'before')) moved.push(runFile(id));
    const approved = run.approved ?? null;
    if (approved !== (change.before ?? null) && approved !== (change.after ?? null)) moved.push(runFile(id));
    if (change.name && change.name !== run.name) moved.push(runFile(id));
    if (target === 'after' && change.removed?.length) {
      const ids = change.removed.map(({ entry }) => entry.id);
      for (const variant of ids) moved.push(...unknownIn(`runs/${id}/${variant}`));
      refusePicked(id, ids, { forGood: true });
    }
    const leaving = S.isDismissed(change.fields?.[target]) ? run.variants.map((v) => v.id) : Object.entries(change.variants?.[target] || {}).filter(([, v]) => S.isDismissed(v)).map(([variant]) => variant);
    if (leaving.length && !S.isDismissed(run)) refusePicked(id, leaving);
  }
  return [...new Set(moved)];
}

export function touchedBy(changes = {}, { from, to } = {}) {
  const out = new Map();
  for (const rel of Object.keys(changes)) {
    const m = /^(\w+)\/([A-Z][A-Za-z0-9]*)\//.exec(rel);
    if (rel === 'tokens.json') out.set('tokens', { kind: 'tokens' });
    else if (rel === 'standards.json') out.set('rules', { kind: 'rules' });
    else if (rel === 'product.md') out.set('product', { kind: 'product' });
    else if (rel === 'design-brief.md') out.set('design-brief', { kind: 'design-brief' });
    else if (rel === 'design-guide.md') out.set('design-guide', { kind: 'design-guide' });
    else if (m && kindOfDir(m[1])) {
      const spec = changes[`${m[1]}/${m[2]}/spec.json`];
      const made = from && spec && spec[from] === null && spec[to] !== null;
      out.set(`${m[1]}/${m[2]}`, { kind: kindOfDir(m[1]), name: m[2], ...(made ? { made } : {}) });
    }
  }
  return [...out.values()];
}

const state = (index) => ({
  canUndo: index.at >= 0,
  canRedo: index.at < index.entries.length - 1,
  undoId: index.at >= 0 ? index.entries[index.at].id : '',
  undoLabel: index.at >= 0 ? index.entries[index.at].label : '',
  redoLabel: index.at < index.entries.length - 1 ? index.entries[index.at + 1].label : '',
});

const held = () => new S.HttpError(409, 'Flipbook could not open the Undo history. Another program may hold it. Try again in a moment.');
const notMoved = () => {
  throw held();
};
const nothing = (index, what) => new S.HttpError(index.broken ? 409 : 400, index.broken ? `${S.UNDO_REL} has a mistake in it, so there is nothing to ${what}. Fix it by hand, or carry on: Undo starts again with your next change.` : `Nothing to ${what}.`);

export const history = () => state(readIndex());

function move(index, at, snap, side) {
  const rounds = [...new Set(Object.keys(snap.changes).map((rel) => /^runs\/([a-z0-9-]+)/.exec(rel)?.[1]).filter(Boolean))];
  const was = start(Object.keys(snap.runs || {}), rounds);
  try {
    write(snap.changes, side);
    writeRuns(snap.runs, side);
    index.at = at;
    writeIndex(index);
  } catch (e) {
    throw failed(e, rollBack(was));
  }
}

function noteMove(action, what, snap) {
  try {
    S.logDecision({ action, what, touched: touchedBy(snap.changes, WAYS[action]) });
  } catch {
    return;
  }
}

const WAYS = { undo: { from: 'after', to: 'before' }, redo: { from: 'before', to: 'after' } };
const nextStep = (index, way) => (way === 'undo' ? index.at : index.at + 1);
const notNext = () => new S.HttpError(409, 'Something else changed since. Use Undo at the top to go back one step at a time.');

function recordHeld(id) {
  const refs = S.readJson(snapFile(id), null)?.refs || {};
  const texts = Object.values(refs).flatMap((ref) => [ref.before, ref.after]).filter((hash) => typeof hash === 'string');
  return S.heldShut(snapFile(id)) || texts.some((hash) => S.heldShut(path.join(blobDir(), `${hash}.gz`)));
}

function stepToMove(step, way) {
  const { from, to } = WAYS[way];
  const needs = (rel) => step.needs === true || Boolean(step.needs?.includes(rel));
  const canSkip = (e) => Object.assign(e, { skip: step.id });
  const snap = readStep(step.id);
  if (!snap) throw recordHeld(step.id) ? held() : canSkip(new S.HttpError(500, 'That step of the history is missing on disk.'));
  try {
    const moved = [...new Set([...changedSince(snap.changes, from, needs), ...roundsChanged(snap, to, step.at, needs)])];
    if (moved.length) throw refuseOverwrite(way, step.label, moved);
  } catch (e) {
    const files = [...Object.keys(snap.changes), ...Object.keys(snap.runs || {}).map(runFile)];
    throw e.status === 409 && !files.some((rel) => S.heldShut(path.join(S.getRoot(), rel))) ? canSkip(e) : e;
  }
  return { ...snap, changes: keepingLater(snap.changes, to) };
}

function go(way, only = '') {
  const index = readIndex(notMoved);
  const at = nextStep(index, way);
  const step = index.entries[at];
  if (only && step?.id !== only) throw notNext();
  if (!step) throw nothing(index, way);
  const snap = stepToMove(step, way);
  move(index, way === 'undo' ? at - 1 : at, snap, WAYS[way].to);
  noteMove(way, step.label, snap);
  return { ...state(index), did: step.label };
}

export const undo = (only = '') => go('undo', only);
export const redo = () => go('redo');

export function skip(way, id) {
  if (!Object.hasOwn(WAYS, way)) throw new S.HttpError(400, 'Say "undo" or "redo".');
  const index = readIndex(notMoved);
  const at = nextStep(index, way);
  const step = index.entries[at];
  if (!step) throw nothing(index, way);
  if (step.id !== id) throw notNext();
  let refused = null;
  try {
    stepToMove(step, way);
  } catch (e) {
    if (e.skip !== step.id) throw e;
    refused = e;
  }
  if (!refused) throw new S.HttpError(409, `"${step.label}" can be ${way === 'undo' ? 'undone' : 'redone'} now, so it was not skipped.`);
  const left = recordedFiles(step.id);
  for (const other of way === 'undo' ? index.entries.slice(0, at) : index.entries.slice(at + 1)) {
    const shared = left && recordedFiles(other.id)?.filter((rel) => left.includes(rel));
    if (!shared) other.needs = true;
    else if (shared.length && other.needs !== true) other.needs = [...new Set([...(other.needs || []), ...shared])];
  }
  index.entries.splice(at, 1);
  if (way === 'undo') index.at -= 1;
  writeIndex(index);
  tidy(snapFile(step.id));
  return { ...state(index), skipped: step.label };
}
