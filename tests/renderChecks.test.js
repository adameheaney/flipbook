import { resetRoot, put } from './setup.js';
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as S from '../server/store.js';
import { iconsReady } from '../server/checks/lint.js';
import { recordChecks } from '../server/rounds/generate.js';
import { buildPrompt } from '../server/rounds/context.js';
import { checksQuickly, takeJob } from '../src/checks/recheck.ts';

before(async () => {
  resetRoot();
  await iconsReady;
});

const OVERFLOW = { rule: 'overflow', text: '"Long label" runs 66px past a frame 300px wide: it does not wrap, truncate or shrink' };
const CLIPPED = { rule: 'clipped', text: 'In "Default", content is cut off at the edge of its container with nothing to show there is more ("Export" is cut or hidden): let it wrap or shrink, or make it scroll with a visible cue (a fade at the cut edge, a scrollbar, or a "more" control)' };
const CUT = { rule: 'truncation', text: 'In "Removable", "Priority" is cut to "Pr…": fewer than three characters can be read. Give it room (let other parts shrink first, wrap, or scroll with a cue) or drop the part' };

const CSS = '.ds-chip { color: var(--color-accent); white-space: nowrap; }\n';
const setUp = (id, engine = 'agent', extra = {}) => {
  try {
    S.createArtifact('component', 'Chip', 'A chip.');
  } catch {
  }
  put(`runs/${id}/a/Chip.tsx`, 'export function Chip() { return null; }\n');
  put(`runs/${id}/a/Chip.css`, CSS);
  put(`runs/${id}/a/Chip.demo.tsx`, 'export default function Demo() { return null; }\n');
  put(`runs/${id}/a/spec.json`, { name: 'Chip', kind: 'component', states: [{ id: 'default' }], transitions: [] });
  const run = { id, kind: 'component', name: 'Chip', engine, chat: 'c0', createdAt: new Date().toISOString(), picks: [], variants: [{ id: 'a', status: 'ready', warnings: [{ file: 'Chip.css', rule: 'raw-colour', text: 'Raw colour #f00 is not a token' }], ...extra }] };
  S.saveRun(run);
  return run;
};
const variant = (id) => S.getRun(id).variants[0];

describe('findings are kept on the variant', () => {
  test('as warnings with the file "rendered", beside the linter\'s, one of each, and the variant is marked checked', () => {
    setUp('c1');
    const out = recordChecks({ runId: 'c1', variant: 'a', findings: [OVERFLOW, OVERFLOW, CUT, { rule: 'made-up', text: 'x' }, { rule: 'overflow', text: '  ' }, null] });
    assert.deepEqual(out, { ok: true, findings: 2 });
    const v = variant('c1');
    assert.deepEqual(v.warnings, [{ file: 'Chip.css', rule: 'raw-colour', text: 'Raw colour #f00 is not a token' }, { file: 'rendered', ...OVERFLOW }, { file: 'rendered', ...CUT }]);
    assert.ok(v.checked > 0);
  });
  test('a later check of the same variant replaces what the earlier one found', () => {
    recordChecks({ runId: 'c1', variant: 'a', findings: [CLIPPED] });
    assert.deepEqual(variant('c1').warnings.map((w) => w.rule), ['raw-colour', 'clipped']);
    recordChecks({ runId: 'c1', variant: 'a', findings: [] });
    assert.deepEqual(variant('c1').warnings.map((w) => w.rule), ['raw-colour']);
  });
  test('a variant that is not ready, or a run that is gone, is refused', () => {
    setUp('c2', 'sample', { status: 'generating' });
    assert.throws(() => recordChecks({ runId: 'c2', variant: 'a', findings: [] }), /not ready/);
    assert.throws(() => recordChecks({ runId: 'nope', variant: 'a', findings: [] }), /not found/i);
  });
});

describe('a revision is told what it inherits', () => {
  test('approving a variant carries what rendering found to the approved design', () => {
    setUp('a1');
    recordChecks({ runId: 'a1', variant: 'a', findings: [OVERFLOW, CLIPPED], tokens: S.getTokens().hash });
    S.approveVariant('a1', 'a');
    assert.deepEqual(S.readChecks('component', 'Chip'), [OVERFLOW, CLIPPED]);
  });
  test('a revision of the current design gets them as notes, in the order found', () => {
    recordChecks({ kind: 'component', name: 'Chip', findings: [OVERFLOW, CUT, CLIPPED] });
    const prompt = buildPrompt({ kind: 'component', name: 'Chip', brief: 'Add a subtle border.', index: 0, count: 1, fromCurrent: true });
    assert.match(prompt, /Also noted\. Fix one only in a file the request already changes/);
    assert.ok(prompt.indexOf(OVERFLOW.text) > 0 && prompt.indexOf(OVERFLOW.text) < prompt.indexOf(CUT.text));
    assert.match(buildPrompt({ kind: 'component', name: 'Chip', brief: 'x', index: 0, count: 1, fromCurrent: true }), /## Current version/);
  });
  test('a fresh design is told nothing about the old one', () => {
    assert.doesNotMatch(buildPrompt({ kind: 'component', name: 'Chip', brief: 'A new take.', index: 0, count: 1 }), /Rendering it in a browser/);
  });
  test('findings are for the code they were found in: once the code changes they are no longer passed on', () => {
    put('components/Chip/Chip.css', '.ds-chip { color: var(--color-accent); max-inline-size: 100%; }\n');
    assert.deepEqual(S.readChecks('component', 'Chip'), []);
    assert.doesNotMatch(buildPrompt({ kind: 'component', name: 'Chip', brief: 'x', index: 0, count: 1, fromCurrent: true }), /Rendering it in a browser/);
  });
  test('a picked variant brings its own findings', () => {
    setUp('p1');
    recordChecks({ runId: 'p1', variant: 'a', findings: [CLIPPED] });
    const prompt = buildPrompt({ kind: 'component', name: 'Chip', brief: 'Calmer.', index: 0, count: 1, picks: [{ runId: 'p1', variant: 'a', note: 'This one.' }] });
    assert.match(prompt, /Also noted[^]*content is cut off at the edge of its container/);
  });
  test('asked for on the approved design with nothing found: it is kept as passed, and nothing is passed on', () => {
    recordChecks({ kind: 'component', name: 'Chip', findings: [OVERFLOW] });
    assert.deepEqual(S.checksRecord('component', 'Chip'), [OVERFLOW]);
    assert.deepEqual(recordChecks({ kind: 'component', name: 'Chip', findings: [] }), { ok: true, findings: 0 });
    assert.deepEqual(S.checksRecord('component', 'Chip'), []);
    assert.deepEqual(S.readChecks('component', 'Chip'), []);
    assert.doesNotMatch(buildPrompt({ kind: 'component', name: 'Chip', brief: 'x', index: 0, count: 1, fromCurrent: true }), /Rendering it in a browser/);
  });
  test('a design never rendered in its current code has no record', () => {
    put('components/Chip/Chip.css', '.ds-chip { color: var(--color-bg); }\n');
    assert.equal(S.checksRecord('component', 'Chip'), null);
  });
});

describe('what a check was drawn with', () => {
  test('a check of the approved design keeps the inputs the tab sent', () => {
    const against = S.checkInputs('component', 'Chip');
    recordChecks({ kind: 'component', name: 'Chip', findings: [OVERFLOW], against: { ...against, tokens: 'drawn-earlier' } });
    assert.deepEqual(S.checksState('component', 'Chip').changed, ['tokens']);
    recordChecks({ kind: 'component', name: 'Chip', findings: [OVERFLOW], against });
    assert.equal(S.checksState('component', 'Chip').current, true);
  });

  test('a round variant keeps the tokens it was checked with, and wants a check again when they change', () => {
    const run = setUp('t1');
    const tokens = S.getTokens().hash;
    recordChecks({ runId: run.id, variant: 'a', findings: [], tokens });
    assert.equal(variant(run.id).checkedTokens, tokens);
    assert.equal(S.variantWantsCheck(S.getRun(run.id), variant(run.id)), false);
    assert.equal(S.variantWantsCheck(S.getRun(run.id), variant(run.id), 'other'), true);
  });

  test('approving a variant checked with other tokens leaves the design out of date', () => {
    const run = setUp('t2');
    recordChecks({ runId: run.id, variant: 'a', findings: [], tokens: 'other' });
    S.approveVariant(run.id, 'a');
    assert.deepEqual(S.checksState('component', 'Chip').changed, ['tokens']);
    const fresh = setUp('t3');
    recordChecks({ runId: fresh.id, variant: 'a', findings: [], tokens: S.getTokens().hash });
    S.approveVariant(fresh.id, 'a');
    assert.equal(S.checksState('component', 'Chip').current, true);
  });

  test('approving a variant checked before checks kept their tokens leaves the design out of date', () => {
    const run = setUp('t4');
    recordChecks({ runId: run.id, variant: 'a', findings: [OVERFLOW] });
    assert.equal(variant(run.id).checkedTokens, undefined);
    S.approveVariant(run.id, 'a');
    assert.deepEqual(S.checksState('component', 'Chip').changed, ['tokens']);
    assert.equal(S.checksRecord('component', 'Chip'), null);
  });

  test('a check that lands after the design changed is dropped as stale, and the code is not stamped on it', () => {
    setUp('r1');
    S.approveVariant('r1', 'a');
    recordChecks({ kind: 'component', name: 'Chip', findings: [] });
    const due = S.checkInputs('component', 'Chip');
    assert.equal(typeof due.code, 'string');
    put('components/Chip/Chip.tsx', 'export function Chip() { return <b />; }\n');
    S.saveChecks('component', 'Chip', [], true);
    assert.deepEqual(recordChecks({ kind: 'component', name: 'Chip', findings: [OVERFLOW], against: due }), { ok: true, findings: 0, stale: true });
    const state = S.checksState('component', 'Chip');
    assert.equal(state.current, true);
    assert.deepEqual(state.findings, []);
    assert.equal(S.readJson(`${S.artifactDir('component', 'Chip')}/checks.json`, {}).against.code, undefined, 'the code is kept beside the inputs, not in them');
  });

  test('a check posted for an item that was renamed or deleted is refused and makes no folder', () => {
    S.createArtifact('component', 'Gone', 'Soon gone.');
    put('components/Gone/Gone.tsx', 'export function Gone() { return null; }\n');
    const due = S.checkInputs('component', 'Gone');
    fs.rmSync(S.artifactDir('component', 'Gone'), { recursive: true });
    S.forget();
    assert.throws(() => recordChecks({ kind: 'component', name: 'Gone', findings: [], against: due }), /not found/);
    assert.throws(() => S.saveChecks('component', 'Gone', [OVERFLOW], true), /not found/);
    assert.equal(fs.existsSync(S.artifactDir('component', 'Gone')), false);
  });

  test('a landed port is checked once, and not again on every tokens change', () => {
    const run = setUp('i1');
    S.saveRun({ ...S.getRun(run.id), import: { from: 'repo' }, approved: 'a' });
    assert.equal(S.variantWantsCheck(S.getRun(run.id), variant(run.id)), true);
    recordChecks({ runId: run.id, variant: 'a', findings: [], tokens: 'older' });
    assert.equal(S.variantWantsCheck(S.getRun(run.id), variant(run.id)), false);
    assert.equal(S.variantWantsCheck(S.getRun(run.id), variant(run.id), 'newer'), false);
  });
});

test('linked components are checked several at once, and one that did not draw gets a full check on its own', () => {
  const job = (name, more = {}) => ({ kind: 'component', name, against: {}, key: name, ...more });
  const queue = ['A', 'B', 'C', 'D', 'E', 'F'].map((n) => job(n, { linked: true }));
  const slow = (j) => j.name === 'B';
  const name = (j) => j?.name ?? null;
  assert.deepEqual([0, 1, 2, 3, 4].map((running) => name(takeJob(queue, running, slow))), ['A', 'C', 'D', 'E', 'F']);
  assert.equal(takeJob(queue, 5, slow), null, 'the one that failed waits until nothing else runs');
  assert.equal(name(takeJob(queue, 0, slow)), 'B');
  assert.equal(name(takeJob([job('Own'), job('A', { linked: true })], 0)), 'Own');
  assert.equal(checksQuickly({ linked: true }, 0), true);
  assert.equal(checksQuickly({ linked: true }, 1), false);
  assert.equal(checksQuickly({}, 0), false);
});
