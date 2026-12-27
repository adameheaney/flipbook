import fs from 'node:fs';
import path from 'node:path';

export const slash = (p) => p.replace(/\\/g, '/');

export const samePath = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

export function realPath(file) {
  try {
    return fs.realpathSync.native(file);
  } catch {
    return null;
  }
}

export const isLink = (file) => {
  try {
    return fs.lstatSync(file).isSymbolicLink();
  } catch {
    return false;
  }
};

export function within(folder, file) {
  const rel = path.relative(folder, file);
  return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

export function staysIn(folder, file) {
  const base = realPath(folder);
  if (!base) return false;
  for (let at = file; ; at = path.dirname(at)) {
    const real = realPath(at);
    if (real) return within(base, real);
    if (isLink(at) || path.dirname(at) === at) return false;
  }
}

export function removeInside(folder, file) {
  if (!staysIn(folder, path.dirname(file))) return false;
  fs.rmSync(file, { recursive: true, force: true });
  return true;
}

export const isPlainName = (name) => typeof name === 'string' && /^[^\\/:\0]+$/.test(name) && !/^\.+$/.test(name);

export function jsonIn(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}
