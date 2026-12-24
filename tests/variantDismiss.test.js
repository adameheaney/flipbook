import { put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const S = await import('../server/store.js');
const G = await import('../server/rounds/generate.js');

const ROUND = '20261214000002-pane';

function seed(variants) {
  resetRoot();
  S.init();
  S.createArtifact('component', 'Panel', 'A panel.');
  put(`runs/${ROUND}/run.json`, { id: ROUND, kind: 'component', name: 'Panel', brief: 'x', picks: [], createdAt: '2026-12-14T00:00:02Z', planned: variants.length, plan: variants.map((v) => ({ id: v.id, name: v.id, idea: '', axes: [] })), variants });
  for (const v of variants) put(`runs/${ROUND}/${v.id}/Panel.tsx`, 'export function Panel() { return null; }');
}

describe('dismissing one variant', () => {
  beforeEach(() => seed([{ id: 'a', status: 'ready' }, { id: 'b', status: 'ready', alike: { like: 'a', same: ['layout'] } }, { id: 'c', status: 'error' }]));

  test('takes it out of the round, keeps its files, and leaves the others', () => {
    const out = G.dismissVariant(ROUND, 'a');
    assert.equal(out.round, false);
    const run = S.getRun(ROUND);
    assert.deepEqual(run.variants.map((v) => v.id), ['b', 'c']);
    assert.deepEqual(run.plan.map((p) => p.id), ['b', 'c']);
    assert.equal(run.planned, 3, 'the planned size stays, so flavors spread by letter do not shift');
    assert.equal(run.variants[0].alike, undefined, 'nothing still points at the dismissed variant');
    assert.equal(fs.existsSync(path.join(S.getRoot(), 'runs', ROUND, 'a', 'Panel.tsx')), true);
    assert.equal(fs.existsSync(path.join(S.getRoot(), 'runs', ROUND, 'b', 'Panel.tsx')), true);
  });

  test('is refused while a refine built on it is still to be written', () => {
    put('runs/20261214000009-refi/run.json', { id: '20261214000009-refi', kind: 'component', name: 'Panel', brief: 'y', picks: [{ runId: ROUND, variant: 'a', note: '' }], createdAt: '2026-12-14T00:00:09Z', variants: [{ id: 'a', status: 'generating' }] });
    assert.throws(() => G.dismissVariant(ROUND, 'a'), /refine built on variant A/);
    G.dismissVariant(ROUND, 'b');
  });

  test('a failed variant can be dismissed too', () => {
    G.dismissVariant(ROUND, 'c');
    assert.deepEqual(S.getRun(ROUND).variants.map((v) => v.id), ['a', 'b']);
  });

  test('the last one left takes the round with it', () => {
    G.dismissVariant(ROUND, 'a');
    G.dismissVariant(ROUND, 'c');
    const out = G.dismissVariant(ROUND, 'b');
    assert.equal(out.round, true);
    assert.throws(() => S.getRun(ROUND), /Run not found/);
  });

  test('a variant your agent has not written yet can be dismissed, and so can a stopped one, but none once the round is decided', () => {
    seed([{ id: 'a', status: 'ready' }, { id: 'b', status: 'generating' }, { id: 'c', status: 'stopped' }]);
    G.dismissVariant(ROUND, 'c');
    G.dismissVariant(ROUND, 'b');
    assert.deepEqual(S.getRun(ROUND).variants.map((v) => v.id), ['a']);
    seed([{ id: 'a', status: 'ready' }, { id: 'b', status: 'ready' }]);
    const run = S.getRun(ROUND);
    S.saveRun({ ...run, approved: 'b' });
    assert.throws(() => G.dismissVariant(ROUND, 'a'), /waiting for a decision/);
    assert.throws(() => G.dismissVariant(ROUND, 'z'), /waiting for a decision|does not exist/);
  });
});

describe('dismissing the round that made an empty draft', () => {
  const H = () => import('../server/history/history.js');

  test('deletes the draft too, in one step that Undo takes back whole', async () => {
    resetRoot();
    S.init();
    S.saveTokens({ color: { bg: { $value: '#ffffff', $type: 'color' } } });
    S.createArtifact('component', 'Badge', '');
    const run = G.startRun({ kind: 'component', name: 'Badge', brief: 'A badge.', count: 1, created: true });
    assert.equal(S.getRun(run.id).created, true);
    const { track, undo } = await H();
    const out = await track('Dismissed a round of Badge', () => G.dismissRun(run.id), [], { runDirs: [run.id] });
    assert.equal(out.removed, 'Badge');
    assert.throws(() => S.getArtifact('component', 'Badge'), /not found/);
    assert.throws(() => S.getRun(run.id), /Run not found/);
    undo();
    S.forget();
    assert.equal(S.getArtifact('component', 'Badge').spec.status, 'draft');
    assert.equal(S.getRun(run.id).id, run.id);
  });

  test('leaves a design the person made, or one with something in it', () => {
    resetRoot();
    S.init();
    S.saveTokens({ color: { bg: { $value: '#ffffff', $type: 'color' } } });
    S.createArtifact('component', 'Badge', '');
    const mine = G.startRun({ kind: 'component', name: 'Badge', brief: 'A badge.', count: 1 });
    assert.equal(G.dismissRun(mine.id).removed, null);
    const made = G.startRun({ kind: 'component', name: 'Badge', brief: 'A badge.', count: 1, created: true });
    S.saveSpec('component', 'Badge', { ...S.getArtifact('component', 'Badge').spec, examples: [{ id: 'x', label: 'X', props: {} }] });
    assert.equal(G.dismissRun(made.id).removed, null);
    assert.ok(S.getArtifact('component', 'Badge'));
  });
});
