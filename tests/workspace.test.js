import { TMP, ROOT, CONFIG_DIR, FLIPBOOK_DIR, resetRoot } from './setup.js';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as S from '../server/store.js';
import * as W from '../server/workspace.js';

const status = (code) => (e) => e instanceof S.HttpError && e.status === code;

describe('listFolders', () => {
  const dir = path.join(TMP, 'browse');
  before(() => {
    for (const d of ['beta', 'Alpha', 'item10', 'item2', '.hidden', '$Recycle', 'node_modules', 'repo/.git', 'connected/.flipbook']) fs.mkdirSync(path.join(dir, d), { recursive: true });
    fs.writeFileSync(path.join(dir, 'file.txt'), 'x');
    fs.writeFileSync(path.join(dir, 'connected', '.flipbook', 'tokens.json'), '{}');
  });

  test('with no path: the starting points, home first', () => {
    const out = W.listFolders('');
    assert.equal(out.path, '');
    assert.equal(out.parent, null);
    assert.deepEqual(out.places[0], { name: 'Home', path: os.homedir(), kind: 'home' });
    assert.ok(out.places.some((p) => p.kind === 'drive'));
  });

  test('lists subfolders only, hiding dot, $ and node_modules folders, sorted by name with numbers in order', () => {
    const out = W.listFolders(dir);
    assert.deepEqual(out.folders.map((f) => f.name), ['Alpha', 'beta', 'connected', 'item2', 'item10', 'repo']);
    assert.equal(out.folders[0].path, path.join(dir, 'Alpha'));
    assert.equal(out.parent, TMP);
    assert.equal(out.name, 'browse');
    assert.equal(out.isRepo, false);
  });

  test('says whether a folder is a git repository and whether Flipbook is already set up in it', () => {
    assert.equal(W.listFolders(path.join(dir, 'repo')).isRepo, true);
    assert.equal(W.listFolders(path.join(dir, 'connected')).hasFlipbook, true);
    assert.equal(W.listFolders(path.join(dir, 'repo')).hasFlipbook, false);
  });

  test('at a drive or file system root the parent is the list of starting points', () => {
    assert.equal(W.listFolders(path.parse(TMP).root).parent, '');
  });

  test('refuses relative paths, missing folders and files', () => {
    assert.throws(() => W.listFolders('browse'), status(400));
    assert.throws(() => W.listFolders(path.join(dir, 'missing')), status(404));
    assert.throws(() => W.listFolders(path.join(dir, 'file.txt')), status(404));
  });
});

describe('openWorkspace', () => {
  const repo = path.join(TMP, 'my repo');
  const seen = [];
  let off;
  before(() => {
    resetRoot();
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
    off = W.onWorkspaceChange((root) => seen.push(root));
  });
  after(() => {
    off();
    W.openWorkspace(null);
  });

  test('refuses anything that is not the full path of an existing folder', () => {
    assert.throws(() => W.openWorkspace(''), status(400));
    assert.throws(() => W.openWorkspace(42), status(400));
    assert.throws(() => W.openWorkspace('relative/folder'), status(400));
    assert.throws(() => W.openWorkspace(path.join(TMP, 'nope')), /There is no folder/);
    fs.writeFileSync(path.join(TMP, 'a-file'), 'x');
    assert.throws(() => W.openWorkspace(path.join(TMP, 'a-file')), /is a file, not a folder/);
    if (process.platform === 'win32') assert.throws(() => W.openWorkspace('\\no-drive\\folder'), status(400));
    assert.equal(S.getRoot(), ROOT, 'a refused switch changes nothing');
  });

  test('refuses to switch while something is generating', () => {
    S.saveRun({ id: 'busy', kind: 'component', name: 'Chip', createdAt: 'x', variants: [{ id: 'a', status: 'generating' }] });
    assert.throws(() => W.openWorkspace(repo), status(409));
    fs.rmSync(path.join(ROOT, 'runs', 'busy'), { recursive: true });
  });

  test('opens a folder (quoted, as pasted from Explorer): sets up .flipbook/, remembers it, tells listeners', () => {
    const info = W.openWorkspace(`"${repo}"`);
    const root = path.join(repo, S.DS_DIR);
    assert.equal(S.getRoot(), root);
    assert.equal(S.repoRoot(), repo);
    for (const f of ['tokens.json', 'standards.json', 'tokens.css', 'tokens.ts', 'components', 'pages', 'runs']) assert.ok(fs.existsSync(path.join(root, f)), f);
    assert.equal(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), 'runs/\nnode_modules/\n');
    assert.equal(fs.readFileSync(path.join(root, 'tokens.json'), 'utf8'), '{}\n');
    assert.deepEqual(fs.readFileSync(path.join(root, 'standards.json')), fs.readFileSync(path.join(FLIPBOOK_DIR, 'server', 'starter', 'standards.json')));
    assert.deepEqual(seen.at(-1), root);
    assert.deepEqual(info.current, { path: repo, name: 'my repo', isDefault: false, root, hasRepo: true, base: W.moduleBase(root) });
    assert.deepEqual(info.recent, [{ path: repo, name: 'my repo', exists: true }]);
    const config = JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, 'config.json'), 'utf8'));
    assert.deepEqual(config, { current: repo, recent: [repo] });
  });

  test('keeps existing tokens and rules in a folder that already has them', () => {
    const root = path.join(repo, S.DS_DIR);
    fs.writeFileSync(path.join(root, 'tokens.json'), JSON.stringify({ a: { $value: '1px' } }));
    W.openWorkspace(null);
    W.openWorkspace(repo);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'tokens.json'), 'utf8')), { a: { $value: '1px' } });
    assert.match(fs.readFileSync(path.join(root, 'tokens.css'), 'utf8'), /--a: 1px;/);
  });

  test('null, or the sample folder itself, goes back to the sample workspace and keeps the recent list', () => {
    W.openWorkspace(null);
    assert.equal(S.getRoot(), ROOT);
    assert.equal(W.workspaceInfo().current.isDefault, true);
    W.openWorkspace(repo);
    W.openWorkspace(ROOT);
    assert.equal(S.repoRoot(), null);
    assert.equal(S.getRoot(), ROOT);
    assert.deepEqual(S.readConfig(), { current: null, recent: [repo] });
  });

  test('refuses the folder that holds the settings', () => {
    const home = path.join(TMP, 'home');
    fs.mkdirSync(home, { recursive: true });
    process.env.FLIPBOOK_CONFIG_DIR = path.join(home, S.DS_DIR);
    try {
      assert.throws(() => W.openWorkspace(home), status(400));
    } finally {
      process.env.FLIPBOOK_CONFIG_DIR = CONFIG_DIR;
    }
  });

  test('leaves a design-system folder of the repository alone', () => {
    const own = path.join(TMP, 'own repo');
    fs.mkdirSync(path.join(own, 'design-system'), { recursive: true });
    fs.writeFileSync(path.join(own, 'design-system', 'Button.tsx'), 'export {}');
    fs.writeFileSync(path.join(own, 'design-system', 'tokens.json'), '{}');
    fs.writeFileSync(path.join(own, 'design-system', 'standards.json'), '[]');
    assert.equal(S.hasDataRoot(own), false);
    W.openWorkspace(own);
    assert.equal(S.getRoot(), path.join(own, S.DS_DIR));
    assert.ok(fs.existsSync(path.join(own, 'design-system', 'Button.tsx')));
    assert.ok(fs.existsSync(path.join(own, 'design-system', 'tokens.json')));
    W.openWorkspace(null);
  });
});

describe('moduleBase', () => {
  test('a root inside the Flipbook folder is a plain path', () => {
    assert.equal(W.moduleBase(path.join(FLIPBOOK_DIR, 'workspace')), '/workspace');
  });
  test('a root outside it is an encoded /@fs/ URL', () => {
    const base = W.moduleBase(path.join(TMP, 'my repo#1', '.flipbook'));
    assert.match(base, /^\/@fs\//);
    assert.ok(base.endsWith('/my%20repo%231/.flipbook'), base);
  });
});

describe('recent folders', () => {
  test('a folder can be taken off the list, but not the open one', () => {
    const one = fs.mkdtempSync(path.join(path.dirname(ROOT), 'one-'));
    const two = fs.mkdtempSync(path.join(path.dirname(ROOT), 'two-'));
    W.openWorkspace(one);
    W.openWorkspace(two);
    assert.deepEqual(S.readConfig().recent.slice(0, 2), [path.resolve(two), path.resolve(one)]);
    const info = W.forgetWorkspace(one);
    const left = info.recent.map((r) => r.path);
    assert.ok(left.includes(path.resolve(two)) && !left.includes(path.resolve(one)));
    assert.ok(fs.existsSync(path.join(one, '.flipbook', 'tokens.json')), 'the folder itself is untouched');
    assert.throws(() => W.forgetWorkspace(two), (e) => e.status === 400);
    assert.ok(fs.existsSync(CONFIG_DIR));
    W.openWorkspace(null);
  });
});
