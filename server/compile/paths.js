import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { packageRootOf } from './packages.js';
import { realPath, slash } from '../paths.js';

const MOST_KEYS = 50_000;
const keys = new Map();
export const key = (p) => {
  const had = keys.get(p);
  if (had !== undefined) return had;
  const at = process.platform === 'win32' ? slash(path.resolve(p)).toLowerCase() : path.resolve(p);
  if (!path.isAbsolute(p)) return at;
  if (keys.size >= MOST_KEYS) keys.clear();
  keys.set(p, at);
  return at;
};
export const inside = (dir, file) => {
  const d = key(dir);
  const f = key(file);
  return f === d || f.startsWith(d.endsWith('/') ? d : `${d}/`);
};
export const packageReals = new Map();
export const realOf = (file) => {
  const at = inPackage(file) ? packageRootOf(file) : null;
  if (!at) return realNow(file);
  if (!packageReals.has(at)) packageReals.set(at, realNow(at));
  return path.join(packageReals.get(at), path.resolve(file).slice(at.length));
};
const REALS_MS = 5_000;
let reals = new Map();
let realsFrom = 0;
export const forgetReals = () => {
  realsFrom = 0;
};
const realNow = (file) => {
  if (Date.now() - realsFrom > REALS_MS) {
    reals = new Map();
    realsFrom = Date.now();
  }
  if (!reals.has(file)) reals.set(file, realPath(file) ?? file);
  return reals.get(file);
};
const isPlainEntry = (file) => {
  try {
    return !fs.lstatSync(file).isSymbolicLink();
  } catch {
    return false;
  }
};
const PLAIN_NAME = /^[\w.@()[\]+-]*\w$/;
export const realWith = (file, folders) => {
  const name = path.basename(file);
  if (!PLAIN_NAME.test(name) || !isPlainEntry(file)) return realPath(file);
  const dir = path.dirname(file);
  if (!folders.has(dir)) folders.set(dir, realPath(dir));
  const real = folders.get(dir);
  return real && path.join(real, name);
};
export const within = (dir, file) => inside(dir, file) && inside(realOf(dir), realOf(file));

export const hashOf = (text) => createHash('sha256').update(text).digest('base64url').slice(0, 12);

export const inPackage = (rel) => /(?:^|[\\/])node_modules(?:[\\/]|$)/.test(rel);
export const readText = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};
