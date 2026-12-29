import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ResolverFactory } from 'rolldown/experimental';
import { stampOf } from '../fileStamp.js';
import { resolveFile } from '../resolveFile.js';
import { SECRET_FILE, SECRET_FOLDER } from '../scan/safeRead.js';
import { moduleSpecifiers } from '../compile/packages.js';
import { jsonIn, realPath, samePath, slash, within } from '../paths.js';

export const APP_PREFIX = '@app/';
export const APP_FOLDER = 'app';

export const same = (a, b) => samePath(path.resolve(a), path.resolve(b));

export const appFile = (root, name) => path.join(root, APP_FOLDER, name);
export const appPreview = (root) => [appFile(root, 'preview.tsx'), appFile(root, 'preview.jsx')].find((f) => fs.existsSync(f)) ?? null;
const belowApp = (file, app) => {
  const real = within(app, file) ? app : realPath(app);
  const home = real && within(real, file) ? real : null;
  return home ? path.sep + path.relative(home, file) : file;
};
export const isSecret = (file, app) => SECRET_FILE.test(path.basename(file)) || SECRET_FOLDER.test(belowApp(file, app));
export const APP_ENV = ['.env', '.env.development'];
export const appSetup = (root) => jsonIn(appFile(root, 'config.json'));

const relKey = (app, file) => slash(path.relative(app, file)).toLowerCase();

const realOf = (file) => realPath(file) ?? file;

export function standInEntries(app, root, setup = appSetup(root)) {
  const out = new Map();
  const home = appFile(root, '');
  for (const [name, to] of Object.entries(setup.standIns ?? {})) {
    if (!name.startsWith(APP_PREFIX) || typeof to !== 'string') continue;
    const original = path.join(app, ...name.slice(APP_PREFIX.length).split('/'));
    const target = path.resolve(home, to);
    const file = resolveFile(target);
    const inside = (dir, at) => !path.relative(dir, at).startsWith('..') && !path.isAbsolute(path.relative(dir, at));
    const ok = inside(home, target) && !isSecret(target, app) && (!file || (inside(realOf(home), realOf(file)) && !isSecret(realOf(file), app)));
    out.set(relKey(app, resolveFile(original) ?? original), { target, file: ok ? file : null, problem: !ok ? `config.json's stand-in for ${name} has to be a file in the workspace's app folder, not ${to}.` : file ? null : `config.json names ${to} as the stand-in for ${name}, but there is no such file in the workspace's app folder.` });
  }
  return out;
}

export const standInFor = (file, { app, root }) => standInEntries(app, root).get(relKey(app, file))?.file ?? null;

const MOST_READ = 3000;
export function* appImports(starts, { app, root, resolve }) {
  const setup = appSetup(root);
  const standIns = standInEntries(app, root, setup);
  const seen = new Set();
  const left = [...starts];
  for (let read = 0; left.length && read < MOST_READ; read += 1) {
    const { code, from } = left.shift();
    for (const { spec, typeOnly } of moduleSpecifiers(code)) {
      if (typeOnly || !(from || spec.startsWith(APP_PREFIX))) continue;
      const found = appResolve(spec, from ?? app, { app, root, setup });
      const hit = !found && from && resolve?.(slash(path.relative(app, from)), spec.split('?')[0]);
      const at = found ?? (hit?.kind === 'file' ? path.join(app, hit.file) : null);
      if (!at) {
        yield { spec };
        continue;
      }
      if (seen.has(at)) continue;
      seen.add(at);
      const rel = slash(path.relative(app, at));
      const standIn = standIns.get(rel.toLowerCase())?.file;
      const file = standIn ?? at;
      yield { spec, rel, file, standIn };
      if (/\.[cm]?[jt]sx?$/i.test(file)) left.push({ code: fs.readFileSync(file, 'utf8'), from: file });
    }
  }
}

export function standInsUsed(files, { app, root }) {
  const out = {};
  if (!standInEntries(app, root).size) return out;
  const starts = Object.values(files).map((code) => ({ code }));
  for (const { rel, standIn } of appImports(starts, { app, root })) if (standIn) out[rel] = appHash(app, { file: rel });
  return out;
}

export function appEnv(app, home) {
  const out = { MODE: 'development', DEV: true, PROD: false, SSR: false, BASE_URL: '/' };
  for (const file of [app, ...(home ? [home] : [])].flatMap((dir) => APP_ENV.map((name) => path.join(dir, name)))) {
    let text = '';
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const m of text.matchAll(/^\s*(VITE_\w+)\s*=\s*(.*?)\s*$/gm)) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return out;
}

export function appDefine(app, setup, home) {
  const out = { 'import.meta.env': JSON.stringify(appEnv(app, home)) };
  for (const [name, value] of Object.entries(setup.define ?? {})) out[name] = JSON.stringify(value);
  return out;
}

export function appTarget(source, { app, root, setup, fromApp }) {
  if (source.startsWith(APP_PREFIX)) return resolveFile(path.join(app, ...source.slice(APP_PREFIX.length).split('/')));
  const swap = setup.standIns?.[source];
  if (swap) return resolveFile(appFile(root, swap));
  if (!fromApp || source.startsWith('.') || path.isAbsolute(source)) return null;
  for (const [name, to] of Object.entries(setup.aliases ?? {})) {
    if (source === name || source.startsWith(`${name}/`)) return resolveFile(path.join(app, to, source.slice(name.length)));
  }
  for (const dir of setup.roots ?? []) {
    const at = resolveFile(path.join(app, dir, source));
    if (at) return at;
  }
  return null;
}

let resolver = null;
export function appResolve(source, from, { app, root, setup = appSetup(root) }) {
  const [spec] = source.split('?');
  const near = spec.startsWith('.') ? resolveFile(path.resolve(path.dirname(from), spec)) : appTarget(spec, { app, root, setup, fromApp: true });
  if (near) return near;
  resolver ??= new ResolverFactory({ tsconfig: 'auto', extensions: ['.tsx', '.ts', '.jsx', '.js', '.css'], conditionNames: ['import', 'browser', 'default'] });
  try {
    const found = resolver.resolveFileSync(from, spec).path;
    const rel = found ? path.relative(app, found) : '..';
    return found && !rel.startsWith('..') && !path.isAbsolute(rel) && !/(?:^|[\\/])node_modules[\\/]/.test(rel) ? found : null;
  } catch {
    return null;
  }
}

export const RELINK = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])([^"'\n]+)\2/g;
export function relinked(code, file, { app, root, asPart = () => false }) {
  return code.replace(RELINK, (whole, lead, q, spec) => {
    if (spec.startsWith(APP_PREFIX)) return whole;
    const at = appResolve(spec, file, { app, root });
    if (!at) return whole;
    const query = spec.includes('?') ? spec.slice(spec.indexOf('?')) : asPart(at) ? '?react' : '';
    return `${lead}${q}${APP_PREFIX}${slash(path.relative(app, at)).replace(/\.[cm]?[jt]sx?$/, '')}${query}${q}`;
  });
}

const hashes = new Map();
export function appHash(app, replaces) {
  const file = path.join(app, replaces.file);
  const stamp = stampOf(file);
  const had = hashes.get(file);
  if (had?.stamp === stamp) return had.hash;
  let hash = null;
  try {
    hash = createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('base64url').slice(0, 12);
  } catch {
    return null;
  }
  hashes.set(file, { stamp, hash });
  return hash;
}
