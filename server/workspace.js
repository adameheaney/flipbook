import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as S from './store.js';
import { configDir } from './brand.js';
import { openSystem, systemsDir } from './systems/folder.js';
import { PROJECT } from './packagePaths.js';
import { realPath, samePath, staysIn } from './paths.js';
import { repoGlance } from './scan/repoOverview.js';
import { folderSlug } from './folderSlug.js';

export const SAMPLE_NAME = 'Sample workspace';
const MAX_FOLDERS = 2000;
const MAX_NAME = 100;
const MAX_ABOUT = 10000;
const NOT_A_NAME = /^(the )?product( description)?$/i;
const listeners = new Set();

export function onWorkspaceChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const folderName = (p) => path.basename(p) || p;
const productFile = (repo) => path.join(S.readableRootFor(repo), 'product.md');

export function productTitle(text) {
  const title = /^\uFEFF?\s*#[ \t]+(\S[^\r\n]*)/.exec(String(text ?? ''))?.[1].trim() ?? '';
  return NOT_A_NAME.test(title) ? '' : title;
}

const nameOf = (repo) => productTitle(S.readText(productFile(repo))) || folderName(repo);
const hasGit = (p) => fs.existsSync(path.join(p, '.git'));

export function moduleBase(root = S.getRoot()) {
  const rel = path.relative(PROJECT, root);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return '/' + rel.split(path.sep).join('/');
  const posix = root.split(path.sep).join('/');
  return encodeURI(`/@fs/${posix.replace(/^\//, '')}`).replace(/#/g, '%23').replace(/\?/g, '%3F');
}

export function workspaceInfo() {
  const repo = S.repoRoot();
  const missing = S.missingWorkspace();
  const saved = openSystem();
  return {
    current: {
      path: repo,
      name: productTitle(S.getProduct()) || (repo ? folderName(repo) : SAMPLE_NAME),
      isDefault: !repo,
      root: S.getRoot(),
      hasRepo: repo ? hasGit(repo) : false,
      base: moduleBase(),
      ...(saved ? { saved } : {}),
      ...(S.isDirectory(repo ?? S.getRoot()) ? {} : { gone: true }),
    },
    recent: S.readConfig().recent.filter((p) => !staysIn(systemsDir(), p)).map((p) => ({ path: p, name: nameOf(p), exists: S.isDirectory(p) })),
    missing: missing ? { path: missing, name: folderName(missing) } : null,
  };
}

function fullPath(input, ask) {
  if (typeof input !== 'string' || !input.trim()) throw new S.HttpError(400, ask);
  const raw = input.trim().replace(/^"(.*)"$/, '$1');
  if (!path.isAbsolute(raw) || (process.platform === 'win32' && !/^([a-zA-Z]:[\\/]|\\\\)/.test(raw))) {
    throw new S.HttpError(400, `"${raw}" is not a full path. Use one that starts at a drive or the file system root, such as ${process.platform === 'win32' ? 'C:\\Users\\you\\project' : '/home/you/project'}.`);
  }
  return path.resolve(raw);
}

function mustBeFolder(dir) {
  if (!fs.existsSync(dir)) throw new S.HttpError(400, `There is no folder at ${dir}.`);
  if (!S.isDirectory(dir)) throw new S.HttpError(400, `${dir} is a file, not a folder.`);
}

function refuseWhileWriting() {
  if (S.isGenerating()) throw new S.HttpError(409, 'A round is still being written in this workspace. Let your agent finish it, or dismiss it, then switch.');
}

function tellListeners() {
  for (const fn of listeners) {
    try {
      fn(S.getRoot());
    } catch {
    }
  }
}

export function openWorkspace(input) {
  let repo = null;
  if (input !== null && input !== undefined) {
    repo = fullPath(input, 'Give the full path of a folder, or null for the sample workspace.');
    mustBeFolder(repo);
    if (path.relative(S.DEFAULT_ROOT, repo) === '') repo = null;
    else if (path.relative(configDir(), path.join(repo, S.DS_DIR)) === '') throw new S.HttpError(400, `Flipbook keeps its own settings in ${configDir()}, so it cannot keep a design system there too. Open a project folder inside ${repo} instead.`);
  }
  const same = key(repo) === key(S.repoRoot());
  if (!same) refuseWhileWriting();
  if (!same) {
    const root = repo ? S.dataRootFor(repo) : S.DEFAULT_ROOT;
    try {
      S.prepareRoot(root, { connected: Boolean(repo) });
    } catch (e) {
      throw new S.HttpError(400, `Flipbook could not set up ${root}: ${e.message}`);
    }
    S.setWorkspace(repo, root);
    S.init();
    tellListeners();
  }
  S.rememberWorkspace(repo, { listed: !openSystem() });
  return workspaceInfo();
}

const key = (p) => (p && process.platform === 'win32' ? p.toLowerCase() : p);

export function defaultParent() {
  const latest = S.readConfig().recent.find((p) => !staysIn(systemsDir(), p));
  const parent = latest ? path.dirname(latest) : '';
  return parent && S.isDirectory(parent) ? parent : os.homedir();
}

function makeEmptyFolder(dir) {
  try {
    fs.mkdirSync(dir);
    return true;
  } catch (e) {
    if (e.code !== 'EEXIST') throw new S.HttpError(400, `Flipbook could not make ${dir} (${e.code || e.message}). Pick another place.`);
  }
  let names = null;
  try {
    names = fs.readdirSync(dir);
  } catch {
  }
  if (!names || names.length) throw new S.HttpError(409, `${dir} already exists and is not empty. Use another name, or open that folder instead.`);
  return false;
}

export function createWorkspace({ parent, name, about } = {}) {
  const title = typeof name === 'string' ? name.replace(/[\s\p{Cc}]+/gu, ' ').trim() : '';
  if (!title) throw new S.HttpError(400, 'Give the product a name.');
  if (title.length > MAX_NAME) throw new S.HttpError(400, `That name is too long. Use at most ${MAX_NAME} characters.`);
  const words = typeof about === 'string' ? about.trim() : '';
  if (words.length > MAX_ABOUT) throw new S.HttpError(400, `That is too long to start with. Use at most ${MAX_ABOUT} characters, and add the rest to product.md later.`);
  const place = fullPath(parent, 'Give the full path of the folder to make the product in.');
  mustBeFolder(place);
  if (staysIn(systemsDir(), place)) throw new S.HttpError(400, 'Flipbook keeps your saved design systems there. Pick another place for this product.');
  refuseWhileWriting();
  const dir = path.join(place, folderSlug(title));
  const before = { repo: S.repoRoot(), root: S.getRoot() };
  const made = makeEmptyFolder(dir);
  try {
    S.prepareRoot(S.dataRootFor(dir), { connected: true });
    fs.writeFileSync(productFile(dir), words ? `# ${title}\n\n## What it is\n\n${words}\n` : `# ${title}\n`);
    return openWorkspace(dir);
  } catch (e) {
    if (S.getRoot() !== before.root) {
      S.setWorkspace(before.repo, before.root);
      tellListeners();
    }
    fs.rmSync(made ? dir : S.dataRootFor(dir), { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    S.forgetTree(dir);
    if (e instanceof S.HttpError) throw e;
    throw new S.HttpError(500, `Flipbook could not set up ${dir}: ${e.message}`);
  }
}

const holds = (dir, inner) => {
  const rel = path.relative(dir, inner);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
};

export function checkFolder(input) {
  const dir = fullPath(input, 'Give the full path of a folder to check.');
  const base = { path: dir, name: folderName(dir), exists: false, isFlipbook: false, repoLike: false, componentCount: 0, components: [], tooBig: false };
  if (!fs.existsSync(dir)) return base;
  mustBeFolder(dir);
  const real = realPath(dir) ?? dir;
  if (path.dirname(real) === real) throw new S.HttpError(400, `${dir} is a whole drive. Pick a project folder inside it.`);
  if (holds(real, realPath(os.homedir()) ?? os.homedir())) throw new S.HttpError(400, `${dir} holds your whole home folder. Pick a project folder inside it.`);
  if (samePath(dir, S.DEFAULT_ROOT)) return { ...base, name: productTitle(S.readText(path.join(dir, 'product.md'))) || SAMPLE_NAME, exists: true, isFlipbook: true };
  return { ...base, name: nameOf(dir), exists: true, isFlipbook: S.hasDataRoot(dir), ...repoGlance(dir) };
}

export function forgetWorkspace(input) {
  if (typeof input !== 'string' || !input.trim()) throw new S.HttpError(400, 'Give the path of a recent folder.');
  if (key(input) === key(S.repoRoot())) throw new S.HttpError(400, 'That folder is open. Switch to another one first.');
  if (!S.repoRoot() && key(input) === key(S.missingWorkspace())) S.rememberWorkspace(null);
  const config = S.readConfig();
  S.saveConfig({ ...config, recent: config.recent.filter((p) => key(p) !== key(input)) });
  return workspaceInfo();
}

function startingPoints() {
  const places = [{ name: 'Home', path: os.homedir(), kind: 'home' }];
  if (process.platform === 'win32') {
    for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
      const drive = `${letter}:\\`;
      if (S.isDirectory(drive)) places.push({ name: `${letter}:`, path: drive, kind: 'drive' });
    }
  } else {
    places.push({ name: 'Computer', path: '/', kind: 'drive' });
  }
  return places;
}

export function listFolders(input) {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw) return { path: '', name: 'Computer', parent: null, folders: [], places: startingPoints(), isRepo: false, hasFlipbook: false, dataDir: S.DS_DIR };
  if (!path.isAbsolute(raw)) throw new S.HttpError(400, `"${raw}" is not a full path.`);
  const dir = path.resolve(raw);
  if (!S.isDirectory(dir)) throw new S.HttpError(404, `There is no folder at ${dir}.`);
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    throw new S.HttpError(403, `Flipbook cannot read ${dir}.`);
  }
  const folders = entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('$') && e.name !== 'node_modules' && e.name !== 'System Volume Information')
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }))
    .slice(0, MAX_FOLDERS)
    .map((name) => ({ name, path: path.join(dir, name) }));
  const up = path.dirname(dir);
  return {
    path: dir,
    name: folderName(dir),
    parent: up === dir ? '' : up,
    folders,
    places: [],
    isRepo: hasGit(dir),
    hasFlipbook: S.hasDataRoot(dir),
    dataDir: S.DS_DIR,
  };
}
