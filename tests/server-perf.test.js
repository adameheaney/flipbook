import { ROOT, put, resetRoot } from './setup.js';
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import * as V from '../server/versions.js';
import * as A from '../server/artifacts.js';
import { dismissRun, startRun } from '../server/rounds/generate.js';
import { lucideNames, lintFiles } from '../server/checks/lint.js';
import { exportNames, iconFiles } from '../server/compile/lucide.js';
import { versionsMiddleware, KEEPS_VERSIONS } from '../server/versionsApi.js';

const rel = (...parts) => parts.join(path.sep);

function counting(name) {
  const real = fs[name];
  const seen = [];
  fs[name] = function (...args) {
    seen.push(String(args[0]));
    return real.apply(this, args);
  };
  return { seen, stop: () => void (fs[name] = real) };
}

describe('a watched workspace answers from memory', () => {
  beforeEach(() => {
    resetRoot();
    fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
    S.watching(ROOT, true);
    S.changed(ROOT, null);
  });
  afterEach(() => {
    S.watching(ROOT, false);
    S.forget();
  });

  test('dismissing a draft\'s only round removes the empty draft, with the round still remembered', () => {
    S.createArtifact('component', 'Drawer', 'A drawer.');
    const made = startRun({ kind: 'component', name: 'Drawer', brief: 'A drawer.', count: 1, created: true });
    assert.equal(S.listRuns('component', 'Drawer').length, 1);
    assert.deepEqual(dismissRun(made.id), { ok: true, removed: 'Drawer' });
    assert.equal(fs.existsSync(path.join(ROOT, 'components', 'Drawer')), false);
    assert.equal(S.listRuns('component', 'Drawer').length, 0);
  });

  test('deleting an item, and bringing it back, resends no round', async () => {
    S.createArtifact('component', 'Drawer', 'A drawer.');
    S.createArtifact('component', 'Tray', 'A tray.');
    const made = startRun({ kind: 'component', name: 'Tray', brief: 'A tray.', count: 1 });
    put('components/Drawer/Drawer.tsx', 'export const Drawer = () => null;\n');
    S.changed(ROOT, rel('components', 'Drawer', 'Drawer.tsx'), 'rename');
    V.syncAll();
    const kept = V.list('component', 'Drawer').versions.length;
    assert.ok(kept);
    const { version } = S.runsSince();
    await H.track('Deleted Drawer', () => A.deleteArtifact('component', 'Drawer'));
    assert.deepEqual(S.listArtifacts().map((a) => a.name), ['Tray']);
    assert.deepEqual(S.runsSince(version), { version, unchanged: true });
    H.undo();
    assert.deepEqual(S.listArtifacts().map((a) => a.name), ['Drawer', 'Tray']);
    V.syncAll();
    assert.equal(V.list('component', 'Drawer').versions.length, kept);
    assert.deepEqual(S.runsSince(version), { version, unchanged: true });
    S.saveStoredRun({ ...S.getRun(made.id), brief: 'Another tray.' });
    assert.deepEqual(S.runsSince(version).changed.map((r) => r.id), [made.id]);
  });

  test('a folder is listed once, with no look at its time', () => {
    const dir = path.dirname(put('components/Chip/Chip.tsx', 'export const Chip = () => null;\n'));
    assert.deepEqual(Object.keys(S.readCode(dir)), ['Chip.tsx']);
    const stats = counting('statSync');
    const lists = counting('readdirSync');
    try {
      assert.deepEqual(Object.keys(S.readCode(dir)), ['Chip.tsx']);
    } finally {
      stats.stop();
      lists.stop();
    }
    assert.deepEqual(stats.seen, []);
    assert.deepEqual(lists.seen, []);
  });

  test('the watcher naming a file that came or went forgets the listing of its folder', () => {
    const dir = path.dirname(put('components/Pill/Pill.tsx', 'export const Pill = () => null;\n'));
    S.readCode(dir);
    fs.writeFileSync(path.join(dir, 'Pill.css'), '.ds-pill {}\n');
    assert.deepEqual(Object.keys(S.readCode(dir)), ['Pill.tsx'], 'nothing said it changed yet');
    S.changed(ROOT, rel('components', 'Pill', 'Pill.css'), 'rename');
    assert.deepEqual(Object.keys(S.readCode(dir)), ['Pill.css', 'Pill.tsx']);
    fs.rmSync(path.join(dir, 'Pill.css'));
    S.changed(ROOT, rel('components', 'Pill', 'Pill.css'), 'rename');
    assert.deepEqual(Object.keys(S.readCode(dir)), ['Pill.tsx']);
  });

  test('a folder renamed away forgets every listing and file under it', () => {
    const dir = path.dirname(put('components/Box/Box.tsx', 'export const Box = () => null;\n'));
    assert.equal(S.listArtifacts().length, 0);
    put('components/Box/spec.json', { name: 'Box', kind: 'component', status: 'draft' });
    S.changed(ROOT, rel('components', 'Box', 'spec.json'), 'rename');
    assert.deepEqual(S.listArtifacts().map((a) => a.name), ['Box']);
    fs.renameSync(dir, path.join(ROOT, 'components', 'Crate'));
    S.changed(ROOT, rel('components', 'Box'), 'rename');
    S.changed(ROOT, rel('components', 'Crate'), 'rename');
    assert.deepEqual(S.listArtifacts().map((a) => a.name), ['Crate']);
  });

  test('an item Flipbook makes shows up at once, before the watcher says so', () => {
    assert.deepEqual(S.listArtifacts(), []);
    S.createArtifact('component', 'Tag', 'A tag');
    assert.deepEqual(S.listArtifacts().map((a) => a.name), ['Tag']);
  });

  test('a missing file is read once and then remembered as missing until the watcher names it', () => {
    const file = path.join(ROOT, 'components', 'Chip', 'checks.json');
    assert.equal(S.readText(file), null);
    const reads = counting('readFileSync');
    try {
      assert.equal(S.readText(file), null);
      assert.equal(S.readJson(file, 'none'), 'none');
      assert.equal(S.readJson(file, 'none'), 'none');
    } finally {
      reads.stop();
    }
    assert.equal(reads.seen.filter((f) => f === file).length, 1, 'the JSON read looks once; the text read not again');
    put('components/Chip/checks.json', { findings: [] });
    assert.equal(S.readText(file), null, 'nothing said it came yet');
    S.changed(ROOT, rel('components', 'Chip', 'checks.json'), 'rename');
    assert.deepEqual(S.readJson(file, null), { findings: [] });
  });

  test('a file Flipbook writes is read back at once, though it was missing before', () => {
    const file = path.join(ROOT, 'product.md');
    assert.equal(S.getProduct(), '');
    S.saveProduct('A shop for plants.');
    assert.equal(S.readText(file), 'A shop for plants.\n');
  });

  test('blob and history files are forgotten one by one', () => {
    const blob = path.join(ROOT, 'versions', 'blobs', 'abc.css');
    put('versions/blobs/abc.css', 'a');
    assert.equal(S.readText(blob), 'a');
    fs.rmSync(blob);
    S.changed(ROOT, rel('versions', 'blobs', 'abc.css'), 'rename');
    assert.equal(S.readText(blob), null);
    const step = path.join(ROOT, 'runs', '.history', 'x.json');
    put('runs/.history/x.json', { refs: {} });
    assert.deepEqual(S.readJson(step, null), { refs: {} });
    put('runs/.history/x.json', { refs: { a: 1 } });
    S.changed(ROOT, rel('runs', '.history', 'x.json'), 'rename');
    assert.deepEqual(S.readJson(step, null), { refs: { a: 1 } });
  });

  test('undo and redo of a new item and a deleted item stay exact', async () => {
    await H.track('New component Chip', () => S.createArtifact('component', 'Chip', 'A chip'));
    put('components/Chip/Chip.tsx', 'export const Chip = () => null;\n');
    S.changed(ROOT, rel('components', 'Chip', 'Chip.tsx'), 'rename');
    await H.track('Deleted Chip', () => A.deleteArtifact('component', 'Chip'));
    assert.equal(fs.existsSync(path.join(ROOT, 'components', 'Chip')), false);
    H.undo();
    assert.equal(fs.readFileSync(path.join(ROOT, 'components', 'Chip', 'Chip.tsx'), 'utf8'), 'export const Chip = () => null;\n');
    assert.deepEqual(S.listArtifacts().map((a) => a.name), ['Chip']);
    H.redo();
    assert.equal(fs.existsSync(path.join(ROOT, 'components', 'Chip')), false);
    assert.deepEqual(S.listArtifacts(), []);
  });

  test('a failed change put back whole leaves no new file behind', async () => {
    await assert.rejects(
      H.atomically(() => {
        S.createArtifact('component', 'Ghost', 'Never kept');
        throw new Error('stop');
      }),
      /stop/,
    );
    assert.equal(fs.existsSync(path.join(ROOT, 'components', 'Ghost', 'spec.json')), false);
    assert.deepEqual(S.listArtifacts(), []);
  });
});

describe('check inputs follow everything they are made from', () => {
  beforeEach(() => {
    resetRoot();
    S.forget();
  });

  test('changing a used component or a token changes the inputs, and nothing else does', () => {
    put('components/Base/spec.json', { name: 'Base', kind: 'component', status: 'approved' });
    put('components/Base/Base.tsx', "import './Base.css';\nexport const Base = () => null;\n");
    put('components/Base/Base.css', '.ds-base { color: var(--color-bg); }\n');
    put('components/Top/spec.json', { name: 'Top', kind: 'component', status: 'approved' });
    put('components/Top/Top.tsx', "import { Base } from '@ds/Base/Base';\nexport const Top = () => <Base />;\n");
    const first = S.checkInputs('component', 'Top');
    assert.deepEqual(S.checkInputs('component', 'Top'), first);
    S.writeText(path.join(ROOT, 'components', 'Base', 'Base.css'), '.ds-base { color: var(--color-accent); }\n');
    const moved = S.checkInputs('component', 'Top');
    assert.notEqual(moved.tokens, first.tokens);
    assert.notEqual(moved.uses, first.uses);
    assert.equal(moved.code, first.code);
    const tokens = S.getTokens().raw;
    S.saveTokens({ ...tokens, color: { ...tokens.color, blue: { ...tokens.color.blue, 600: { $value: '#000000', $type: 'color' } } } });
    assert.notEqual(S.checkInputs('component', 'Top').tokens, moved.tokens);
  });
});

describe('requests that change no versioned file skip the version sync', () => {
  beforeEach(() => {
    resetRoot();
    fs.rmSync(path.join(ROOT, 'versions'), { recursive: true, force: true });
    S.forget();
    V.forgetSyncs();
  });

  function middleware() {
    const handler = versionsMiddleware();
    return async (method, url) => {
      const req = { method, url, headers: { host: 'localhost' } };
      const res = new EventEmitter();
      let passed = false;
      await handler(req, res, () => void (passed = true));
      res.emit('finish');
      return passed;
    };
  }

  const count = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'versions', 'components', 'Chip', 'index.json'), 'utf8')).versions.length;

  test('only the listed routes skip it', async () => {
    put('components/Chip/spec.json', { name: 'Chip', kind: 'component', status: 'approved', props: [] });
    put('components/Chip/Chip.tsx', 'export const Chip = () => null;\n');
    V.syncAll();
    assert.equal(count(), 1);
    const send = middleware();
    put('components/Chip/Chip.tsx', 'export const Chip = () => <b />;\n');
    S.forget();
    assert.equal(await send('POST', '/api/agent/selection'), true);
    assert.equal(count(), 1, 'no version made by the selection');
    assert.equal(await send('POST', '/api/review'), true);
    assert.equal(count(), 2);
  });

  test('the list holds only routes that write no versioned file', () => {
    assert.deepEqual([...KEEPS_VERSIONS].sort(), ['POST /api/agent/checker', 'POST /api/agent/selection', 'POST /api/checks', 'POST /api/flavors/remove', 'POST /api/share', 'POST /api/share/picture', 'POST /api/workspace/forget', 'PUT /api/background-checks', 'PUT /api/flavors']);
  });
});

describe('lucide icon names come from the package entry file', () => {
  test('the names cover every export of lucide-react', () => {
    const names = lucideNames();
    const exported = Object.keys(createRequire(import.meta.url)('lucide-react')).filter((k) => k !== 'module.exports');
    assert.deepEqual(exported.filter((k) => !names.has(k)), []);
    assert.ok(names.has('Check') && names.has('CheckIcon') && names.has('LucideCheck') && names.has('Icon') && names.has('icons'));
  });

  test('every icon file name is in the names, and the names are read without loading the library', () => {
    const entry = fs.readFileSync(path.join(path.dirname(createRequire(import.meta.url).resolve('lucide-react/package.json')), 'dist', 'esm', 'lucide-react.mjs'), 'utf8');
    const names = exportNames(entry);
    for (const icon of iconFiles(entry).keys()) assert.ok(names.has(icon), icon);
  });

  test('the linter still knows a made-up icon from a real one', () => {
    const warnings = lintFiles({ 'X.tsx': "import { Check, NotAnIconAtAll } from 'lucide-react';\nexport const X = () => <Check />;\n" });
    const unknown = warnings.filter((w) => w.rule === 'unknown-icon').map((w) => w.text);
    assert.equal(unknown.length, 1);
    assert.match(unknown[0], /NotAnIconAtAll/);
  });
});
