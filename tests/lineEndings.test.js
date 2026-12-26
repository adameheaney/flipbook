import { ROOT, put, read, resetRoot } from './setup.js';
import { beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import * as V from '../server/versions.js';
import * as A from '../server/artifacts.js';
import { finishAgentVariant } from '../server/rounds/generate.js';

const texts = (dir = ROOT) => fs.readdirSync(dir, { withFileTypes: true, recursive: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).filter((f) => !path.relative(ROOT, f).startsWith('runs'));
const everything = () => Object.fromEntries(texts().map((f) => [path.relative(ROOT, f), fs.readFileSync(f, 'utf8')]));
const checkedOutOnWindows = () => {
  for (const f of texts()) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replaceAll('\n', '\r\n'));
  S.forget();
  V.forgetSyncs();
};

function design(name, kind, code) {
  const dir = kind === 'page' ? 'pages' : 'components';
  put(`${dir}/${name}/${name}.tsx`, code);
  put(`${dir}/${name}/${name}.css`, `.ds-${name.toLowerCase()} {\n  color: var(--color-accent);\n}\n`);
  put(`${dir}/${name}/spec.json`, { name, kind, status: 'approved', examples: [], states: [] });
  S.forget();
  S.saveSpec(kind, name, { ...S.getArtifact(kind, name).spec, builtAgainst: S.stampFor(kind, S.readCode(S.artifactDir(kind, name)), {}, name) });
}

describe('a workspace Git checked out with Windows line endings', () => {
  beforeEach(() => {
    resetRoot();
    fs.rmSync(path.join(ROOT, 'versions'), { recursive: true, force: true });
    S.forget();
    V.forgetSyncs();
    design('Card', 'component', `import './Card.css';\nexport const Card = () => <i className="ds-card" />;\n`);
    design('Home', 'page', `import './Home.css';\nimport { Card } from '@ds/Card/Card';\nexport const Home = () => <Card />;\n`);
    put('product.md', '# Shop\n\nSells things.\n');
    S.compileTokens();
    V.syncAll();
    for (const [kind, name] of [['component', 'Card'], ['page', 'Home']]) S.saveChecks(kind, name, [], true);
  });

  const due = () => S.checksDue().map((d) => d.name).sort();

  test('opens without a new version, a new check or a changed file', () => {
    const wasDue = due();
    checkedOutOnWindows();
    const before = everything();
    V.syncAll();
    S.compileTokens();
    assert.deepEqual(due(), wasDue);
    assert.deepEqual(S.listArtifacts().flatMap((a) => a.stale), []);
    assert.deepEqual(everything(), before);
    assert.equal(V.list('component', 'Card').versions.length, 1);
  });

  test('a real edit there is still a new version', () => {
    checkedOutOnWindows();
    put('components/Card/Card.css', read('components/Card/Card.css').replace('accent', 'bg'));
    S.forget();
    V.syncAll();
    assert.equal(V.list('component', 'Card').versions.length, 2);
    assert.equal(V.list('page', 'Home').versions.length, 1);
  });

  test('a variant written with them is the same design as one without', () => {
    put('runs/20260101000000-aaaa/run.json', { id: '20260101000000-aaaa', kind: 'component', name: 'Card', brief: 'x', picks: [], createdAt: new Date().toISOString(), variants: [{ id: 'a', status: 'generating' }] });
    const dir = 'runs/20260101000000-aaaa/a';
    put(`${dir}/Card.tsx`, `import './Card.css';\r\nexport const Card = () => <i className="ds-card" />;\r\n`);
    put(`${dir}/Card.css`, '.ds-card {\r\n  color: red;\r\n}\r\n');
    put(`${dir}/Card.demo.tsx`, `import { Card } from './Card';\r\nexport default Card;\r\n`);
    put(`${dir}/spec.json`, JSON.stringify({ description: 'A card', props: [], examples: [{ id: 'usual', label: 'Usual', props: {} }], states: [], transitions: [], knobs: [] }, null, 2).replaceAll('\n', '\r\n'));
    S.forget();
    finishAgentVariant('20260101000000-aaaa', 'a', { notes: 'Red' });
    const [variant] = S.getStoredRun('20260101000000-aaaa').variants;
    assert.equal(variant.status, 'ready');
    assert.ok(S.isCodeOf(S.variantDir('20260101000000-aaaa', 'a'), variant.codeHash));
    S.approveVariant('20260101000000-aaaa', 'a');
    assert.doesNotMatch(read('components/Card/Card.css'), /\r/);
  });

  const raw = (dir, spec = '') => S.hash(`${S.codeHash(Object.fromEntries(fs.readdirSync(dir).filter((f) => /\.(tsx|css)$/.test(f)).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')])))}${spec}`);

  test('a variant an earlier Flipbook finished with them can still be approved, and an edited one not', () => {
    const id = '20260101000000-bbbb';
    const code = { 'Card.tsx': `import './Card.css';\r\nexport const Card = () => <b />;\r\n`, 'Card.css': '.ds-card { color: red; }\r\n', 'Card.demo.tsx': `import { Card } from './Card';\r\nexport default Card;\r\n` };
    for (const [f, text] of Object.entries(code)) put(`runs/${id}/a/${f}`, text);
    put(`runs/${id}/a/spec.json`, { name: 'Card', kind: 'component', examples: [], states: [] });
    put(`runs/${id}/run.json`, { id, kind: 'component', name: 'Card', brief: 'x', picks: [], createdAt: new Date().toISOString(), variants: [{ id: 'a', status: 'ready', codeHash: S.codeHash(code) }] });
    put(`runs/${id}/a/Card.css`, '.ds-card { color: blue; }\n');
    S.forget();
    assert.throws(() => S.approveVariant(id, 'a'), /changed in its folder/);
    put(`runs/${id}/a/Card.css`, code['Card.css']);
    S.forget();
    for (const f of Object.keys(code)) put(`runs/${id}/a/${f}`, code[f].replaceAll('\r\n', '\n'));
    S.forget();
    S.approveVariant(id, 'a');
    assert.match(read('components/Card/Card.tsx'), /<b \/>/);
  });

  test('a scene stamped by an earlier Flipbook with a Windows app shell is not marked', () => {
    put('shells/Frame/Frame.tsx', 'export const Frame = ({ children }: any) => <div>{children}</div>;\n');
    put('shells/Frame/spec.json', { name: 'Frame', kind: 'shell', status: 'approved', default: true });
    S.forget();
    const spec = S.getArtifact('page', 'Home').spec;
    checkedOutOnWindows();
    const hash = raw(S.artifactDir('shell', 'Frame'), '\n[]');
    S.saveSpec('page', 'Home', { ...spec, builtAgainst: { ...spec.builtAgainst, shell: { name: 'Frame', hash } } });
    assert.deepEqual(S.getArtifact('page', 'Home').stale, []);
    put('shells/Frame/Frame.tsx', 'export const Frame = ({ children }: any) => <main>{children}</main>;\r\n');
    S.forget();
    assert.deepEqual(S.getArtifact('page', 'Home').stale.map((r) => r.text), ['App shell Frame changed']);
  });

  test('a version an earlier Flipbook made from them is still the current one', () => {
    checkedOutOnWindows();
    for (const file of texts().filter((f) => f.includes('blobs'))) fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n').replaceAll('\n', '\r\n'));
    for (const index of ['components/Card', 'product']) {
      const rel = `versions/${index}/index.json`;
      const kept = JSON.parse(read(rel));
      kept.versions[0].hash = 'of-crlf';
      put(rel, kept);
    }
    S.forget();
    V.forgetSyncs();
    const before = everything();
    V.syncAll();
    assert.deepEqual(everything(), before);
    put('components/Card/Card.css', '.ds-card { color: red; }\r\n');
    S.forget();
    assert.equal(V.list('component', 'Card').versions.length, 2);
  });

  for (const [how, ending] of [['Windows', ['\r\n', '\r\n']], ['mixed', ['\n', '\r\n']]]) {
    test(`renaming an app shell stamped with ${how} line endings marks no scene`, () => {
      put('shells/Frame/Frame.tsx', `import './Frame.css';${ending[0]}export const Frame = ({ children }: any) => <div>{children}</div>;${ending[0]}`);
      put('shells/Frame/Frame.css', `.ds-frame {${ending[1]}  color: red;${ending[1]}}${ending[1]}`);
      put('shells/Frame/spec.json', { name: 'Frame', kind: 'shell', status: 'approved', default: true });
      S.forget();
      const { spec } = S.getArtifact('page', 'Home');
      S.saveSpec('page', 'Home', { ...spec, builtAgainst: { ...spec.builtAgainst, shell: { name: 'Frame', hash: raw(S.artifactDir('shell', 'Frame'), '\n[]') } } });
      assert.deepEqual(S.getArtifact('page', 'Home').stale, []);
      A.renameArtifact('shell', 'Frame', 'Chrome');
      assert.deepEqual(S.getArtifact('page', 'Home').stale, []);
    });
  }

  test('Undo gives back the very text that was there, Windows line endings included', async () => {
    checkedOutOnWindows();
    const css = read('components/Card/Card.css');
    const product = read('product.md');
    assert.match(css, /\r\n/);
    await H.track('A change', () => {
      S.writeText(path.join(ROOT, 'components/Card/Card.css'), '.ds-card { color: red; }\n');
      S.saveProduct('# Another shop\n');
    });
    await H.undo();
    assert.equal(read('components/Card/Card.css'), css);
    assert.equal(read('product.md'), product);
    await H.redo();
    assert.equal(read('components/Card/Card.css'), '.ds-card { color: red; }\n');
  });

  test('a save that changes only line endings is no step, and Redo stays', async () => {
    await H.track('A change', () => S.saveProduct('# Another shop\n'));
    await H.undo();
    checkedOutOnWindows();
    await H.track('Saved', () => S.saveProduct('# Shop\n\nSells things.\n'));
    assert.equal(H.history().canUndo, false);
    await H.redo();
    assert.equal(read('product.md'), '# Another shop\n');
    put('product.md', '# Another shop\r\r\n');
    S.forget();
    await H.undo();
    assert.equal(S.getProduct(), '# Shop\n\nSells things.\n');
  });

  test('an app shell many scenes are compared with is read once in a listing, and may be gone', () => {
    put('shells/Frame/Frame.tsx', 'export const Frame = ({ children }: any) => <div>{children}</div>;\n');
    put('shells/Frame/spec.json', { name: 'Frame', kind: 'shell', status: 'approved', default: true });
    S.forget();
    const index = S.shellIndex();
    fs.rmSync(path.join(ROOT, 'shells/Frame/Frame.tsx'));
    S.forget();
    assert.equal(index.isHashOf('Frame', 'another'), false);
    const read = mock.method(fs, 'readFileSync');
    const stat = mock.method(fs, 'statSync');
    try {
      for (let i = 0; i < 50; i++) index.isHashOf('Frame', 'another');
      assert.equal(read.mock.callCount() + stat.mock.callCount(), 0);
    } finally {
      read.mock.restore();
      stat.mock.restore();
    }
  });

  test('files read ahead are plain too, and Undo still gets their very text', async () => {
    checkedOutOnWindows();
    const css = path.join(ROOT, 'components/Card/Card.css');
    const spec = path.join(ROOT, 'components/Card/spec.json');
    S.watching(ROOT, true);
    await S.readTogether([css, spec]);
    const read = mock.method(fs, 'readFileSync');
    try {
      assert.doesNotMatch(S.readText(css), /\r/);
      assert.match(S.readExact(css), /\r\n/);
      assert.match(S.readExact(spec), /\r\n/);
      assert.equal(read.mock.callCount(), 0);
    } finally {
      read.mock.restore();
      S.watching(ROOT, false);
    }
  });

  test('a doubled return is one line ending', () => {
    put('components/Card/Card.css', '.ds-card {\r\r\n  color: red;\r\r\n}\r\n');
    S.forget();
    assert.equal(S.readCode(S.artifactDir('component', 'Card'))['Card.css'], '.ds-card {\n  color: red;\n}\n');
  });
});
