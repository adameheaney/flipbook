import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function nodeModulesDirs(from = PROJECT) {
  const dirs = [];
  for (let dir = path.resolve(from); ; ) {
    if (path.basename(dir) !== 'node_modules') dirs.push(path.join(dir, 'node_modules'));
    const up = path.dirname(dir);
    if (up === dir) return dirs;
    dir = up;
  }
}

export function packageDir(name, from = PROJECT) {
  for (const dir of nodeModulesDirs(from)) {
    const at = path.join(dir, ...name.split('/'));
    if (fs.existsSync(path.join(at, 'package.json'))) return at;
  }
  return null;
}

const manifestOf = (dir) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  } catch {
    return null;
  }
};

export function runtimePackages(from = PROJECT) {
  const names = new Set();
  const seen = new Set();
  const visit = (dir, deep) => {
    if (seen.has(dir)) return;
    seen.add(dir);
    const manifest = manifestOf(dir);
    if (!manifest) return;
    const wanted = [manifest.dependencies, manifest.optionalDependencies, deep ? manifest.peerDependencies : null].flatMap((list) => Object.keys(list || {}));
    for (const name of wanted) {
      const at = packageDir(name, dir);
      if (!at) continue;
      names.add(name);
      visit(at, true);
    }
  };
  visit(path.resolve(from), false);
  return names;
}

export function packageNameOf(file) {
  const parts = file.replace(/\\/g, '/').split('/');
  const at = parts.lastIndexOf('node_modules');
  if (at < 0 || at + 1 >= parts.length) return null;
  const first = parts[at + 1];
  if (!first.startsWith('@')) return first;
  return at + 2 < parts.length ? `${first}/${parts[at + 2]}` : null;
}
