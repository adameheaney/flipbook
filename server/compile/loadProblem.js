import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { resolveFile } from '../resolveFile.js';
import { slash } from '../paths.js';

const DS_IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]@ds\/([^'"]+)['"]/g;
const ESC = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

const norm = (p) => {
  const s = slash(path.resolve(p));
  return process.platform === 'win32' ? s.toLowerCase() : s;
};
const roots = (root) => {
  const all = [norm(root)];
  try {
    all.push(norm(fs.realpathSync.native(root)));
  } catch {
  }
  return [...new Set(all)];
};
const realOf = (file) => {
  let dir = path.resolve(file);
  const rest = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync.native(dir), ...rest);
    } catch {
      const up = path.dirname(dir);
      if (up === dir) return null;
      rest.unshift(path.basename(dir));
      dir = up;
    }
  }
};
export const inside = (root, file) => {
  const real = realOf(file);
  const files = [norm(file), ...(real ? [norm(real)] : [])];
  return roots(root).some((r) => files.some((f) => f === r || f.startsWith(r.endsWith('/') ? r : `${r}/`)));
};
const fileOf = (id) => String(id || '').split('?')[0].replace(/^\/@fs\//, process.platform === 'win32' ? '' : '/');
const clean = (text) => String(text || '').replace(ESC, '');

export function dsImportsOf(text) {
  return [...String(text).matchAll(DS_IMPORT)].map((m) => m[1]);
}

export function missingParts(texts, root = S.getRoot()) {
  const names = new Set();
  for (const text of texts) {
    for (const spec of dsImportsOf(text)) {
      const parts = spec.split('/').filter(Boolean);
      if (!parts.length || resolveFile(path.join(root, 'components', ...parts))) continue;
      const dir = path.join(root, 'components', parts[0]);
      names.add(fs.existsSync(dir) ? parts.join('/') : parts[0]);
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

export function problemOf(err, root) {
  const message = clean(err?.message || err).trim() || 'The code could not be compiled.';
  const file = fileOf(err?.id || err?.loc?.file || '');
  const problem = { message };
  if (file && inside(root, file)) problem.file = slash(path.relative(root, file));
  const [line, column] = err?.loc?.line ? [err.loc.line, err.loc.column] : (message.match(/:(\d+):(\d+)\s*\]/)?.slice(1).map(Number) ?? []);
  if (line) problem.line = line;
  if (typeof column === 'number') problem.column = column;
  if (err?.frame) problem.frame = clean(err.frame);
  return problem;
}
