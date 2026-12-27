import fs from 'node:fs';
import path from 'node:path';
import { builtinModules } from 'node:module';
import { parseSync } from 'oxc-parser';
import { getRoot } from '../store/root.js';
import { DATA_DIR as DS_DIR } from '../brand.js';
import { PROJECT, nodeModulesDirs, packageDir } from '../packagePaths.js';
import { jsonIn } from '../paths.js';

export const INSTALL_STAMPS = ['package.json', 'node_modules/.package-lock.json', 'node_modules/.modules.yaml', 'node_modules/.yarn-integrity', 'node_modules/.yarn-state.yml'];

const BARE = /^(?:@[\w.-]+\/[\w.-]+|[\w][\w.-]*)(?:\/[^?#]*)?$/;
const BUILTIN = new Set(builtinModules);

export function packageNameOfSpec(spec) {
  const parts = String(spec).split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

export const isBare = (spec) => typeof spec === 'string' && !spec.startsWith('@ds/') && BARE.test(spec) && !spec.split('/').some((part) => part === '..' || part === '.');

export const isBuiltinName = (spec) => typeof spec === 'string' && (spec.startsWith('node:') || BUILTIN.has(packageNameOfSpec(spec)));

export const FLIPBOOK_SHIPS = ['react', 'react-dom', 'motion', 'lucide-react'];

const norm = (p) => {
  const r = path.resolve(p);
  return process.platform === 'win32' ? r.toLowerCase() : r;
};

const usesReact = (dir) => {
  const { dependencies, devDependencies, peerDependencies } = jsonIn(path.join(dir, 'package.json'));
  return 'react' in { ...dependencies, ...devDependencies, ...peerDependencies };
};
const foldersIn = (dir) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.') && !/^(?:node_modules|dist|build|vendor)$/.test(e.name)).map((e) => path.join(dir, e.name));
  } catch {
    return [];
  }
};
const USUAL = ['frontend', 'client', 'web', 'app', 'ui'];
const usual = (dir) => (USUAL.includes(path.basename(dir)) ? USUAL.indexOf(path.basename(dir)) : USUAL.length);

export const frontendFolders = (root) => reactFolders(root, (dir) => fs.existsSync(path.join(dir, 'node_modules')));

export function reactFolders(root, wanted) {
  const at = path.resolve(root);
  if (path.basename(at) !== DS_DIR) return [];
  const app = path.dirname(at);
  const chosen = jsonIn(path.join(at, 'app', 'config.json')).package;
  if (typeof chosen === 'string' && chosen) {
    const dir = path.resolve(app, chosen);
    return dir.startsWith(app + path.sep) ? [dir] : [];
  }
  if (usesReact(app)) return [];
  const near = foldersIn(app);
  const found = [...near, ...near.flatMap(foldersIn)].filter((dir) => wanted(dir) && usesReact(dir));
  return found.sort((a, b) => usual(a) - usual(b) || a.localeCompare(b));
}

const CONFIGURED = /^(?:vite|next|rsbuild|webpack)\.config\.[cm]?[jt]s$/;
const hasBundler = (dir) => {
  try {
    return fs.readdirSync(dir).some((name) => CONFIGURED.test(name));
  } catch {
    return false;
  }
};
const textIn = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};
const hasWorkspaces = (dir) => Boolean(jsonIn(path.join(dir, 'package.json')).workspaces) || /^packages\s*:/m.test(textIn(path.join(dir, 'pnpm-workspace.yaml')));
const APP_TOOLS = ['react-scripts', 'react-app-rewired', '@craco/craco', 'next', 'gatsby', 'astro', '@react-router/dev', '@remix-run/dev', '@tanstack/react-start', 'expo'];
const BUNDLERS = ['vite', 'webpack', '@rsbuild/core', '@rspack/core', 'parcel', 'esbuild', 'rollup'];
const PAGES = ['index.html', 'public/index.html', 'src/index.html', ...['main', 'index', 'App'].flatMap((name) => [`src/${name}.tsx`, `src/${name}.jsx`])];
const isPackage = (dir) => fs.existsSync(path.join(dir, 'package.json'));
const CODE_DEPTH = 5;
const IS_CODE = /\.(?:[cm]?[jt]sx?|astro|mdx|vue|svelte)$/i;
const holdsCode = (dir, depth = CODE_DEPTH) => {
  try {
    return !isPackage(dir) && (fs.readdirSync(dir).some((name) => IS_CODE.test(name)) || (depth > 1 && !foldersIn(dir).some(isPackage) && foldersIn(dir).some((inside) => holdsCode(inside, depth - 1))));
  } catch {
    return false;
  }
};
const buildsAnApp = (dir) => {
  const { dependencies, devDependencies } = jsonIn(path.join(dir, 'package.json'));
  const lists = (names) => names.some((name) => name in { ...dependencies, ...devDependencies });
  if (lists(APP_TOOLS) && ['src', 'app', 'pages'].some((name) => holdsCode(path.join(dir, name)))) return true;
  return lists([...APP_TOOLS, ...BUNDLERS]) && PAGES.some((file) => fs.existsSync(path.join(dir, file)));
};
export function frontendHome(root) {
  const at = path.resolve(root);
  if (path.basename(at) !== DS_DIR) return null;
  if (jsonIn(path.join(at, 'app', 'config.json')).package) return frontendFolders(root)[0] ?? null;
  const app = path.dirname(at);
  if (usesReact(app) && (hasBundler(app) || !hasWorkspaces(app) || buildsAnApp(app))) return null;
  const near = foldersIn(app);
  const found = [...near, ...near.flatMap(foldersIn)].filter((dir) => hasBundler(dir) && usesReact(dir));
  return found.length === 1 ? found[0] : null;
}

const FRONTENDS_MS = 1000;
const frontends = new Map();
function frontendModules(root) {
  const had = frontends.get(root);
  if (had && Date.now() - had.at < FRONTENDS_MS) return had.dirs;
  const dirs = frontendFolders(root).map((dir) => path.join(dir, 'node_modules'));
  frontends.set(root, { at: Date.now(), dirs });
  return dirs;
}

export function workspaceModuleDirs(root) {
  const flipbook = new Set(nodeModulesDirs(PROJECT).map(norm));
  return [...new Set([...nodeModulesDirs(path.resolve(root)), ...frontendModules(root)])].filter((dir) => !flipbook.has(norm(dir)));
}

const listings = new Map();
const exactName = (at) => {
  const dir = path.dirname(at);
  const name = path.basename(at);
  if (listings.get(dir)?.has(name)) return true;
  try {
    const names = new Set(fs.readdirSync(dir));
    if (listings.size > 500) listings.clear();
    listings.set(dir, names);
    return names.has(name);
  } catch {
    return false;
  }
};

function workspacePackageDir(name, root) {
  for (const dir of workspaceModuleDirs(root)) {
    const at = path.join(dir, ...name.split('/'));
    if (fs.existsSync(path.join(at, 'package.json')) && exactName(at) && (!name.startsWith('@') || exactName(path.dirname(at)))) return at;
  }
  return null;
}

let looked = null;
export function sharingLookups(fn) {
  if (looked) return fn();
  looked = new Map();
  try {
    return fn();
  } finally {
    looked = null;
  }
}

export function installedPackage(spec, root = getRoot()) {
  if (!looked) return findPackage(spec, root);
  const key = `${root}\n${spec}`;
  if (!looked.has(key)) looked.set(key, findPackage(spec, root));
  return looked.get(key);
}

function findPackage(spec, root) {
  if (!isBare(spec)) return null;
  const name = packageNameOfSpec(spec);
  const own = root ? workspacePackageDir(name, root) : null;
  if (own) return { name, dir: own, from: 'workspace' };
  if (FLIPBOOK_SHIPS.includes(name)) {
    const dir = packageDir(name, PROJECT);
    if (dir) return { name, dir, from: 'flipbook' };
  }
  return null;
}

export const isInstalled = (spec, root) => installedPackage(spec, root) !== null;

export function linkedPackageRoot(spec, root) {
  const at = installedPackage(spec, root);
  if (!at || at.from !== 'workspace') return null;
  try {
    return fs.lstatSync(at.dir).isSymbolicLink() || fs.realpathSync.native(at.dir) !== at.dir ? fs.realpathSync.native(at.dir) : null;
  } catch {
    return null;
  }
}

export function packageRootOf(file) {
  const parts = path.resolve(file).split(path.sep);
  const at = parts.lastIndexOf('node_modules');
  if (at < 0 || at + 1 >= parts.length) return null;
  const take = parts[at + 1].startsWith('@') ? 3 : 2;
  if (at + take > parts.length) return null;
  return parts.slice(0, at + take).join(path.sep);
}

const LOOSE = /(?:^|[\s;])(?:import|export)\s+(type\s+)?(?:[\w$*{}\s,]+?\s+from\s+)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

const specifiers = new Map();
const MAX_KEPT_CODE = 16_000_000;
const MAX_KEPT_FILE = 200_000;
let keptCode = 0;

export function moduleSpecifiers(code, file = 'design.tsx') {
  const text = String(code);
  const type = /(?:\.d)?\.[cm]?[jt]sx?$/.exec(file)?.[0] ?? '.tsx';
  const key = `${type}\n${text}`;
  const hit = specifiers.get(key);
  if (hit) return hit;
  const found = Object.freeze(readSpecifiers(text, `design${type}`).map((s) => Object.freeze(s)));
  if (key.length > MAX_KEPT_FILE) return found;
  specifiers.set(key, found);
  keptCode += key.length;
  for (const oldest of specifiers.keys()) {
    if (keptCode <= MAX_KEPT_CODE) break;
    specifiers.delete(oldest);
    keptCode -= oldest.length;
  }
  return found;
}

const MAY_REQUIRE = /require|\\u/;

function readSpecifiers(text, file) {
  const out = [];
  let parsed = null;
  try {
    parsed = parseSync(file, text);
  } catch {
    parsed = null;
  }
  if (!parsed?.module || parsed.errors?.some((e) => e.severity === 'Error')) {
    for (const m of text.matchAll(LOOSE)) out.push({ spec: m[2] ?? m[3], typeOnly: Boolean(m[1]) });
    return out;
  }
  for (const i of parsed.module.staticImports) out.push({ spec: i.moduleRequest.value, typeOnly: i.entries.length > 0 && i.entries.every((e) => e.isType) });
  for (const e of parsed.module.staticExports) {
    const from = e.entries.filter((x) => x.moduleRequest);
    if (from.length) out.push({ spec: from[0].moduleRequest.value, typeOnly: from.every((x) => x.isType) });
  }
  for (const d of parsed.module.dynamicImports) {
    const raw = text.slice(d.moduleRequest.start, d.moduleRequest.end).trim();
    const m = /^(["'`])([^"'`$\\]*)\1$/.exec(raw);
    if (m) out.push({ spec: m[2], typeOnly: false, dynamic: true });
  }
  if (MAY_REQUIRE.test(text)) for (const spec of requiredIn(parsed.program)) out.push({ spec, typeOnly: false });
  return out;
}

function requiredIn(program) {
  const found = [];
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const n of node) visit(n);
      return;
    }
    if (node.type === 'CallExpression' && node.callee?.type === 'Identifier' && node.callee.name === 'require' && node.arguments?.length === 1) {
      const arg = node.arguments[0];
      if (arg.type === 'Literal' && typeof arg.value === 'string') found.push(arg.value);
      else if (arg.type === 'TemplateLiteral' && arg.expressions.length === 0) found.push(arg.quasis[0].value.cooked);
    }
    if (node.type === 'TSExternalModuleReference' && node.expression?.type === 'Literal') found.push(node.expression.value);
    for (const k in node) if (k !== 'parent' && node[k] && typeof node[k] === 'object') visit(node[k]);
  };
  visit(program);
  return found;
}

export function packageNames(codes) {
  const names = new Set();
  for (const code of codes) {
    for (const { spec, typeOnly } of moduleSpecifiers(code)) {
      if (!typeOnly && isBare(spec) && !FLIPBOOK_SHIPS.includes(packageNameOfSpec(spec))) names.add(packageNameOfSpec(spec));
    }
  }
  return [...names].sort();
}

const versions = new Map();

function versionAt(dir) {
  const file = path.join(dir, 'package.json');
  let stamp;
  try {
    const s = fs.statSync(file);
    stamp = `${s.mtimeMs}:${s.size}`;
  } catch {
    return '?';
  }
  const hit = versions.get(file);
  if (hit && hit.stamp === stamp) return hit.version;
  let version = '?';
  try {
    version = String(JSON.parse(fs.readFileSync(file, 'utf8')).version ?? '?');
  } catch {
    version = '?';
  }
  if (versions.size > 2000) versions.clear();
  versions.set(file, { stamp, version });
  return version;
}

export function packageVersions(codes, root = getRoot()) {
  return packageNames(codes).map((name) => {
    const at = installedPackage(name, root);
    return `${name}@${at ? versionAt(at.dir) : '-'}`;
  });
}
