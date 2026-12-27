import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import * as S from '../store.js';

const HASH_RE = /^[0-9a-f]{64}$/;

export const blobDir = (root = S.getRoot()) => path.join(root, 'runs', '.blobs');
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
const textFile = (hash, root) => path.join(blobDir(root), `${hash}.gz`);

const texts = new Map();
const MAX_TEXTS = 600;
const keep = (hash, text) => {
  if (texts.size >= MAX_TEXTS) texts.delete(texts.keys().next().value);
  texts.set(hash, text);
  return text;
};

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  fs.writeFileSync(tmp, data);
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    if (!fs.existsSync(file)) throw e;
  }
}

export function putText(text, root = S.getRoot()) {
  const value = String(text);
  const hash = sha(value);
  const file = textFile(hash, root);
  S.refuseOutside(file);
  if (!fs.existsSync(file)) writeAtomic(file, zlib.gzipSync(value));
  keep(hash, value);
  return hash;
}

export function getText(hash, root = S.getRoot()) {
  if (!HASH_RE.test(String(hash || ''))) return null;
  if (S.linkOutside(textFile(hash, root))) return null;
  if (texts.has(hash)) return texts.get(hash);
  try {
    return keep(hash, zlib.gunzipSync(fs.readFileSync(textFile(hash, root))).toString('utf8'));
  } catch {
    return null;
  }
}

export function listBlobs(root = S.getRoot()) {
  if (S.linkOutside(blobDir(root))) return [];
  let names = [];
  try {
    names = fs.readdirSync(blobDir(root));
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    let bytes = 0;
    try {
      bytes = fs.statSync(path.join(blobDir(root), name)).size;
    } catch {
      continue;
    }
    const m = /^([0-9a-f]{64})\.[a-z]+$/.exec(name);
    out.push({ name, hash: m ? m[1] : null, bytes });
  }
  return out;
}

export function removeBlob(name, root = S.getRoot()) {
  if (!/^[0-9a-f]{64}\.[a-z]+(\.[\w.]+\.tmp)?$/.test(name) || S.linkOutside(blobDir(root), { fresh: true })) return false;
  fs.rmSync(path.join(blobDir(root), name), { force: true });
  texts.delete(name.slice(0, 64));
  return true;
}
