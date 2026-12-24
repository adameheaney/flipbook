import { TMP, ROOT, CONFIG_DIR, resetRoot } from './setup.js';
import { test, describe, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as S from '../server/store.js';
import * as W from '../server/workspace.js';
import { folderSlug } from '../server/folderSlug.js';
import { repoGlance, repoOverview } from '../server/scan/repoOverview.js';

const status = (code) => (e) => e instanceof S.HttpError && e.status === code;
const parent = path.join(TMP, 'products');

before(() => {
  resetRoot();
  fs.mkdirSync(parent);
});
afterEach(() => W.openWorkspace(null));

test('a name becomes a folder name every system takes', () => {
  const cases = {
    'Night Market': 'night-market',
    '  Café / Bar: "Zoë"?  ': 'cafe-bar-zoe',
    'Trailing dots...': 'trailing-dots',
    '../../up': 'up',
    CON: 'con-product',
    'com1.': 'com1-product',
    'LPT¹': 'lpt1-product',
    '夜市': '夜市',
    'Ночной рынок': 'ночной-рынок',
    'Йога': 'йога',
    'रात बाज़ार': 'रात-बाज़ार'.normalize('NFKD').normalize('NFC'),
    '☕️': 'new-product',
    '...': 'new-product',
  };
  for (const [name, folder] of Object.entries(cases)) assert.equal(folderSlug(name), folder, name);
  assert.equal([...folderSlug('a'.repeat(100))].length, 60);
  assert.equal(folderSlug(`${'a'.repeat(59)} b`), 'a'.repeat(59));
});

test('the title is the first line of product.md, when it is a level-one heading that names something', () => {
  assert.equal(W.productTitle('# Night Market\n\n## Audience\n'), 'Night Market');
  assert.equal(W.productTitle('\uFEFF\r\n# C#\r\n'), 'C#');
  for (const text of ['', null, '## Audience\n', 'Intro\n\n# Late\n', '#tag\n', '# \nNext', '# Product description\n', '# Product\n']) assert.equal(W.productTitle(text), '', String(text));
});

describe('createWorkspace', () => {
  test('makes the folder, writes the title and opens it', () => {
    const info = W.createWorkspace({ parent, name: ' Night\n Market ' });
    const dir = path.join(parent, 'night-market');
    assert.equal(info.current.path, dir);
    assert.equal(info.current.name, 'Night Market');
    assert.equal(info.recent[0].name, 'Night Market');
    assert.equal(S.repoRoot(), dir);
    assert.equal(S.getProduct(), '# Night Market\n');
    for (const f of ['standards.json', 'tokens.json', 'tokens.css', '.gitignore']) assert.ok(fs.existsSync(path.join(S.getRoot(), f)), f);
    assert.equal(S.readConfig().current, dir);
    assert.equal(W.defaultParent(), parent);
  });

  test('puts the words about it under What it is, and refuses a whole book', () => {
    W.createWorkspace({ parent, name: 'Told', about: '  A blog.\n\nFor readers. \n' });
    assert.equal(S.getProduct(), '# Told\n\n## What it is\n\nA blog.\n\nFor readers.\n');
    assert.throws(() => W.createWorkspace({ parent, name: 'Book', about: 'x'.repeat(10001) }), status(400));
    assert.equal(fs.existsSync(path.join(parent, 'book')), false);
  });

  test('an empty folder is used; one with something in it, or a file, is refused and left alone', () => {
    const empty = path.join(parent, 'empty-one');
    fs.mkdirSync(empty);
    assert.equal(W.createWorkspace({ parent, name: 'Empty one' }).current.path, empty);
    W.openWorkspace(null);
    assert.throws(() => W.createWorkspace({ parent, name: 'Empty one' }), status(409));
    fs.writeFileSync(path.join(parent, 'taken'), 'mine');
    assert.throws(() => W.createWorkspace({ parent, name: 'Taken' }), status(409));
    assert.equal(fs.readFileSync(path.join(parent, 'taken'), 'utf8'), 'mine');
    assert.equal(S.getRoot(), ROOT);
  });

  test('refuses a missing name, a long one and a parent that is not a folder', () => {
    for (const name of [undefined, 3, ' \n ', 'x'.repeat(101)]) assert.throws(() => W.createWorkspace({ parent, name }), status(400));
    for (const bad of [undefined, 'relative', path.join(TMP, 'nowhere')]) assert.throws(() => W.createWorkspace({ parent: bad, name: 'Nope' }), status(400));
    assert.throws(() => W.createWorkspace(), status(400));
    assert.ok(!fs.existsSync(path.join(TMP, 'nowhere')));
  });

  test('refuses while a round is being written, and makes nothing', () => {
    S.saveRun({ id: 'busy', kind: 'component', name: 'Chip', createdAt: 'x', variants: [{ id: 'a', status: 'generating' }] });
    assert.throws(() => W.createWorkspace({ parent, name: 'Busy' }), status(409));
    fs.rmSync(path.join(ROOT, 'runs', 'busy'), { recursive: true });
    assert.ok(!fs.existsSync(path.join(parent, 'busy')));
  });

  test('a step that fails leaves no folder and the old workspace open', () => {
    const config = path.join(CONFIG_DIR, 'config.json');
    const seen = [];
    const off = W.onWorkspaceChange((root) => seen.push(root));
    const was = fs.existsSync(config) ? fs.readFileSync(config) : null;
    fs.rmSync(config, { force: true });
    fs.mkdirSync(config);
    fs.mkdirSync(path.join(parent, 'fails-in-place'));
    try {
      assert.throws(() => W.createWorkspace({ parent, name: 'Fails' }), status(500));
      assert.throws(() => W.createWorkspace({ parent, name: 'Fails in place' }), status(500));
    } finally {
      off();
      fs.rmdirSync(config);
      if (was) fs.writeFileSync(config, was);
    }
    assert.ok(!fs.existsSync(path.join(parent, 'fails')));
    assert.deepEqual(fs.readdirSync(path.join(parent, 'fails-in-place')), []);
    assert.equal(S.getRoot(), ROOT);
    assert.equal(seen.at(-1), ROOT);
  });
});

describe('checkFolder', () => {
  const app = path.join(TMP, 'app');
  before(() => {
    fs.mkdirSync(path.join(app, 'src'), { recursive: true });
    fs.writeFileSync(path.join(app, 'package.json'), '{"dependencies":{"react":"19"}}');
    fs.writeFileSync(path.join(app, 'src', 'Badge.tsx'), 'export function Badge() { return <b>hi</b>; }\n');
    fs.writeFileSync(path.join(app, 'src', 'Card.tsx'), "import { Badge } from './Badge';\nexport function Card() { return <div><Badge /></div>; }\n");
  });

  test('says what is there, agrees with the overview, and changes nothing', () => {
    const config = JSON.stringify(S.readConfig());
    const got = W.checkFolder(app);
    assert.deepEqual({ ...got, components: [...got.components].sort() }, { path: app, name: 'app', exists: true, isFlipbook: false, repoLike: true, componentCount: 2, components: ['Badge', 'Card'], tooBig: false });
    assert.equal(repoOverview(app).componentCount, got.componentCount);
    assert.deepEqual(fs.readdirSync(app).sort(), ['package.json', 'src']);
    assert.equal(S.getRoot(), ROOT);
    assert.equal(JSON.stringify(S.readConfig()), config);
  });

  test('knows a folder Flipbook is set up in, by its product name, and the sample', () => {
    const { path: dir } = W.createWorkspace({ parent, name: 'Checked One' }).current;
    W.openWorkspace(null);
    const got = W.checkFolder(dir);
    assert.deepEqual([got.name, got.isFlipbook, got.repoLike, got.componentCount], ['Checked One', true, false, 0]);
    assert.deepEqual([W.checkFolder(ROOT).name, W.checkFolder(ROOT).isFlipbook], [W.SAMPLE_NAME, true]);
  });

  test('a folder that is not there is an answer; a file or a relative path is refused', () => {
    assert.equal(W.checkFolder(path.join(TMP, 'nothing')).exists, false);
    assert.throws(() => W.checkFolder(path.join(app, 'package.json')), status(400));
    assert.throws(() => W.checkFolder('app'), status(400));
    assert.throws(() => W.checkFolder(''), status(400));
  });

  test('a drive, the home folder and what holds it are refused before anything is read', () => {
    for (const dir of [path.parse(TMP).root, os.homedir(), path.dirname(os.homedir())]) assert.throws(() => W.checkFolder(dir), status(400), dir);
  });

  test('a folder with too much code is not scanned', () => {
    assert.deepEqual(repoGlance(app, { most: 1 }), { repoLike: true, componentCount: null, components: [], tooBig: true });
  });
});
