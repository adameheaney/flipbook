import { ROOT, put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import * as St from '../server/storage.js';
import { answer } from '../server/mcp/server.js';
import { dismissRun, dismissVariant } from '../server/rounds/generate.js';
import { flavorsOfPicks } from '../server/directions/flavors.js';

const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const stored = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'runs', id, 'run.json'), 'utf8'));
const live = (id) => S.getRun(id).variants.map((v) => v.id);

function variantFiles(id, letter, name = 'Chip') {
  put(`runs/${id}/${letter}/${name}.tsx`, `export const ${name} = () => null;\n`);
  put(`runs/${id}/${letter}/${name}.css`, `.ds-chip { color: var(--color-bg); }\n`);
  put(`runs/${id}/${letter}/spec.json`, { description: `Look ${letter}`, states: [{ id: 'default' }], transitions: [] });
}

function round(id = 'r1', statuses = { a: 'ready', b: 'ready', c: 'ready' }, extra = {}) {
  try {
    S.getArtifact('component', 'Chip');
  } catch {
    S.createArtifact('component', 'Chip');
  }
  const variants = Object.entries(statuses).map(([letter, status]) => ({ id: letter, status, notes: `Look ${letter}`, ...(status === 'generating' ? { startedAt: 1 } : { finishedAt: 2 }) }));
  S.saveStoredRun({ id, kind: 'component', name: 'Chip', brief: 'b', engine: 'agent', picks: [], createdAt: '2026-01-01T00:00:00Z', variants, ...extra });
  for (const [letter, status] of Object.entries(statuses)) if (status === 'ready') variantFiles(id, letter);
}

const approve = (id, letter) => H.track(`Approved variant ${letter.toUpperCase()}`, () => S.approveVariant(id, letter), [id]);

function fresh() {
  resetRoot();
  for (const f of ['versions', 'decisions.jsonl']) fs.rmSync(path.join(ROOT, f), { recursive: true, force: true });
  S.forget();
}

describe('approving a variant removes the round\'s other variants', () => {
  beforeEach(fresh);

  test('the others are marked dropped in run.json, their folders stay, and every reader of runs leaves them out', async () => {
    round();
    await approve('r1', 'b');
    assert.deepEqual(stored('r1').variants.map((v) => [v.id, v.dropped ?? false]), [['a', true], ['b', false], ['c', true]]);
    assert.ok(exists('runs/r1/a/Chip.tsx') && exists('runs/r1/c/Chip.tsx'), 'the folders stay until the approval can no longer be undone');
    assert.deepEqual(live('r1'), ['b']);
    assert.deepEqual(S.listAllRuns().find((r) => r.id === 'r1').variants.map((v) => v.id), ['b']);
    assert.deepEqual(S.listRuns('component', 'Chip')[0].variants.map((v) => v.id), ['b']);
    assert.deepEqual(S.runsSince('').runs.find((r) => r.id === 'r1').variants.map((v) => v.id), ['b'], 'the app never receives them');
    assert.ok(!JSON.stringify(S.runsSince('')).includes('"dropped"'));
  });

  test('the app gets a consistent round: no planned slots, plan lines or recommendation of dropped variants, while the file keeps them', async () => {
    const plan = ['a', 'b', 'c'].map((x) => ({ id: x, name: `Name ${x}`, idea: '', axes: [] }));
    round('r1', { a: 'ready', b: 'ready', c: 'ready' }, { planned: 3, plan, recommend: { variant: 'a', why: 'w', at: 1 }, flavors: [{ id: 'editorial', name: 'Editorial' }, { id: 'brutalist', name: 'Brutalist' }, { id: 'swiss', name: 'Swiss' }] });
    const before = flavorsOfPicks([{ runId: 'r1', variant: 'c' }], S.getStoredRun);
    await approve('r1', 'b');
    const sent = S.runsSince('').runs.find((r) => r.id === 'r1');
    assert.equal(sent.planned, 1, 'Home draws no slots for removed variants');
    assert.deepEqual(sent.plan.map((p) => p.id), ['b']);
    assert.equal(sent.recommend, undefined);
    assert.equal(sent.aside, 2, 'the app hears how many were not picked');
    S.saveRun({ ...S.getRun('r1'), note: 'later' });
    const file = stored('r1');
    assert.equal(file.planned, 3);
    assert.equal(file.aside, undefined);
    assert.deepEqual(file.plan.map((p) => p.id), ['a', 'b', 'c'], 'a writer of the live view keeps the plan lines of dropped variants');
    assert.equal(file.recommend.variant, 'a');
    assert.deepEqual(flavorsOfPicks([{ runId: 'r1', variant: 'c' }], S.getStoredRun), before, 'directions are still spread over every letter');
    H.undo();
    assert.deepEqual(S.runsSince('').runs.find((r) => r.id === 'r1').plan.map((p) => p.id), ['a', 'b', 'c']);
  });

  test('a writer that saves the run it read keeps the dropped variants, in their place', async () => {
    round();
    await approve('r1', 'b');
    S.saveRun({ ...S.getRun('r1'), note: 'later' });
    assert.deepEqual(stored('r1').variants.map((v) => [v.id, v.dropped ?? false]), [['a', true], ['b', false], ['c', true]]);
    const stale = S.getStoredRun('r1');
    for (const v of stale.variants) delete v.dropped;
    S.saveRun(stale);
    assert.deepEqual(live('r1'), ['b'], 'a stale copy cannot bring a dropped variant back');
  });

  test('a variant still being written is stopped and dropped; undo brings it back stopped, so nothing is stuck writing, and redo drops it again', async () => {
    round('r1', { a: 'ready', b: 'generating' });
    await approve('r1', 'a');
    const b = stored('r1').variants.find((v) => v.id === 'b');
    assert.equal(b.dropped, true);
    assert.equal(b.status, 'stopped');
    assert.equal(S.isGenerating(), false);
    H.undo();
    const back = stored('r1').variants.find((v) => v.id === 'b');
    assert.equal(back.status, 'stopped');
    assert.equal(back.dropped, undefined);
    assert.ok(back.finishedAt > 0);
    assert.equal(S.isGenerating(), false);
    H.redo();
    assert.equal(stored('r1').variants.find((v) => v.id === 'b').dropped, true);
  });

  test('a variant finished after the undo is left alone by redo and by the next undo', async () => {
    round('r1', { a: 'ready', b: 'generating' });
    await approve('r1', 'a');
    H.undo();
    const run = S.getRun('r1');
    Object.assign(run.variants.find((v) => v.id === 'b'), { status: 'ready', finishedAt: 99 });
    S.saveRun(run);
    H.redo();
    assert.equal(S.getRun('r1').approved, 'a');
    const b = stored('r1').variants.find((v) => v.id === 'b');
    assert.deepEqual([b.status, b.dropped, b.finishedAt], ['ready', undefined, 99], 'the finished design is not stopped or dropped over');
    H.undo();
    const again = stored('r1').variants.find((v) => v.id === 'b');
    assert.deepEqual([again.status, again.finishedAt], ['ready', 99]);
  });

  test('a round approved before this change keeps its other variants', () => {
    round('r1', { a: 'ready', b: 'ready' }, { approved: 'a' });
    assert.deepEqual(live('r1'), ['a', 'b']);
  });

  test('approving another variant of the same run, from a tab that still had it, replaces the approval and drops the first', async () => {
    round();
    await approve('r1', 'a');
    await approve('r1', 'c');
    assert.deepEqual(live('r1'), ['c']);
    assert.deepEqual(S.getArtifact('component', 'Chip').spec.approvedFrom, { run: 'r1', variant: 'c' });
    H.undo();
    assert.deepEqual(live('r1'), ['a']);
    H.undo();
    assert.deepEqual(live('r1'), ['a', 'b', 'c']);
  });
});

describe('undo and redo of the approval', () => {
  beforeEach(fresh);

  test('undo reopens the round with all its variants, redo removes them again', async () => {
    round();
    await approve('r1', 'b');
    H.undo();
    assert.equal(S.getRun('r1').approved, undefined);
    assert.deepEqual(live('r1'), ['a', 'b', 'c']);
    assert.ok(stored('r1').variants.every((v) => v.dropped === undefined));
    assert.equal(S.getArtifact('component', 'Chip').spec.status, 'draft');
    H.redo();
    assert.equal(S.getRun('r1').approved, 'b');
    assert.deepEqual(live('r1'), ['b']);
    H.undo();
    assert.deepEqual(live('r1'), ['a', 'b', 'c']);
  });
});

describe('options that were not picked are kept', () => {
  beforeEach(fresh);

  const steps = async (n) => {
    for (let i = 0; i < n; i += 1) await H.track(`Step ${i}`, () => S.saveProduct(`Text ${i}`));
  };

  test('they and their folders stay after the approval falls out of the undo history', async () => {
    round();
    await approve('r1', 'b');
    await steps(41);
    assert.deepEqual(stored('r1').variants.map((v) => v.id), ['a', 'b', 'c']);
    assert.ok(exists('runs/r1/a/Chip.tsx') && exists('runs/r1/c/Chip.tsx'));
    assert.deepEqual(live('r1'), ['b']);
  });

  test('an approval cut off the redo branch was undone, so its variants are back and nothing is deleted', async () => {
    round();
    await approve('r1', 'b');
    H.undo();
    await steps(41);
    assert.deepEqual(live('r1'), ['a', 'b', 'c']);
    assert.ok(exists('runs/r1/a/Chip.tsx') && exists('runs/r1/c/Chip.tsx'));
  });

  test('Clean up keeps one while any step Undo has still records it', async () => {
    round();
    await approve('r1', 'a');
    await approve('r1', 'c');
    await steps(39);
    await St.cleanup();
    assert.ok(!exists('runs/r1/b'), 'recorded by the first approval only');
    assert.ok(exists('runs/r1/a/Chip.tsx'), 'the second approval still records A');
    assert.deepEqual(live('r1'), ['c']);
    await steps(1);
    await St.cleanup();
    assert.ok(!exists('runs/r1/a'));
    assert.deepEqual(stored('r1').variants.map((v) => v.id), ['c']);
  });

  test('Clean up keeps one a refine round was made from until that round is gone', async () => {
    round();
    S.saveStoredRun({ id: 'r2', kind: 'component', name: 'Chip', brief: 'refine', engine: 'agent', picks: [{ runId: 'r1', variant: 'a', note: 'this' }], createdAt: '2026-01-02T00:00:00Z', variants: [{ id: 'a', status: 'ready' }] });
    await approve('r1', 'b');
    await steps(40);
    await St.cleanup();
    assert.deepEqual(stored('r1').variants.map((v) => [v.id, v.dropped ?? false]), [['a', true], ['b', false]]);
    assert.ok(exists('runs/r1/a/Chip.tsx'));
    assert.equal(St.cleanupPlan().items.find((i) => i.id === 'unpicked').count, 0);
    fs.rmSync(path.join(ROOT, 'runs', 'r2'), { recursive: true, force: true });
    S.forget();
    assert.equal(St.cleanupPlan().items.find((i) => i.id === 'unpicked').count, 1);
  });
});

describe('Clean up and dropped variants', () => {
  beforeEach(fresh);

  test('Clean up leaves variants an Undo can still bring back', async () => {
    round();
    await approve('r1', 'b');
    assert.equal((await St.usage()).cleanup.items.find((i) => i.id === 'unpicked'), undefined);
    await St.cleanup();
    assert.ok(exists('runs/r1/a/Chip.tsx') && exists('runs/r1/c/Chip.tsx'));
    H.undo();
    assert.deepEqual(live('r1'), ['a', 'b', 'c']);
  });

  test('Clean up deletes the ones no Undo can bring back', async () => {
    round('r1', { a: 'ready', b: 'ready', c: 'ready' }, { recommend: { variant: 'a', why: 'w', at: 1 }, plan: ['a', 'b', 'c'].map((id) => ({ id, name: id, idea: '', axes: [] })) });
    S.saveStoredRun({ id: 'r2', kind: 'component', name: 'Chip', brief: 'refine', engine: 'agent', picks: [{ runId: 'r1', variant: 'a', note: 'this' }], createdAt: '2026-01-02T00:00:00Z', variants: [{ id: 'a', status: 'ready' }] });
    await approve('r1', 'b');
    for (let i = 0; i < 40; i += 1) await H.track(`Step ${i}`, () => S.saveProduct(`Text ${i}`));
    await St.cleanup();
    assert.ok(exists('runs/r1/a') && !exists('runs/r1/c'), 'A is kept for the refine round');
    fs.rmSync(path.join(ROOT, 'runs', 'r2'), { recursive: true, force: true });
    S.forget();
    const item = (await St.usage()).cleanup.items.find((i) => i.id === 'unpicked');
    assert.equal(item.count, 1);
    assert.equal(item.label, '1 option you did not pick');
    assert.ok(item.bytes > 0);
    await St.cleanup();
    assert.ok(!exists('runs/r1/a'));
    assert.deepEqual(stored('r1').variants.map((v) => v.id), ['b']);
    assert.equal(stored('r1').recommend, undefined, 'a recommendation of a deleted variant goes with it');
    assert.deepEqual(stored('r1').plan.map((p) => p.id), ['b']);
  });

  test('without dropped variants the line is empty', async () => {
    round();
    assert.equal((await St.usage()).cleanup.items.find((i) => i.id === 'unpicked'), undefined);
  });
});

describe('your agent never sees dropped variants', () => {
  beforeEach(fresh);
  let id = 1;
  const call = async (name, args) => (await answer({ jsonrpc: '2.0', id: id++, method: 'tools/call', params: { name, arguments: args } })).result;
  const json = (result) => JSON.parse(result.content.find((c) => c.type === 'text').text);

  test('flipbook_approve says what left the round; flipbook_read and flipbook_overview list only what is left', async () => {
    round('r1', { a: 'ready', b: 'ready', c: 'ready' }, { recommend: { variant: 'a', why: 'w', at: 1 }, plan: ['a', 'b', 'c'].map((x) => ({ id: x, name: x, idea: '', axes: [] })) });
    const out = json(await call('flipbook_approve', { runId: 'r1', variant: 'b' }));
    assert.match(out.removed, /\(A, C\) are not picked/);
    const read = json(await call('flipbook_read', { runId: 'r1' }));
    assert.deepEqual(read.round.variants.map((v) => v.id), ['b']);
    assert.deepEqual(read.plan.map((p) => p.id), ['b']);
    assert.equal(read.round.recommend, undefined);
    assert.equal((await call('flipbook_read', { runId: 'r1', variant: 'a' })).isError, true);
    assert.equal((await call('flipbook_approve', { runId: 'r1', variant: 'c' })).isError, true);
    const recent = json(await call('flipbook_overview', {})).recentRounds.find((r) => r.id === 'r1');
    assert.deepEqual(recent.variants.map((v) => v.id), ['b']);
    const refine = await call('flipbook_start_round', { kind: 'component', name: 'Chip', brief: 'again', picks: [{ runId: 'r1', variant: 'a' }] });
    assert.equal(refine.isError, true);
    assert.match(refine.content[0].text, /was not picked when that round was decided/);
  });
});

describe('a variant a refine round was made from', () => {
  beforeEach(fresh);
  const opts = { removeDraft: () => {} };

  function refined() {
    round('r1', { a: 'ready', b: 'ready' });
    S.saveStoredRun({ id: 'r2', kind: 'component', name: 'Chip', brief: 'refine', engine: 'agent', picks: [{ runId: 'r1', variant: 'a', note: 'this' }], createdAt: '2026-01-02T00:00:00Z', variants: [{ id: 'a', status: 'ready' }] });
    variantFiles('r2', 'a');
  }

  test('cannot be dismissed while that round is there, alone or with its round', () => {
    refined();
    assert.throws(() => dismissVariant('r1', 'a', opts), { status: 409, message: 'Round 2 was made from variant A. Dismiss round 2 first, or keep A.' });
    assert.throws(() => dismissRun('r1', opts), { status: 409 });
    assert.ok(exists('runs/r1/a/Chip.tsx'));
    dismissVariant('r1', 'b', opts);
    assert.deepEqual(live('r1'), ['a']);
  });

  test('can be dismissed once that round is dismissed', () => {
    refined();
    dismissRun('r2', opts);
    dismissVariant('r1', 'a', opts);
    assert.deepEqual(live('r1'), ['b']);
  });

  test('a round whose picks name its own variants can still be dismissed', () => {
    round('r1', { a: 'ready' }, { picks: [{ runId: 'r1', variant: 'a' }] });
    dismissRun('r1', opts);
    assert.throws(() => S.getRun('r1'), /Run not found/);
  });
});

describe('a decided round is not written to', () => {
  beforeEach(fresh);

  test('flipbook_write_variant with a plan on an approved round changes nothing', async () => {
    round('r1', { a: 'ready', b: 'ready' }, { plan: [{ id: 'a', name: 'Old', idea: '', axes: [] }] });
    await approve('r1', 'a');
    const out = (await answer({ jsonrpc: '2.0', id: 99, method: 'tools/call', params: { name: 'flipbook_write_variant', arguments: { runId: 'r1', variant: 'a', plan: 'A: New: changed.' } } })).result;
    assert.equal(out.isError, true);
    assert.equal(stored('r1').plan[0].name, 'Old');
  });

  test('an approval that cannot be logged leaves the round undecided, with its comments', async () => {
    fresh();
    round('r1', { a: 'ready', b: 'ready', c: 'generating' });
    const call = async (name, args) => (await answer({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
    S.saveComments('r1', [{ id: 'c1', messages: [{ text: 'Bigger' }] }]);
    const append = fs.appendFileSync;
    fs.appendFileSync = (file) => {
      throw Object.assign(new Error('EPERM'), { code: 'EPERM', syscall: 'open', path: file });
    };
    try {
      assert.equal((await call('flipbook_approve', { runId: 'r1', variant: 'b' })).isError, true);
    } finally {
      fs.appendFileSync = append;
    }
    S.forget();
    assert.equal(stored('r1').approved, undefined);
    assert.equal(stored('r1').variants.find((v) => v.id === 'c').status, 'generating');
    assert.equal(S.readComments('r1').length, 1);
    assert.equal((await call('flipbook_approve', { runId: 'r1', variant: 'b' })).isError ?? false, false);
  });
});
