import { TMP, ROOT, FLIPBOOK_DIR } from './setup.js';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as W from '../server/workspace.js';
import * as V from '../server/versions.js';
import { missingRoles } from '../server/tokenRoles.js';
import { specimenContrast } from '../server/checks/tokenContrast.js';

const SAMPLE = path.join(FLIPBOOK_DIR, 'server', 'sample');
const COMPONENTS = fs.readdirSync(path.join(SAMPLE, 'components')).sort();
const filesUnder = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join('/')).sort();

describe('the built-in sample workspace', () => {
  before(() => {
    delete process.env.FLIPBOOK_SAMPLE;
    fs.mkdirSync(path.join(S.sampleTemp(ROOT), 'components', 'Half'), { recursive: true });
    fs.writeFileSync(path.join(S.sampleTemp(ROOT), 'components', 'Half', 'spec.json'), '{}');
    S.init();
  });
  after(() => {
    process.env.FLIPBOOK_SAMPLE = 'empty';
  });

  test('the demo holds 20 components, the OrdersList scene, the AppShell app shell, tokens and rules', () => {
    assert.equal(COMPONENTS.length, 20);
    assert.ok(fs.existsSync(path.join(SAMPLE, 'pages', 'OrdersList', 'spec.json')));
    assert.ok(fs.existsSync(path.join(SAMPLE, 'shells', 'AppShell', 'spec.json')));
    assert.ok(!filesUnder(SAMPLE).some((f) => /(^|\/)(checks\.json|tokens\.css|decisions\.jsonl)$/.test(f) || /^(runs|versions)\//.test(f)));
  });

  test('a half-copied demo left by a crash is thrown away, and the new sample is complete', () => {
    assert.ok(!fs.existsSync(S.sampleTemp(ROOT)));
    assert.ok(!fs.existsSync(path.join(ROOT, 'components', 'Half')));
    assert.ok(fs.existsSync(path.join(ROOT, 'tokens.json')));
  });

  test('a new sample gets every file of the demo, and the demo tokens.ts is what Flipbook compiles', () => {
    for (const f of filesUnder(SAMPLE)) assert.equal(fs.readFileSync(path.join(ROOT, f), 'utf8'), fs.readFileSync(path.join(SAMPLE, f), 'utf8'), f);
    assert.ok(S.getTokens().flat.length > 0);
    assert.ok(S.getStandards().length > 0);
    assert.ok(!S.hasNoTokens());
  });

  test('the demo tokens define every standard role with readable contrast, and no design uses a token that is not there', () => {
    const { flat, problems } = S.getTokens();
    assert.deepEqual(problems, []);
    assert.deepEqual(missingRoles(flat.map((t) => t.path)), []);
    assert.deepEqual(specimenContrast([], flat).findings.map((f) => f.text), []);
    const names = new Set(flat.map((t) => `--${t.name}`));
    for (const a of S.listArtifacts().filter((x) => x.hasCode)) {
      const code = Object.values(S.readCode(S.artifactDir(a.kind, a.name))).join('\n');
      const own = new Set(code.match(/--[\w-]+(?=["']?\]?:)/g));
      for (const [, name] of code.matchAll(/var\((--[\w-]+)\s*\)/g)) assert.ok(names.has(name) || own.has(name), `${a.name} uses ${name}`);
    }
  });

  test('the compiled tokens are written on first start', () => {
    assert.match(fs.readFileSync(path.join(ROOT, 'tokens.css'), 'utf8'), /--color-accent:/);
    assert.match(fs.readFileSync(path.join(ROOT, 'tokens.ts'), 'utf8'), /export const motionTokens/);
  });

  test('the demo items load with their kinds and statuses', () => {
    const items = S.listArtifacts();
    const of = (kind) => items.filter((a) => a.kind === kind).map((a) => a.name).sort();
    assert.deepEqual(of('component'), COMPONENTS);
    assert.deepEqual(of('page'), ['OrdersList']);
    assert.deepEqual(of('shell'), ['AppShell']);
    for (const a of items) {
      const draft = a.name === 'Toast';
      assert.equal(a.spec.status, draft ? 'draft' : 'approved', a.name);
      assert.equal(a.hasCode, !draft, a.name);
      if (!draft) assert.deepEqual(a.stale, [], a.name);
    }
  });

  test('an approved demo item starts with one version, of what is on disk', () => {
    const index = V.sync('component', 'Button');
    assert.equal(index.versions.length, 1);
    assert.equal(index.versions[0].source.type, 'seed');
    assert.equal(index.versions[0].kept.status, 'approved');
  });

  test('an existing sample is left alone, and a leftover copy next to it is removed', () => {
    fs.rmSync(path.join(ROOT, 'components', 'Toast'), { recursive: true });
    fs.cpSync(path.join(SAMPLE, 'components'), path.join(S.sampleTemp(ROOT), 'components'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'standards.json'), '[]\n');
    S.init();
    assert.ok(!fs.existsSync(path.join(ROOT, 'components', 'Toast')));
    assert.equal(fs.readFileSync(path.join(ROOT, 'standards.json'), 'utf8'), '[]\n');
    assert.ok(!fs.existsSync(S.sampleTemp(ROOT)));
  });

  test('a folder the person opens starts with an empty design system, and the sample is kept as it was', () => {
    const repo = path.join(TMP, 'opened');
    fs.mkdirSync(repo, { recursive: true });
    W.openWorkspace(repo);
    const root = path.join(repo, S.DS_DIR);
    assert.equal(fs.readFileSync(path.join(root, 'tokens.json'), 'utf8'), '{}\n');
    assert.deepEqual(fs.readFileSync(path.join(root, 'standards.json')), fs.readFileSync(path.join(FLIPBOOK_DIR, 'server', 'starter', 'standards.json')));
    for (const d of ['components', 'pages', 'shells']) assert.deepEqual(fs.readdirSync(path.join(root, d)), [], d);
    assert.deepEqual(S.listArtifacts(), []);
    W.openWorkspace(null);
    assert.equal(S.getRoot(), ROOT);
    assert.equal(S.listArtifacts().length, 21);
  });

  test('a sample folder that cannot be removed, such as a working directory, is filled in place', () => {
    fs.rmSync(ROOT, { recursive: true });
    fs.mkdirSync(ROOT);
    process.chdir(ROOT);
    try {
      S.init();
    } finally {
      process.chdir(FLIPBOOK_DIR);
    }
    for (const f of filesUnder(SAMPLE)) assert.ok(fs.existsSync(path.join(ROOT, f)), f);
    assert.ok(!fs.existsSync(S.sampleTemp(ROOT)));
  });

  test('with FLIPBOOK_SAMPLE=empty a new sample starts empty, and a leftover copy is removed', () => {
    process.env.FLIPBOOK_SAMPLE = 'empty';
    fs.rmSync(ROOT, { recursive: true });
    fs.mkdirSync(ROOT);
    fs.cpSync(SAMPLE, S.sampleTemp(ROOT), { recursive: true });
    S.init();
    assert.ok(!fs.existsSync(S.sampleTemp(ROOT)));
    assert.equal(fs.readFileSync(path.join(ROOT, 'tokens.json'), 'utf8'), '{}\n');
    assert.deepEqual(S.listArtifacts(), []);
  });
});
