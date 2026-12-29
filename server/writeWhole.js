import fs from 'node:fs';
import path from 'node:path';
import { realPath, samePath, staysIn, within } from './paths.js';

const TRIES = 10;
const HELD = ['EPERM', 'EACCES', 'EBUSY'];
const NO_ROOM_BESIDE = [...HELD, 'EROFS', 'ENOENT', 'ENOTDIR', 'ENAMETOOLONG'];
const PART = /^\d+\.[a-z0-9]+\.part$/;
const LEFT_AFTER_MS = 60000;

function moveOver(from, to) {
  for (let tries = 1; ; tries++) {
    try {
      fs.renameSync(from, to);
      return true;
    } catch (e) {
      if (e.code === 'EXDEV') return false;
      if (!HELD.includes(e.code)) throw e;
      if (tries >= TRIES) return false;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
}

function remove(file) {
  try {
    fs.rmSync(file, { force: true });
  } catch {
  }
}

const statOf = (file) => fs.lstatSync(file, { throwIfNoEntry: false });

function canReplace(to, had) {
  if (!had) return true;
  if (!had.isFile() || had.nlink > 1) return false;
  try {
    fs.accessSync(to, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function writeFlushed(file, data) {
  const fd = fs.openSync(file, 'w');
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function writePart(part, data, had, makeFolder) {
  try {
    try {
      writeFlushed(part, data);
    } catch (e) {
      if (e.code !== 'ENOENT' || !makeFolder) throw e;
      fs.mkdirSync(path.dirname(part), { recursive: true });
      writeFlushed(part, data);
    }
    if (had && process.platform !== 'win32') fs.chmodSync(part, had.mode);
    return true;
  } catch (e) {
    remove(part);
    if (NO_ROOM_BESIDE.includes(e.code)) return false;
    throw e;
  }
}

export const partsFolder = (root) => path.join(root, 'runs', '.writing');

export function writeWhole(file, data, { root } = {}) {
  const to = realPath(file) ?? path.join(realPath(path.dirname(file)) ?? path.dirname(file), path.basename(file));
  const had = statOf(to);
  if (!canReplace(to, had)) return fs.writeFileSync(to, data);
  const name = `${process.pid}.${Math.random().toString(36).slice(2, 10)}.part`;
  const base = root && realPath(root);
  const parts = base && within(base, to) ? partsFolder(base) : null;
  const real = parts && realPath(parts);
  const here = real ? samePath(real, parts) : parts && staysIn(base, parts);
  const part = here ? path.join(parts, name) : `${to}.${name}`;
  if (!writePart(part, data, had, here || !root)) return fs.writeFileSync(to, data);
  try {
    if (!moveOver(part, to)) fs.writeFileSync(to, data);
  } finally {
    remove(part);
  }
}

export function clearParts(root) {
  const dir = partsFolder(root);
  if (!staysIn(root, dir)) return;
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const part = PART.test(name) ? statOf(path.join(dir, name)) : null;
    if (part?.isFile() && Date.now() - part.mtimeMs > LEFT_AFTER_MS) remove(path.join(dir, name));
  }
}
