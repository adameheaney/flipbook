import { ROOT, put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as S from '../server/store.js';
import * as B from '../server/history/blobs.js';
import * as H from '../server/history/history.js';
import * as V from '../server/versions.js';
import * as St from '../server/storage.js';

const blobsDir = () => path.join(ROOT, 'runs', '.blobs');
const blobNames = () => (fs.existsSync(blobsDir()) ? fs.readdirSync(blobsDir()) : []);
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

function fresh() {
  resetRoot();
  for (const d of ['versions']) fs.rmSync(path.join(ROOT, d), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'decisions.jsonl'), { force: true });
  S.forget();
}

describe('runBlobs: kept once by content', () => {
  beforeEach(fresh);

  test('a text comes back exactly, and the same text is one file', () => {
    const a = B.putText('hello\nworld');
    const b = B.putText('hello\nworld');
    assert.equal(a, b);
    assert.equal(B.getText(a), 'hello\nworld');
    assert.equal(blobNames().filter((n) => n.startsWith(a)).length, 1);
    assert.equal(zlib.gunzipSync(fs.readFileSync(path.join(blobsDir(), `${a}.gz`))).toString(), 'hello\nworld', 'stored gzipped');
    assert.equal(B.getText('0'.repeat(64)), null, 'a missing blob is null');
    assert.equal(B.getText('../../etc'), null, 'a bad hash is refused');
  });
});

describe('history: steps refer to blobs', () => {
  beforeEach(() => {
    fresh();
    fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  });

  test('two token edits in a row share the text between them, and undo and redo still work', async () => {
    const edit = (value) => {
      const raw = S.getTokens().raw;
      return H.track('Token change', () => S.saveTokens({ ...raw, color: { ...raw.color, bg: { $value: value, $type: 'color' } } }));
    };
    await edit('#000001');
    const after1 = blobNames().length;
    await edit('#000002');
    assert.equal(blobNames().length, after1 + 1, 'the second step adds only its new text');
    const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'runs', '.history', 'index.json'), 'utf8'));
    const step = JSON.parse(fs.readFileSync(path.join(ROOT, 'runs', '.history', `${index.entries[1].id}.json`), 'utf8'));
    assert.equal(step.v, 2);
    assert.ok(step.refs['tokens.json'].before && !('changes' in step));
    H.undo();
    assert.equal(S.getTokens().raw.color.bg.$value, '#000001');
    H.undo();
    assert.equal(S.getTokens().raw.color.bg.$value, '#ffffff');
    H.redo();
    assert.equal(S.getTokens().raw.color.bg.$value, '#000001');
  });

});

function workspace() {
  S.createArtifact('component', 'Chip');
  const mk = (id, variants) => ({ id, kind: 'component', name: 'Chip', brief: id, createdAt: new Date().toISOString(), variants });
  S.saveRun(mk('r-approved', [{ id: 'a', status: 'ready', finishedAt: Date.now() }]));
  put('runs/r-approved/a/Chip.tsx', 'export const Chip = () => null;\n');
  put('runs/r-approved/a/Chip.css', '.ds-chip { color: var(--color-bg); }\n');
  put('runs/r-approved/a/spec.json', { description: 'A chip', states: [{ id: 'default', label: 'Default', via: {} }], transitions: [] });
  S.approveVariant('r-approved', 'a');
  S.saveRun(mk('r-open', [{ id: 'a', status: 'ready', finishedAt: Date.now() }]));
  put('runs/r-open/a/Chip.tsx', 'export const Chip = () => null;\n');
  put('runs/r-open/a/context.json', JSON.stringify({ note: 'n', system: [], prompt: [] }));
  put('runs/r-open/a/reply.txt.gz', 'old reply');
  put('runs/r-open/images/0.png', 'old image');
  V.syncAll();
}

describe('Clean up: what older versions of Flipbook left, and what is never touched', () => {
  beforeEach(fresh);

  test('the files older versions of Flipbook kept with rounds go; the variants stay', async () => {
    workspace();
    const usage = await St.usage();
    assert.deepEqual(usage.categories.map((c) => c.id), ['system', 'versions', 'rounds', 'history', 'scratch']);
    const item = usage.cleanup.items.find((i) => i.id === 'leftovers');
    assert.equal(item.count, 3);
    assert.ok(item.bytes > 0);
    const done = await St.cleanup();
    assert.ok(done.freed > 0);
    assert.ok(!exists('runs/r-open/a/context.json') && !exists('runs/r-open/a/reply.txt.gz') && !exists('runs/r-open/images'));
    assert.ok(exists('runs/r-open/a/Chip.tsx') && exists('runs/r-approved/a/Chip.tsx'));
    assert.equal((await St.usage()).cleanup.bytes, 0);
  });

  test('the folders of a decision round option are cleaned up too', async () => {
    workspace();
    put('runs/r-open/1b/Chip.tsx', 'export const Chip = () => null;\n');
    put('runs/r-open/1b/reply.txt.gz', 'old reply');
    await St.cleanup();
    assert.ok(!exists('runs/r-open/1b/reply.txt.gz'));
    assert.ok(exists('runs/r-open/1b/Chip.tsx'));
  });

  test('clean up keeps every blob the undo history and the versions need', async () => {
    workspace();
    const raw = S.getTokens().raw;
    await H.track('Token change', () => S.saveTokens({ ...raw, extra: { $value: '2px', $type: 'dimension' } }));
    V.syncAll();
    B.putText('nobody uses this');
    fs.writeFileSync(path.join(ROOT, 'versions', 'blobs', `${'f'.repeat(64)}.css`), 'orphan');
    await St.cleanup();
    assert.ok(!fs.existsSync(path.join(ROOT, 'versions', 'blobs', `${'f'.repeat(64)}.css`)));
    H.undo();
    assert.equal(S.getTokens().raw.extra, undefined);
    for (const kind of ['tokens', 'component']) {
      const list = V.list(kind, kind === 'tokens' ? 'tokens' : 'Chip');
      assert.ok(list.versions.length > 0);
      for (const v of list.versions) for (const [f, h] of Object.entries(v.files)) assert.ok(fs.existsSync(path.join(ROOT, 'versions', 'blobs', `${h}${path.extname(f)}`)), `${kind} ${v.id} ${f}`);
    }
  });

  test('outdated version previews go, the current ones stay', async () => {
    workspace();
    const v = V.list('component', 'Chip').versions[0];
    V.filesAt(`versions/.view/components/Chip/${v.id}`);
    put('versions/.view/components/Chip/v99/Chip.tsx', 'stale');
    put('versions/.view/components/Gone/v1/Gone.tsx', 'stale');
    await St.cleanup();
    assert.ok(exists(`versions/.view/components/Chip/${v.id}/Chip.tsx`));
    assert.ok(!exists('versions/.view/components/Chip/v99'));
    assert.ok(!exists('versions/.view/components/Gone'));
  });

  test('clean up is refused while something is being written', async () => {
    workspace();
    const run = S.getRun('r-open');
    run.variants[0].status = 'generating';
    S.saveRun(run);
    await assert.rejects(() => St.cleanup(), /being written/);
    assert.ok(exists('runs/r-open/a/context.json'));
  });
});

describe('versions: sync skips what did not change', () => {
  beforeEach(fresh);

  test('an edit made on disk is still versioned after a sync that found nothing', () => {
    workspace();
    V.syncAll();
    const n = V.list('tokens', 'tokens').versions.length;
    V.syncAll();
    assert.equal(V.list('tokens', 'tokens').versions.length, n, 'nothing changed, nothing added');
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'tokens.json'), 'utf8'));
    raw.color.bg.$value = '#fefefe';
    fs.writeFileSync(path.join(ROOT, 'tokens.json'), JSON.stringify(raw, null, 4) + '\n');
    V.syncAll();
    assert.equal(V.list('tokens', 'tokens').versions.length, n + 1);
  });

  test('with a watcher, a change it reports is versioned', () => {
    workspace();
    S.watching(ROOT, true);
    try {
      V.syncAll();
      const n = V.list('rules', 'rules').versions.length;
      fs.writeFileSync(path.join(ROOT, 'standards.json'), JSON.stringify([{ id: 'x', title: 'X', rule: 'Y', scope: 'all' }]));
      S.changed(ROOT, 'standards.json', 'change');
      V.syncAll();
      assert.equal(V.list('rules', 'rules').versions.length, n + 1);
    } finally {
      S.watching(ROOT, false);
    }
  });
});

describe('Storage with a run an older Flipbook wrote', () => {
  beforeEach(fresh);

  test('a dropped variant lettered past d does not break the measure', async () => {
    S.saveStoredRun({ id: 'r-wide', kind: 'component', name: 'Chip', brief: 'x', createdAt: new Date().toISOString(), variants: [{ id: 'a', status: 'ready' }, { id: 'e', status: 'ready', dropped: true }] });
    const usage = await St.usage();
    assert.ok(usage.total >= 0);
  });
});
