import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { HttpError, getRoot } from './root.js';
import { writeWhole } from '../writeWhole.js';

export const hash = (s) => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 10);

const textCache = new Map();
const jsonCache = new Map();
const MAX_CACHED = 20000;
const dirCache = new Map();
const MAX_DIRS = 2000;
const SETTLED_MS = 2000;
const watchedRoots = new Map();
let edits = 0;

function stampOf(file) {
  try {
    const s = fs.statSync(file);
    return s.isFile() ? { stamp: `${s.size}:${s.mtimeMs}`, settled: Date.now() - s.mtimeMs > SETTLED_MS } : null;
  } catch {
    return null;
  }
}

const inside = (dir, file) => file === dir || file.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep);
const isWatched = (file) => {
  for (const root of watchedRoots.keys()) if (inside(root, file)) return true;
  return false;
};

export function watching(root, on) {
  edits += 1;
  const n = (watchedRoots.get(root) || 0) + (on ? 1 : -1);
  if (n > 0) watchedRoots.set(root, n);
  else watchedRoots.delete(root);
}

export function watchingFromNow(root) {
  for (const cache of [textCache, jsonCache, dirCache]) {
    for (const [file, entry] of cache) {
      if (!inside(root, file)) continue;
      if (entry.settled || entry.key) entry.recheck = true;
      else cache.delete(file);
    }
  }
  watching(root, true);
}

const FLAT_STORES = /^(?:runs[\\/]+\.(?:blobs|history|writing)|versions[\\/]+blobs)[\\/]+[^\\/]+$/;

export function changed(root, rel, event = 'rename') {
  edits += 1;
  if (!rel) {
    for (const cache of [textCache, jsonCache, dirCache]) for (const file of cache.keys()) if (inside(root, file)) cache.delete(file);
    return;
  }
  const target = path.join(root, String(rel));
  if (event === 'change' || FLAT_STORES.test(String(rel))) {
    for (const cache of [textCache, jsonCache, dirCache]) cache.delete(target);
    dirCache.delete(path.dirname(target));
    return;
  }
  dirCache.delete(path.dirname(target));
  for (const cache of [textCache, jsonCache, dirCache]) for (const file of cache.keys()) if (inside(target, file)) cache.delete(file);
}

function cachedEntry(cache, file) {
  const hit = cache.get(file);
  if (isWatched(file)) {
    if (!hit?.recheck) return hit || {};
    if (stampOf(file)?.stamp !== hit.stamp) {
      cache.delete(file);
      return {};
    }
    hit.recheck = false;
    return hit;
  }
  const now = stampOf(file);
  if (now === null) {
    cache.delete(file);
    return { missing: true };
  }
  return hit?.settled && hit.stamp === now.stamp ? hit : now;
}

const remember = (cache, file, entry) => {
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
  cache.set(file, entry);
  return entry;
};
const missing = (cache, file) => (isWatched(file) ? remember(cache, file, { missing: true }) : cache.delete(file));

const HELD_MS = 50;
const HELD_AGAIN_MS = 1000;

export function forget(file) {
  edits += 1;
  if (file === undefined) {
    textCache.clear();
    jsonCache.clear();
    dirCache.clear();
    return;
  }
  textCache.delete(file);
  jsonCache.delete(file);
  dirCache.delete(file);
  for (let dir = path.dirname(file), up = path.dirname(dir); dir !== up; dir = up, up = path.dirname(dir)) dirCache.delete(dir);
}

export function forgetTree(dir) {
  const under = dir.endsWith(path.sep) ? dir : dir + path.sep;
  for (const cache of [textCache, jsonCache, dirCache]) for (const key of cache.keys()) if (key.startsWith(under)) cache.delete(key);
  forget(dir);
}

const plainLines = (text) => text.replace(/\r+\n/g, '\n');
export const readPlain = (file) => plainLines(fs.readFileSync(file, 'utf8'));

function textEntry(found, exact) {
  const text = plainLines(exact);
  return { ...found, text, ...(text === exact ? {} : { exact }) };
}

export const readText = (file) => readBoth(file)?.text ?? null;

export function readExact(file) {
  const entry = readBoth(file);
  return entry?.exact ?? entry?.text ?? null;
}

function readBoth(file) {
  const found = cachedEntry(textCache, file);
  if (found.missing) return null;
  if ('text' in found) return found;
  let exact;
  try {
    exact = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') missing(textCache, file);
    else textCache.delete(file);
    return null;
  }
  return remember(textCache, file, textEntry(found, exact));
}

export function jsonEntry(file) {
  const found = cachedEntry(jsonCache, file);
  if (found.missing) return null;
  if ('ok' in found) return found;
  let text;
  try {
    text = readPlain(file);
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'EISDIR') {
      missing(jsonCache, file);
      return null;
    }
  }
  if (text === undefined) {
    jsonCache.delete(file);
    return { ok: false };
  }
  return keepJson(file, found, text);
}

function keepJson(file, found, text) {
  const was = jsonCache.get(file);
  const kept = found.settled === false && text !== undefined ? { ...found, text } : found;
  if (was?.text !== undefined && was.text === text) return remember(jsonCache, file, { ...kept, ok: was.ok, value: was.value, load: was.load });
  let value;
  let ok = true;
  try {
    value = JSON.parse(text);
  } catch {
    ok = false;
  }
  return remember(jsonCache, file, { ...kept, ok, value, load: hash(text) });
}

async function readSoon(file) {
  const [asText, asJson] = [cachedEntry(textCache, file), file.endsWith('.json') ? cachedEntry(jsonCache, file) : { ok: true }];
  const wants = { text: !asText.missing && !('text' in asText), json: !asJson.missing && !('ok' in asJson) };
  if (!wants.text && !wants.json) return;
  const began = edits;
  const { text, code } = await fsp.readFile(file, 'utf8').then((read) => ({ text: read }), (e) => ({ code: e.code }));
  if (edits !== began || (text === undefined && code !== 'ENOENT')) return;
  if (wants.text && !textCache.has(file)) text === undefined ? missing(textCache, file) : remember(textCache, file, textEntry(asText, text));
  if (wants.json && !jsonCache.has(file)) text === undefined ? missing(jsonCache, file) : keepJson(file, asJson, plainLines(text));
}

export async function readTogether(files, { atOnce = 8, stopped = () => false } = {}) {
  const left = files.values();
  const work = async () => {
    for (const file of left) {
      if (stopped()) return;
      await readSoon(file);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, work));
  return !stopped();
}

export function readJsonShared(file, fallback) {
  const entry = jsonEntry(file);
  return entry?.ok ? entry.value : fallback;
}

export function readJson(file, fallback) {
  const shared = readJsonShared(file, undefined);
  return shared === undefined ? fallback : structuredClone(shared);
}

const wrote = new Map();
let writes = 0;
let writesFrom = 0;
export const writesNow = () => writes;
export const wroteSince = (file, mark) => mark < writesFrom || (wrote.get(file) ?? 0) > mark;

export function writeText(file, text) {
  try {
    writeWhole(file, text, { root: getRoot() });
  } finally {
    if (wrote.size >= MAX_CACHED) {
      wrote.clear();
      writesFrom = writes;
    }
    wrote.set(file, (writes += 1));
    forget(file);
  }
}

function isFile(file) {
  try {
    return fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
  } catch {
    return true;
  }
}

function opens(file) {
  forget(file);
  return readText(file) !== null;
}

let waitedAt = 0;
export function heldShut(file) {
  if (!isFile(file) || opens(file)) return false;
  if (Date.now() - waitedAt > HELD_AGAIN_MS) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, HELD_MS);
    waitedAt = Date.now();
  }
  return !opens(file) && isFile(file);
}

export function writeJson(file, value, { compact = false } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeText(file, compact ? JSON.stringify(value) : JSON.stringify(value, null, 2) + '\n');
}

export function writeIfChanged(file, text) {
  if (readText(file) === text) return false;
  fs.writeFileSync(file, text);
  forget(file);
  return true;
}

function dirStamp(dir) {
  try {
    const s = fs.statSync(dir);
    return s.isDirectory() ? { at: s.mtimeMs, key: `${s.mtimeMs}:${s.ino}:${s.birthtimeMs}` } : null;
  } catch {
    return null;
  }
}

const keepDir = (dir, entry) => {
  if (dirCache.size >= MAX_DIRS) dirCache.delete(dirCache.keys().next().value);
  dirCache.set(dir, entry);
};

export function listDir(dir) {
  if (isWatched(dir)) {
    const hit = dirCache.get(dir);
    if (hit && (!hit.recheck || dirStamp(dir)?.key === hit.key)) {
      hit.recheck = false;
      return hit.names;
    }
    let names;
    try {
      names = Object.freeze(fs.readdirSync(dir).sort());
    } catch (e) {
      if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') return [];
      names = Object.freeze([]);
    }
    keepDir(dir, { names });
    return names;
  }
  const stamp = dirStamp(dir);
  if (!stamp) {
    dirCache.delete(dir);
    return [];
  }
  const hit = dirCache.get(dir);
  if (hit?.key === stamp.key) return hit.names;
  dirCache.delete(dir);
  let names;
  try {
    names = Object.freeze(fs.readdirSync(dir).sort());
  } catch {
    return [];
  }
  if (Date.now() - stamp.at > SETTLED_MS) keepDir(dir, { key: stamp.key, names });
  return names;
}

export const listedFolders = () => dirCache.size;

export function readCode(dir) {
  const files = {};
  for (const f of listDir(dir)) {
    if (!/\.(tsx|css)$/.test(f)) continue;
    const text = readText(path.join(dir, f));
    if (text !== null) files[f] = text;
  }
  return files;
}

export function replaceCode(dir, files) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) {
    if (!/\.(tsx|css)$/.test(f) || f in files) continue;
    fs.rmSync(path.join(dir, f));
    forget(path.join(dir, f));
  }
  for (const [f, text] of Object.entries(files)) writeText(path.join(dir, f), text);
}

export function assertParses(file) {
  const text = readText(file);
  if (!text?.trim() || jsonEntry(file)?.ok) return;
  throw new HttpError(409, `${path.basename(file)} does not parse, so Flipbook changes nothing in it. Fix it by hand first.`);
}

export const drawnCodeHash = (files) => codeHash(Object.fromEntries(Object.entries(files).map(([f, text]) => [f, text.replaceAll('\r\n', '\n')])));
export const codeHash = (files) => hash(Object.keys(files).sort().map((f) => `${f}\n${files[f]}`).join('\n'));
const withWindowsEndings = (files) => Object.fromEntries(Object.entries(files).map(([f, text]) => [f, text.replaceAll('\n', '\r\n')]));
const codeAsStored = (dir, files) => Object.fromEntries(Object.keys(files).map((f) => [f, readExact(path.join(dir, f))]).filter(([, text]) => text !== null));
const plainCode = (files) => Object.fromEntries(Object.entries(files).map(([f, text]) => [f, plainLines(text)]));

export const earlierCodeHashes = (dir, files = readCode(dir)) => [codeHash(withWindowsEndings(files)), codeHash(codeAsStored(dir, files))];

export function isCodeOf(dir, stored, files = readCode(dir)) {
  if ([files, withWindowsEndings(files)].some((code) => codeHash(code) === stored)) return true;
  const raw = codeAsStored(dir, files);
  return codeHash(raw) === stored && codeHash(plainCode(raw)) === codeHash(files);
}
