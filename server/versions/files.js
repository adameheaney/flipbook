import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as S from '../store.js';
import { ITEM_KINDS, dirOf, isItemKind } from '../kinds.js';
import { isPlainName, staysIn } from '../paths.js';

export const DIRS = { ...Object.fromEntries(ITEM_KINDS.map((k) => [k, dirOf(k)])), tokens: 'tokens', rules: 'rules', product: 'product', 'design-brief': 'design-brief' };

export const FOUNDATIONS = ['tokens', 'rules', 'product', 'design-brief'];

export const SINGLE_FILE = { tokens: 'tokens.json', rules: 'standards.json', product: 'product.md', 'design-brief': 'design-brief.md' };
export const VERSION_PICK = 'version';

export const { designOf, designFields, NAME_RE, recentDecisions } = S;

export const isItem = (kind) => isItemKind(kind);
export const checkKind = (kind) => {
  if (!DIRS[kind]) throw new S.HttpError(400, 'Unknown kind.');
  return kind;
};
export const checkId = (id) => {
  if (!S.VERSION_ID.test(id || '')) throw new S.HttpError(400, 'Bad version id.');
  return id;
};
export const base = () => path.join(S.getRoot(), 'versions');
export const kindDir = (kind) => path.join(base(), DIRS[checkKind(kind)]);
export const itemDir = (kind, name) => (isItem(kind) ? path.join(kindDir(kind), S.checkName(name)) : kindDir(kind));
export const indexFile = (kind, name) => path.join(itemDir(kind, name), 'index.json');
export const versionDir = (kind, name, id) => path.join(base(), '.view', DIRS[checkKind(kind)], ...(isItem(kind) ? [S.checkName(name)] : []), checkId(id));

export const exists = (p) => fs.existsSync(p);

export function current(kind, name) {
  if (!isItem(kind)) {
    const text = S.readText(path.join(S.getRoot(), SINGLE_FILE[kind]));
    if (SINGLE_FILE[kind].endsWith('.md')) {
      if (text !== null) return { [SINGLE_FILE[kind]]: text };
      return exists(indexFile(kind, name)) ? { [SINGLE_FILE[kind]]: '' } : null;
    }
    if (text === null) return null;
    try {
      JSON.parse(text);
    } catch {
      return null;
    }
    return { [SINGLE_FILE[kind]]: text };
  }
  const dir = S.artifactDir(kind, name);
  const spec = S.readJson(path.join(dir, 'spec.json'), null);
  const code = S.readCode(dir);
  if (!spec || !code[`${name}.tsx`]) return null;
  return { ...code, 'spec.json': JSON.stringify({ name, kind, ...designFields(spec) }, null, 2) + '\n' };
}

const KEPT = ['status', 'specDirty', 'approvedFrom', 'builtAgainst', 'builtInApp'];

export function bookkeeping(kind, name) {
  if (!isItem(kind)) return undefined;
  const spec = S.readJson(path.join(S.artifactDir(kind, name), 'spec.json'), {});
  return Object.fromEntries(KEPT.filter((k) => spec[k] !== undefined).map((k) => [k, k === 'builtAgainst' ? S.withoutBefore(spec[k]) : spec[k]]));
}

export function hashFiles(kind, files) {
  const parts = [];
  for (const f of Object.keys(files).sort()) {
    let text = files[f];
    if (f.endsWith('.json')) {
      try {
        const value = JSON.parse(text);
        text = JSON.stringify(f === 'spec.json' && isItem(kind) ? designOf(value) : value);
      } catch {
      }
    }
    parts.push(`${f}\n${text}`);
  }
  return S.hash(parts.join('\n\u0000'));
}

const blobDir = () => path.join(base(), 'blobs');
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
const blobName = (hash, name) => `${hash}${path.extname(name)}`;
export const blobFile = (hash, name) => path.join(blobDir(), blobName(hash, name));

export function store(files) {
  const manifest = {};
  let ready = false;
  for (const f of Object.keys(files).sort()) {
    const hash = sha(files[f]);
    const file = blobFile(hash, f);
    if (!exists(file)) {
      if (!ready) fs.mkdirSync(blobDir(), { recursive: true });
      ready = true;
      S.writeText(file, files[f]);
    }
    manifest[f] = hash;
  }
  return manifest;
}

export function filesOf(version) {
  const out = {};
  for (const [f, hash] of Object.entries(version?.files || {})) {
    const text = S.readText(blobFile(hash, f));
    if (text !== null) out[f] = text;
  }
  return out;
}

export function wholeFilesOf(version) {
  const files = {};
  const lost = {};
  let held = null;
  for (const [f, hash] of Object.entries(version?.files || {})) {
    const file = blobFile(hash, f);
    let text = S.readText(file);
    if (text === null && !isGone(file)) {
      S.heldShut(file);
      S.forget(file);
      text = S.readText(file);
      if (text === null && !isGone(file)) held ??= file;
    }
    if (text !== null) files[f] = text;
    else lost[f] = hash;
  }
  return { files, lost, held };
}

export const heldIn = (index) => index?.versions.map((v) => wholeFilesOf(v).held).find(Boolean) ?? null;

export function refuseHeld(kind, name) {
  refuseDamaged(kind, name);
  const index = readIndex(kind, name);
  const held = index ? heldIn(index) : exists(indexFile(kind, name)) ? indexFile(kind, name) : null;
  if (held) throw new S.HttpError(409, `${path.relative(S.getRoot(), held).replaceAll('\\', '/')} cannot be opened right now, and it belongs to a version of ${name}. Nothing was renamed. Close the program that uses the file, then try again.`);
}

export function ignoreViews() {
  const ignore = path.join(base(), '.gitignore');
  if (exists(ignore)) return;
  fs.mkdirSync(base(), { recursive: true });
  S.writeText(ignore, '# Versions laid out as folders for the mockups. Rebuilt from blobs/ when needed.\n.view/\n');
}

export function materialize(kind, name, version) {
  const dir = versionDir(kind, name, version.id);
  const stamp = JSON.stringify(version.files || {});
  if (S.readText(path.join(dir, '.manifest')) === stamp) return dir;
  ignoreViews();
  if (!staysIn(S.getRoot(), dir)) throw new S.HttpError(409, `${dir} leads outside the workspace, so this version was not laid out. Remove the link and try again.`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, hash] of Object.entries(version.files || {})) {
    const dest = path.join(dir, f);
    S.forget(dest);
    try {
      fs.linkSync(blobFile(hash, f), dest);
    } catch {
      fs.copyFileSync(blobFile(hash, f), dest);
    }
  }
  S.writeText(path.join(dir, '.manifest'), stamp);
  return dir;
}

const gone = (e) => e.code === 'ENOENT' || e.code === 'ENOTDIR';
const namesIn = (dir) => {
  try {
    return fs.readdirSync(dir).filter((n) => NAME_RE.test(n));
  } catch (e) {
    return gone(e) ? [] : null;
  }
};
const isGone = (file) => {
  try {
    fs.statSync(file);
    return false;
  } catch (e) {
    return gone(e);
  }
};

export const damaged = (kind, name) => S.problemIn(S.versionsRel(checkKind(kind), name), S.isVersions);
export const refuseDamaged = (kind, name) => S.refuseUnreadable(S.versionsRel(checkKind(kind), name), S.isVersions);

export const trashDir = (kind, folder) => path.join(base(), '.trash', DIRS[checkKind(kind)], S.checkName(folder));

function allIndexes(without = []) {
  const out = [];
  let whole = true;
  const take = (file) => {
    if (without.includes(path.dirname(file))) return;
    const entry = S.jsonEntry(file);
    if (entry?.ok && S.isVersions(entry.value)) out.push(entry.value);
    else if (entry || !isGone(file)) whole = false;
  };
  const takeAll = (dir) => {
    const names = namesIn(dir);
    if (!names) whole = false;
    for (const name of names ?? []) take(path.join(dir, name, 'index.json'));
  };
  for (const kind of FOUNDATIONS) take(path.join(kindDir(kind), 'index.json'));
  for (const kind of ITEM_KINDS) {
    takeAll(kindDir(kind));
    takeAll(path.join(base(), '.trash', DIRS[kind]));
  }
  return whole ? out : null;
}

export function deletedLists() {
  if (!allIndexes()) return [];
  return ITEM_KINDS.flatMap((kind) =>
    (namesIn(path.join(base(), '.trash', DIRS[kind])) ?? []).map((folder) => {
      const dir = trashDir(kind, folder);
      return { dir, items: [S.deletedName(folder), ...(S.readJson(path.join(dir, 'index.json'), null)?.names || [])].map((name) => `${DIRS[kind]}/${name}`) };
    }),
  ).filter(({ dir }) => staysIn(S.getRoot(), dir));
}

export function sweep({ dryRun = false, without = [] } = {}) {
  const indexes = allIndexes(without);
  if (!indexes) return { removed: 0, bytes: 0 };
  const used = new Set();
  for (const index of indexes) for (const v of index.versions) for (const [f, hash] of Object.entries(v.files || {})) used.add(blobName(hash, f));
  if (!staysIn(S.getRoot(), blobDir())) return { removed: 0, bytes: 0 };
  let names = [];
  try {
    names = fs.readdirSync(blobDir());
  } catch {
    return { removed: 0, bytes: 0 };
  }
  let removed = 0;
  let bytes = 0;
  for (const f of names) {
    if (used.has(f)) continue;
    const file = path.join(blobDir(), f);
    try {
      if (dryRun) {
        bytes += fs.statSync(file).size;
        removed += 1;
        continue;
      }
      bytes += fs.statSync(file).size;
      fs.rmSync(file);
      S.forget(file);
      removed += 1;
    } catch {
    }
  }
  return { removed, bytes };
}

export const parse = (text, fallback) => {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
};

function textsIn(dir) {
  try {
    return Object.fromEntries(fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => [e.name, fs.readFileSync(path.join(dir, e.name), 'utf8')]));
  } catch (e) {
    return gone(e) ? {} : null;
  }
}

export function readIndex(kind, name) {
  const index = S.readJson(indexFile(kind, name), null);
  if (!S.isVersions(index)) return null;
  const old = index.versions.filter((v) => !v.files).map((v) => ({ v, dir: path.join(itemDir(kind, name), v.id) })).filter(({ dir }) => staysIn(S.getRoot(), dir));
  if (!old.length) return index;
  const texts = old.map(({ dir }) => textsIn(dir));
  if (texts.includes(null)) return null;
  old.forEach(({ v }, i) => {
    const files = texts[i];
    if (isItem(kind) && files['spec.json']) {
      const spec = parse(files['spec.json'], {});
      v.kept = Object.fromEntries(KEPT.filter((k) => spec[k] !== undefined).map((k) => [k, k === 'builtAgainst' ? S.withoutBefore(spec[k]) : spec[k]]));
      files['spec.json'] = JSON.stringify({ name, kind, ...designFields(spec) }, null, 2) + '\n';
    }
    v.files = store(files);
  });
  S.writeJson(indexFile(kind, name), index);
  for (const { dir } of old) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      continue;
    }
  }
  S.forget();
  return index;
}
export const writeIndex = (kind, name, index) => S.writeJson(indexFile(kind, name), index);
export const byId = (index, id) => index.versions.find((v) => v.id === id) || null;
