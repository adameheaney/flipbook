import fs from 'node:fs';
import path from 'node:path';
import { ITEM_KINDS, dirOf } from '../kinds.js';
import { DATA_DIR, EARLIER_DATA_DIR, configDir } from '../brand.js';
import { PROJECT } from '../packagePaths.js';
import { staysIn, samePath, within } from '../paths.js';
import { clearParts, partsFolder, writeWhole } from '../writeWhole.js';

export const DEFAULT_ROOT = path.resolve(PROJECT, process.env.FLIPBOOK_WORKSPACE || 'workspace');
export const DS_DIR = DATA_DIR;
const STARTER_DIR = path.join(PROJECT, 'server', 'starter');
const SAMPLE_DIR = path.join(PROJECT, 'server', 'sample');
const CONFIG_FILE = path.join(configDir(), 'config.json');
const MAX_RECENT = 8;

let current = { root: DEFAULT_ROOT, repo: null };
let missing = null;
export const missingWorkspace = () => missing;
export const getRoot = () => current.root;
export const repoRoot = () => current.repo;

const isEmptyDir = (dir) => {
  try {
    return fs.readdirSync(dir).length === 0;
  } catch {
    return false;
  }
};

export const dataRootFor = (repo) => path.join(repo, DS_DIR);

const earlierRoot = (repo) => path.join(repo, EARLIER_DATA_DIR);
const hasTokens = (root) => fs.existsSync(path.join(root, 'tokens.json'));
const isNew = (root) => !fs.existsSync(root) || isEmptyDir(root);
const comesFromEarlier = (repo) => !hasTokens(dataRootFor(repo)) && hasTokens(earlierRoot(repo));

export const hasDataRoot = (repo) => hasTokens(dataRootFor(repo)) || comesFromEarlier(repo);

export const readableRootFor = (repo) => (comesFromEarlier(repo) ? earlierRoot(repo) : dataRootFor(repo));

export function setWorkspace(repo, root = repo ? dataRootFor(repo) : DEFAULT_ROOT) {
  current = repo ? { root, repo } : { root: DEFAULT_ROOT, repo: null };
}

export const isDirectory = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};

const agentChoice = ({ agent, models }) => ({
  ...(typeof agent === 'string' ? { agent } : {}),
  models: Object.fromEntries(Object.entries(models && typeof models === 'object' ? models : {}).filter(([, m]) => typeof m === 'string')),
});

export function readConfig() {
  let c = {};
  try {
    c = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
  }
  return {
    current: typeof c.current === 'string' ? c.current : null,
    recent: Array.isArray(c.recent) ? c.recent.filter((p) => typeof p === 'string').slice(0, MAX_RECENT) : [],
    ...(c.designGuide === false ? { designGuide: false } : {}),
    ...(c.backgroundChecks === false ? { backgroundChecks: false } : {}),
    ...(c.comments && typeof c.comments === 'object' ? { comments: agentChoice(c.comments) } : {}),
    ...(c.sync && typeof c.sync === 'object' ? { sync: agentChoice(c.sync) } : {}),
  };
}

export function saveConfig(config) {
  writeWhole(CONFIG_FILE, JSON.stringify(config, null, 2) + '\n');
}

export function rememberWorkspace(repo, { listed = true } = {}) {
  const config = readConfig();
  const recent = repo && listed ? [repo, ...config.recent.filter((p) => !samePath(p, repo))].slice(0, MAX_RECENT) : config.recent;
  saveConfig({ ...config, current: repo, recent });
  missing = null;
}

const isSample = (root, connected) => !connected && path.relative(DEFAULT_ROOT, root) === '';
export const sampleTemp = (root) => `${root}.sample-new`;

function renameDir(from, to) {
  for (let tries = 0; ; tries++) {
    try {
      return fs.renameSync(from, to);
    } catch (e) {
      if (tries >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

function seedSample(root) {
  const temp = sampleTemp(root);
  fs.rmSync(temp, { recursive: true, force: true });
  fs.cpSync(SAMPLE_DIR, temp, { recursive: true });
  try {
    if (fs.existsSync(root)) fs.rmdirSync(root);
  } catch {
    const names = fs.readdirSync(temp).sort((x, y) => Number(x === 'tokens.json') - Number(y === 'tokens.json'));
    for (const name of names) renameDir(path.join(temp, name), path.join(root, name));
    fs.rmSync(temp, { recursive: true, force: true });
    return;
  }
  renameDir(temp, root);
}

function copyLink(link, from, temp, root) {
  const to = fs.readlinkSync(link);
  const folder = isDirectory(link);
  if (!folder && !fs.existsSync(link)) return;
  const target = path.resolve(path.dirname(link), to);
  const moved = within(from, target) ? path.join(root, path.relative(from, target)) : target;
  const keep = !path.isAbsolute(to) && !(folder && process.platform === 'win32');
  fs.symlinkSync(keep ? to : moved, path.join(temp, path.relative(from, link)), folder ? 'junction' : 'file');
}

function addMissing(from, to) {
  const names = fs.readdirSync(from).sort((x, y) => Number(x === 'tokens.json') - Number(y === 'tokens.json'));
  for (const name of names) {
    const [source, dest] = [path.join(from, name), path.join(to, name)];
    if (!fs.existsSync(dest)) renameDir(source, dest);
    else if (fs.lstatSync(source).isDirectory() && fs.lstatSync(dest).isDirectory()) addMissing(source, dest);
  }
}

function copyEarlier(root) {
  const from = fs.realpathSync(path.join(path.dirname(root), EARLIER_DATA_DIR));
  const temp = `${root}.copying`;
  const left = [path.join(from, 'versions', '.view'), path.join(from, 'node_modules')];
  const links = [];
  const filter = (file) => {
    if (left.includes(file)) return false;
    if (!fs.lstatSync(file).isSymbolicLink()) return true;
    links.push(file);
    return false;
  };
  fs.rmSync(temp, { recursive: true, force: true });
  try {
    fs.cpSync(from, temp, { recursive: true, filter });
    for (const link of links) copyLink(link, from, temp, root);
    if (fs.existsSync(root)) addMissing(temp, root);
    else renameDir(temp, root);
    fs.rmSync(temp, { recursive: true, force: true });
  } catch (e) {
    fs.rmSync(temp, { recursive: true, force: true });
    throw e;
  }
}

export function prepareRoot(root, { connected }) {
  if (connected && path.basename(root) === DS_DIR && comesFromEarlier(path.dirname(root))) copyEarlier(root);
  const created = isNew(root);
  if (isSample(root, connected)) {
    if (created && process.env.FLIPBOOK_SAMPLE !== 'empty') seedSample(root);
    else fs.rmSync(sampleTemp(root), { recursive: true, force: true });
  }
  fs.mkdirSync(root, { recursive: true });
  const fresh = !fs.existsSync(path.join(root, 'tokens.json'));
  if (created && !fs.existsSync(path.join(root, 'standards.json'))) fs.copyFileSync(path.join(STARTER_DIR, 'standards.json'), path.join(root, 'standards.json'));
  for (const d of [...ITEM_KINDS.map(dirOf), 'runs']) fs.mkdirSync(path.join(root, d), { recursive: true });
  if (staysIn(root, partsFolder(root))) fs.mkdirSync(partsFolder(root), { recursive: true });
  clearParts(root);
  if (connected && fresh && !fs.existsSync(path.join(root, '.gitignore'))) fs.writeFileSync(path.join(root, '.gitignore'), 'runs/\nnode_modules/\n');
  if (fresh) fs.writeFileSync(path.join(root, 'tokens.json'), '{}\n');
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

{
  const saved = readConfig().current;
  if (saved && path.isAbsolute(saved)) {
    if (isDirectory(saved)) setWorkspace(saved);
    else missing = saved;
  }
}
