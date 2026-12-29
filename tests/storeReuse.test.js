import { ROOT, TMP, put, resetRoot, TOKENS, wait } from './setup.js';
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import * as S from '../server/store.js';
import * as V from '../server/versions.js';
import { usage, cleanupPlan } from '../server/storage.js';
import { health } from '../server/overview.js';
import { scenesWith } from '../server/versions/tried.js';
import { apiHandlers } from '../server/api.js';
import { versionsMiddleware } from '../server/versionsApi.js';

const button = (more = '') => `export const Button = () => null;${more}\n`;
const at = (rel) => path.join(ROOT, rel);
const approved = (kind, name, more = {}) => S.saveSpec(kind, name, { ...S.getArtifact(kind, name).spec, status: 'approved', ...more });

beforeEach(() => {
  resetRoot();
  for (const rel of ['versions', 'decisions.jsonl']) fs.rmSync(path.join(ROOT, rel), { recursive: true, force: true });
  V.forgetSyncs();
  S.forget();
  put('tokens.json', TOKENS);
  for (const name of ['Button', 'Card']) S.createArtifact('component', name, '');
  put('components/Button/Button.tsx', button());
  put('components/Button/Button.css', '.ds-button { color: var(--color-bg); }\n');
  put('components/Card/Card.tsx', "import { Button } from '@ds/Button/Button';\nexport const Card = () => null;\n");
  S.createArtifact('page', 'Home', '');
  put('pages/Home/Home.tsx', "import { Card } from '@ds/Card/Card';\nexport const Home = () => null;\n");
});

describe('while the folder is watched', () => {
  beforeEach(() => S.watchingFromNow(ROOT));
  afterEach(() => {
    S.watching(ROOT, false);
    S.forget();
  });

  test('a file that came or went makes only its own folder be looked at again', (t) => {
    S.listArtifacts();
    const looked = t.mock.method(fs, 'lstatSync');
    S.changed(ROOT, path.join('components', 'Card', 'Card.css'), 'rename');
    S.listArtifacts();
    S.readCode(at('components/Button'));
    assert.equal(looked.mock.callCount(), 0);
    S.changed(ROOT, path.join('components', 'Card'), 'rename');
    S.readCode(at('components/Card'));
    assert.ok(looked.mock.callCount() > 0);
  });

  test('a folder swapped for a link to the outside is not read once the watcher says so', () => {
    const card = at('components/Card');
    assert.ok(S.readText(path.join(card, 'Card.tsx')));
    assert.ok(S.readJson(path.join(card, 'spec.json'), null));
    const away = path.join(TMP, 'away');
    fs.renameSync(card, away);
    fs.symlinkSync(away, card, 'junction');
    try {
      S.changed(ROOT, path.join('components', 'Card'), 'rename');
      assert.equal(S.readText(path.join(card, 'Card.tsx')), null);
      assert.equal(S.readJson(path.join(card, 'spec.json'), null), null);
      assert.deepEqual(S.listDir(card), []);
    } finally {
      fs.unlinkSync(card);
      fs.rmSync(away, { recursive: true });
    }
  });

  test('a folder that links to one in the project is looked at again on each read', () => {
    const repo = path.join(TMP, 'linked-repo');
    const [ui, out] = [path.join(repo, 'ui'), path.join(TMP, 'far')];
    for (const [dir, text] of [[ui, 'in'], [out, 'out']]) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'Linked.tsx'), text);
    }
    const linked = at('components/Linked');
    S.setWorkspace(repo, ROOT);
    fs.symlinkSync(ui, linked, 'junction');
    try {
      assert.equal(S.readText(path.join(linked, 'Linked.tsx')), 'in');
      fs.rmSync(ui, { recursive: true });
      fs.symlinkSync(out, ui, 'junction');
      assert.equal(S.readText(path.join(linked, 'Linked.tsx')), null);
      assert.deepEqual(S.listDir(linked), []);
    } finally {
      fs.unlinkSync(linked);
      S.setWorkspace(null);
      for (const dir of [repo, out]) fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  const long = new Date(Date.now() - 60_000);
  const old = (...rels) => rels.forEach((rel) => fs.utimesSync(at(rel), long, long));
  const readFiles = (t, act) => {
    const spy = t.mock.method(fs, 'readFileSync');
    act();
    const files = spy.mock.calls.map((c) => path.basename(String(c.arguments[0])));
    spy.mock.restore();
    return files;
  };

  test('when the watcher lost count, a file that is the same is not read again and any other is', (t) => {
    const all = ['Button.tsx', 'Button.css', 'spec.json'].map((f) => `components/Button/${f}`);
    old(...all, 'components/Button');
    S.forget();
    const look = () => [S.readCode(at('components/Button')), S.readJson(at('components/Button/spec.json'), null)?.description];
    look();
    S.changed(ROOT, null);
    assert.deepEqual(readFiles(t, look), []);
    put('components/Button/Button.tsx', button(' '));
    S.saveSpec('component', 'Button', { ...S.getArtifact('component', 'Button').spec, description: 'Newer' });
    put('components/Button/More.css', '.more {}');
    fs.rmSync(at('components/Button/Button.css'));
    S.changed(ROOT, null);
    const [code, description] = look();
    assert.deepEqual(code, { 'Button.tsx': button(' '), 'More.css': '.more {}' });
    assert.equal(description, 'Newer');
  });

  test('when the watcher lost count, a file of the same size and modified time is still read when it was replaced', async () => {
    old('components/Button/Button.css', 'components/Button');
    S.forget();
    const was = S.readText(at('components/Button/Button.css'));
    await wait(50);
    put('components/Button/Button.css', was.replace('color', 'xolor'));
    old('components/Button/Button.css');
    S.changed(ROOT, null);
    assert.match(S.readText(at('components/Button/Button.css')), /xolor/);
  });

  test('a file read a moment after it was written is read again when the watcher lost count', (t) => {
    put('components/Button/Button.css', '.new {}');
    S.forget();
    S.readText(at('components/Button/Button.css'));
    S.changed(ROOT, null);
    assert.deepEqual(readFiles(t, () => S.readText(at('components/Button/Button.css'))), ['Button.css']);
  });

  test('JSON made from remembered text counts only as long as that text', () => {
    const spec = at('components/Button/spec.json');
    old('components/Button/spec.json');
    S.forget();
    const text = S.readText(spec);
    put('components/Button/spec.json', { ...JSON.parse(text), description: 'Changed unseen' });
    const later = new Date(Date.now() - 30_000);
    fs.utimesSync(spec, later, later);
    assert.equal(S.readJson(spec, null).description, '');
    S.changed(ROOT, null);
    assert.equal(S.readJson(spec, null).description, 'Changed unseen');
  });

  test('a folder swapped for a link to the outside is not read when the watcher lost count', () => {
    const card = at('components/Card');
    const away = path.join(TMP, 'away-too');
    old('components/Card/Card.tsx', 'components/Card/spec.json', 'components/Card');
    S.forget();
    assert.ok(S.readText(path.join(card, 'Card.tsx')));
    fs.renameSync(card, away);
    fs.symlinkSync(away, card, 'junction');
    try {
      S.changed(ROOT, null);
      assert.equal(S.readText(path.join(card, 'Card.tsx')), null);
      assert.deepEqual(S.listDir(card), []);
    } finally {
      fs.unlinkSync(card);
      fs.rmSync(away, { recursive: true });
    }
  });

  test('a file behind a link inside the project is read again when it changed there', () => {
    const away = path.join(ROOT, 'elsewhere');
    fs.renameSync(at('components/Card'), away);
    fs.symlinkSync(away, at('components/Card'), 'junction');
    const file = path.join(at('components/Card'), 'Card.tsx');
    try {
      S.forget();
      assert.ok(S.readText(file));
      assert.ok(!S.listDir(at('components/Card')).includes('More.css'));
      fs.writeFileSync(path.join(away, 'Card.tsx'), 'export const Card = () => 1;\n');
      fs.writeFileSync(path.join(away, 'More.css'), '.more {}');
      assert.equal(S.readText(file), 'export const Card = () => 1;\n');
      assert.ok(S.listDir(at('components/Card')).includes('More.css'));
    } finally {
      fs.unlinkSync(at('components/Card'));
      fs.rmSync(away, { recursive: true });
    }
  });

  test('a folder above everything read is forgotten whole', () => {
    S.readCode(at('components/Card'));
    fs.rmSync(at('components'), { recursive: true });
    S.changed(ROOT, 'components', 'rename');
    assert.equal(S.readText(at('components/Card/Card.tsx')), null);
    assert.deepEqual(S.listDir(at('components')), []);
  });
});

test('shared code is one frozen object until a file of it changes', () => {
  const first = S.readCodeShared(at('components/Button'));
  assert.ok(Object.isFrozen(first));
  assert.equal(S.readCodeShared(at('components/Button')), first);
  put('components/Button/Button.tsx', button(' '));
  const second = S.readCodeShared(at('components/Button'));
  assert.notEqual(second, first);
  assert.notEqual(S.drawnCodeHash(second), S.drawnCodeHash(first));
  fs.rmSync(at('components/Button/Button.css'));
  S.forget();
  assert.deepEqual(Object.keys(S.readCodeShared(at('components/Button'))), ['Button.tsx']);
  const loose = { 'A.tsx': 'a' };
  const was = S.codeHash(loose);
  loose['A.tsx'] = 'b';
  assert.notEqual(S.codeHash(loose), was, 'code that can still change is hashed every time');
});

test('checks due follow a component two imports away, and its spec', () => {
  for (const [kind, name] of [['component', 'Button'], ['component', 'Card'], ['page', 'Home']]) {
    approved(kind, name);
    S.saveChecks(kind, name, [], true);
  }
  const due = () => S.checksDue().filter((d) => S.checksState(d.kind, d.name).changed.length || !S.checksState(d.kind, d.name).checked).map((d) => d.name).sort();
  assert.deepEqual(due(), []);
  put('components/Button/Button.tsx', button(' '));
  assert.deepEqual(due(), ['Button', 'Card', 'Home']);
  for (const d of S.checksDue()) assert.deepEqual(d.against, S.checkInputs(d.kind, d.name));
});

test('what a check found is the caller\'s own copy', () => {
  S.saveChecks('component', 'Button', [{ rule: 'clipped', text: 'Cut off', file: 'rendered' }], true);
  S.checksState('component', 'Button').findings[0].text = 'changed';
  assert.equal(S.checksState('component', 'Button').findings[0].text, 'Cut off');
});

test('review reasons follow the tokens and the mark, though the design did not change', () => {
  approved('component', 'Button', { builtAgainst: { tokens: { 'color-bg': '#ffffff' }, standards: {}, at: 'x' } });
  const reasons = () => S.listArtifacts().find((a) => a.name === 'Button').stale.map((r) => r.text);
  assert.deepEqual(reasons(), []);
  assert.deepEqual(reasons(), []);
  put('tokens.json', { ...TOKENS, color: { ...TOKENS.color, bg: { $value: '#000000', $type: 'color' } } });
  assert.deepEqual(reasons(), ['Token --color-bg changed from #ffffff to #000000']);
  approved('component', 'Button', { builtAgainst: { tokens: { 'color-bg': '#000000' }, standards: {}, at: 'y' } });
  assert.deepEqual(reasons(), []);
  put('tokens.json', '{ broken');
  assert.deepEqual(reasons(), []);
  approved('component', 'Button', { builtAgainst: 'by hand' });
  assert.deepEqual(reasons(), []);
});

test('the log is read from its end, and a line added later is seen', () => {
  const lines = Array.from({ length: 500 }, (_, i) => JSON.stringify({ at: new Date(i * 1000).toISOString(), action: 'approved', kind: 'component', name: `N${i}` }));
  put('decisions.jsonl', `${lines.join('\n')}\n`);
  const parse = JSON.parse;
  let parsed = 0;
  JSON.parse = (...args) => {
    parsed += 1;
    return parse(...args);
  };
  try {
    assert.equal(S.hasApproved(), true);
    assert.equal(parsed, 1);
    assert.deepEqual(S.recentDecisions(3).map((d) => d.name), ['N499', 'N498', 'N497']);
    assert.equal(parsed, 3);
  } finally {
    JSON.parse = parse;
  }
  S.logDecision({ action: 'reviewed', kind: 'component', name: 'Last' });
  assert.deepEqual(S.recentDecisions(2).map((d) => d.name), ['Last', 'N499']);
  assert.equal(S.findDecisions(() => true).length, 501);
  assert.equal(S.findDecisions((d) => d.name === 'N0', 1).length, 1);
});

test('a list of versions that breaks after it was read is told', () => {
  V.syncAll();
  assert.doesNotMatch(JSON.stringify(health()), /cannot be read/);
  assert.deepEqual(S.unreadableFiles(), []);
  put('versions/components/Button/index.json', { versions: [{ id: 'no' }] });
  assert.deepEqual(S.unreadableFiles().map((f) => f.file), ['versions/components/Button/index.json']);
});

test('storage gives each option the bytes of its own folder', async () => {
  const variants = ['a', 'b', 'c'].map((id) => ({ id, status: 'ready', ...(id === 'b' ? {} : { dropped: true }) }));
  put('runs/r1/run.json', { id: 'r1', kind: 'component', name: 'Card', createdAt: '2026-01-01', approved: 'b', variants });
  put('runs/r1/a/Card.tsx', 'x'.repeat(10));
  put('runs/r1/a/deep/er/File.txt', 'x'.repeat(200));
  put('runs/r1/b/Card.tsx', 'x'.repeat(3000));
  put('runs/r1/c/Card.tsx', 'x'.repeat(40000));
  put('runs/r1/b/reply.txt', 'x'.repeat(7));
  put('runs/r1/images/one.png', 'x'.repeat(5));
  const of = (items, id) => items.find((i) => i.id === id);
  const { cleanup } = await usage();
  assert.deepEqual([of(cleanup.items, 'unpicked').count, of(cleanup.items, 'unpicked').bytes], [2, 40210]);
  assert.deepEqual([of(cleanup.items, 'leftovers').count, of(cleanup.items, 'leftovers').bytes], [2, 12]);
  assert.equal(cleanup.bytes, cleanupPlan().bytes);
});

test('the approved scenes that show a component, also through another one', () => {
  approved('page', 'Home');
  assert.deepEqual(scenesWith('Button'), ['Home']);
  put('components/Card/Card.tsx', 'export const Card = () => null;\n');
  assert.deepEqual(scenesWith('Button'), []);
  assert.deepEqual(scenesWith('Card'), ['Home']);
});

test('the options put aside can be asked for one item', async () => {
  const round = (id, name, more) => S.saveStoredRun({ id, kind: 'component', name, createdAt: '2026-01-01T00:00:00.000Z', variants: [{ id: 'a', status: 'ready' }], ...more });
  round('r1', 'Button', { dismissed: 1 });
  round('r2', 'Card', { dismissed: 1 });
  round('r3', 'Button', {});
  const ids = (item) => S.pastOptions(item).rounds.map((r) => r.id).sort();
  assert.deepEqual(ids(), ['r1', 'r2']);
  assert.deepEqual(ids({ kind: 'component', name: 'Button' }), ['r1']);
  assert.deepEqual(ids({ kind: 'page', name: 'Button' }), []);
});

test('finding the earlier name of an item reads each list once, and still brings its versions over', () => {
  V.syncAll();
  fs.renameSync(at('components/Button'), at('components/Press'));
  for (const f of ['tsx', 'css']) fs.renameSync(at(`components/Press/Button.${f}`), at(`components/Press/Press.${f}`));
  const index = JSON.parse(fs.readFileSync(at('versions/components/Button/index.json'), 'utf8'));
  put('versions/components/Button/index.json', { ...index, names: ['Button', 'Press'] });
  S.forget();
  V.syncAll();
  assert.equal(fs.existsSync(at('versions/components/Button')), false);
  assert.ok(V.readIndex('component', 'Press').names.includes('Button'));
});

test('the app asks for a design without its files, and an unchanged answer is not sent twice', async () => {
  const api = apiHandlers();
  const versions = versionsMiddleware();
  const server = http.createServer((req, res) => versions(req, res, () => api.handle(req, res, () => res.end())));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const get = (url, headers = {}) => fetch(`http://127.0.0.1:${server.address().port}${url}`, { headers });
  try {
    const whole = await (await get('/api/files?kind=component&name=Button')).json();
    const { files, ...rest } = whole;
    assert.deepEqual(Object.keys(files), ['Button.css', 'Button.tsx']);
    assert.deepEqual(await (await get('/api/files?kind=component&name=Button&only=spec')).json(), rest);
    V.syncAll();
    const dir = encodeURIComponent('versions/.view/components/Button/v1');
    const { files: old, ...version } = await (await get(`/api/versions/files?dir=${dir}`)).json();
    assert.ok(old['Button.tsx']);
    assert.deepEqual(await (await get(`/api/versions/files?dir=${dir}&only=spec`)).json(), version);
    S.saveSpec('component', 'Button', { ...S.getArtifact('component', 'Button').spec, description: 'x'.repeat(60000) });
    const tagOf = async (url) => (await get(url)).headers.get('etag');
    const [project, runs] = [await tagOf('/api/project'), await tagOf('/api/runs')];
    assert.equal((await get('/api/project', { 'if-none-match': project })).status, 304);
    assert.equal((await get('/api/runs', { 'if-none-match': runs })).status, 304);
    S.saveSpec('component', 'Button', { ...S.getArtifact('component', 'Button').spec, description: 'y'.repeat(60000) });
    const later = await get('/api/project', { 'if-none-match': project });
    assert.equal(later.status, 200);
    assert.notEqual(later.headers.get('etag'), project);
  } finally {
    api.close();
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
});
