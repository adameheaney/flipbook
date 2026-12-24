import { ROOT, put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import { recordCall, activityList, activityCall, clearCalls, BODIES_KEPT, SMALL_BODY, DROPPED_NOTE, LOG_MAX } from '../server/mcp/agentLog.js';
import { topicOf, snapshot, TOPICS } from '../server/watch.js';
import { flavorCatalog } from '../server/directions/flavors.js';

const DAY_AGO = new Date(Date.now() - 24 * 3600 * 1000);
const age = (dir) => fs.utimesSync(dir, DAY_AGO, DAY_AGO);

describe('folder listings are remembered', () => {
  beforeEach(() => {
    resetRoot();
    S.forget();
  });

  test('a file added outside Flipbook shows up at once', () => {
    const dir = path.dirname(put('components/Chip/Chip.tsx', 'export const Chip = () => null;\n'));
    age(dir);
    assert.deepEqual(Object.keys(S.readCode(dir)), ['Chip.tsx']);
    const before = S.listedFolders();
    assert.deepEqual(Object.keys(S.readCode(dir)), ['Chip.tsx']);
    assert.equal(S.listedFolders(), before, 'the second read uses the remembered listing');
    fs.writeFileSync(path.join(dir, 'Chip.css'), '.ds-chip { color: red; }\n');
    assert.deepEqual(Object.keys(S.readCode(dir)).sort(), ['Chip.css', 'Chip.tsx']);
    fs.rmSync(path.join(dir, 'Chip.css'));
    assert.deepEqual(Object.keys(S.readCode(dir)), ['Chip.tsx']);
  });

  test('a folder changed in the last two seconds is not remembered', () => {
    const dir = path.dirname(put('components/Tag/Tag.tsx', 'export const Tag = () => null;\n'));
    const before = S.listedFolders();
    S.readCode(dir);
    assert.equal(S.listedFolders(), before);
  });

  test('the watcher saying a file came or went forgets the listing, even when the folder time did not move', () => {
    const dir = path.dirname(put('components/Pill/Pill.tsx', 'export const Pill = () => null;\n'));
    age(dir);
    S.readCode(dir);
    fs.writeFileSync(path.join(dir, 'Pill.css'), '.ds-pill {}\n');
    age(dir);
    assert.deepEqual(Object.keys(S.readCode(dir)), ['Pill.tsx'], 'same folder time, so the remembered listing is used');
    S.changed(ROOT, 'components/Pill/Pill.css', 'rename');
    assert.deepEqual(Object.keys(S.readCode(dir)).sort(), ['Pill.css', 'Pill.tsx']);
  });

  test('a folder renamed away forgets the listings under it', () => {
    const dir = path.dirname(put('components/Box/Box.tsx', 'export const Box = () => null;\n'));
    age(dir);
    S.readCode(dir);
    const before = S.listedFolders();
    S.changed(ROOT, 'components/Box', 'rename');
    assert.ok(S.listedFolders() < before);
  });

  test('a deleted folder lists nothing', () => {
    const dir = path.dirname(put('components/Gone/Gone.tsx', 'export const Gone = () => null;\n'));
    age(dir);
    S.readCode(dir);
    fs.rmSync(dir, { recursive: true });
    assert.deepEqual(S.readCode(dir), {});
  });

  test('a new item made outside Flipbook is listed', () => {
    S.createArtifact('component', 'Card');
    age(path.join(ROOT, 'components'));
    assert.deepEqual(S.listArtifacts().map((a) => a.name), ['Card']);
    put('components/Badge/spec.json', { status: 'draft', description: '', props: [], states: [{ id: 'default' }], transitions: [] });
    assert.deepEqual(S.listArtifacts().map((a) => a.name), ['Badge', 'Card']);
  });
});

describe('the rounds the app is sent', () => {
  beforeEach(() => {
    resetRoot();
    S.forget();
  });

  test('leave out what no screen reads, and keep run.json whole', () => {
    const extra = { thinking: 'long thoughts', shotsSent: [{ a: 1 }], preamble: 'p', repair: 'r', repairUsage: { in: 1 }, looked: ['x'] };
    put('runs/r1/run.json', { id: 'r1', kind: 'component', name: 'Chip', createdAt: '2026-01-01', variants: [{ id: 'a', status: 'ready', notes: 'Look a', ...extra }, { id: 'b', status: 'ready', notes: 'Look b' }] });
    const sent = S.runsSince('').runs.find((r) => r.id === 'r1');
    for (const k of S.UNSENT_VARIANT_FIELDS) assert.ok(!(k in sent.variants[0]), k);
    assert.equal(sent.variants[0].notes, 'Look a');
    assert.deepEqual(sent.variants[1], { id: 'b', status: 'ready', notes: 'Look b' });
    assert.equal(S.getRun('r1').variants[0].thinking, 'long thoughts', 'the store still reads them');
    assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, 'runs/r1/run.json'), 'utf8')).variants[0].thinking, 'long thoughts');
  });
});

describe('checksDue', () => {
  beforeEach(() => {
    resetRoot();
    S.forget();
  });

  test('gives what the checks would be measured against, as checkInputs does', () => {
    S.createArtifact('component', 'Chip');
    put('components/Chip/Chip.tsx', 'export const Chip = () => null;\n');
    put('components/Chip/Chip.css', '.ds-chip { color: var(--color-bg); }\n');
    S.saveSpec('component', 'Chip', { ...S.getArtifact('component', 'Chip').spec, status: 'approved' });
    assert.deepEqual(S.checksDue(), [{ kind: 'component', name: 'Chip', against: S.checkInputs('component', 'Chip'), first: true }]);
    const { code, ...against } = S.checkInputs('component', 'Chip');
    S.saveChecks('component', 'Chip', [], true, { code, ...against, tokens: 'old' });
    assert.deepEqual(S.checksDue(), [{ kind: 'component', name: 'Chip', against: S.checkInputs('component', 'Chip') }]);
    S.saveChecks('component', 'Chip', [], true);
    assert.deepEqual(S.checksDue(), []);
  });
});

describe('the call log keeps long bodies only for recent calls', () => {
  const ok = (text) => ({ content: [{ type: 'text', text }] });

  test('older long calls keep their summary and say their body is gone; short ones keep theirs', () => {
    clearCalls();
    const long = 'x'.repeat(SMALL_BODY + 10);
    const first = recordCall({ tool: 'flipbook_read', args: { kind: 'component', name: 'Chip' }, result: ok(long), ms: 1 });
    const short = recordCall({ tool: 'flipbook_overview', args: { n: 1 }, result: ok('small'), ms: 1 });
    for (let i = 0; i < BODIES_KEPT; i++) recordCall({ tool: 'flipbook_guide', args: { i }, result: ok(long), ms: 1 });
    const old = activityCall(first.id);
    assert.equal(old.args, DROPPED_NOTE);
    assert.equal(old.result, '');
    assert.equal(old.summary, 'component Chip');
    assert.equal(old.resultChars, long.length);
    assert.deepEqual(activityCall(short.id).args, { n: 1 });
    const listed = activityList().calls;
    assert.equal(listed.length, BODIES_KEPT + 2);
    assert.ok(listed.every((c) => !('args' in c) && !('result' in c) && !('dropped' in c)));
    const kept = listed.filter((c) => activityCall(c.id).result === long);
    assert.equal(kept.length, BODIES_KEPT);
  });

  test('keeps at most about 4 MB of long bodies, and always the newest', () => {
    clearCalls();
    const huge = 'y'.repeat(190 * 1024);
    const ids = [];
    for (let i = 0; i < BODIES_KEPT; i++) ids.push(recordCall({ tool: 'flipbook_guide', args: { i }, result: ok(huge), ms: 1 }).id);
    const kept = ids.filter((id) => activityCall(id).result === huge);
    assert.ok(kept.length < BODIES_KEPT);
    assert.ok(kept.length * huge.length <= 4 * 1024 * 1024);
    assert.equal(activityCall(ids.at(-1)).result, huge);
    assert.ok(activityList().calls.length <= LOG_MAX);
  });
});

describe('checks.json has a topic of its own', () => {
  beforeEach(() => resetRoot());

  test('topicOf', () => {
    assert.ok(TOPICS.includes('checks'));
    assert.equal(topicOf('components/Chip/checks.json'), 'checks');
    assert.equal(topicOf('pages\\Home\\checks.json'), 'checks');
    assert.equal(topicOf('components/Chip/spec.json'), 'artifacts');
    assert.equal(topicOf('components/Chip'), 'artifacts');
    assert.equal(topicOf('runs/r1/checks.json'), 'runs');
    assert.equal(topicOf('node_modules/.package-lock.json'), 'checks');
    assert.equal(topicOf('package.json'), 'checks');
    assert.equal(topicOf('node_modules/x/index.js'), null);
  });

  test('the polling snapshot keeps checks apart from the items', () => {
    put('components/Chip/spec.json', { status: 'draft' });
    const before = snapshot(ROOT);
    put('components/Chip/checks.json', { findings: [] });
    const after = snapshot(ROOT);
    assert.equal(after.artifacts, before.artifacts);
    assert.notEqual(after.checks, before.checks);
  });

  test('an install changes the checks, not the items, so open tabs check again', () => {
    const before = snapshot(ROOT);
    put('node_modules/.package-lock.json', { stamp: Date.now() });
    const after = snapshot(ROOT);
    assert.equal(after.artifacts, before.artifacts);
    assert.notEqual(after.checks, before.checks);
  });
});

describe('the directions catalog', () => {
  test('gives the same built-in lists each time, with pictures', () => {
    const a = flavorCatalog();
    const b = flavorCatalog();
    assert.equal(a.libraries.list, b.libraries.list);
    assert.equal(a.references.list, b.references.list);
    assert.ok(a.references.list.some((r) => typeof r.image === 'string' && r.image.startsWith('/inspiration/')) || !fs.existsSync(path.resolve('public/inspiration')));
  });
});
