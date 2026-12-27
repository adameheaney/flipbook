import { ROOT, put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';

function round() {
  S.createArtifact('component', 'Chip');
  S.saveRun({ id: 'r1', kind: 'component', name: 'Chip', brief: 'b', createdAt: '2026-01-01T00:00:00Z', variants: [{ id: 'a', status: 'ready' }] });
  put('runs/r1/a/Chip.tsx', 'export const Chip = () => null;\n');
  put('runs/r1/a/Chip.css', '.ds-chip { color: var(--color-bg); }\n');
  put('runs/r1/a/spec.json', { description: 'New', states: [{ id: 'default' }], transitions: [] });
}

describe('history: approvals', () => {
  beforeEach(() => {
    resetRoot();
    fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  });

  test('undoing an approval reopens its round, and redo approves it again', async () => {
    round();
    await H.track('Approved variant A', () => S.approveVariant('r1', 'a'), ['r1']);
    assert.equal(S.getRun('r1').approved, 'a');
    assert.equal(S.getArtifact('component', 'Chip').spec.status, 'approved');

    H.undo();
    assert.equal(S.getRun('r1').approved, undefined, 'the round is open again');
    assert.equal(S.getArtifact('component', 'Chip').spec.status, 'draft');
    assert.equal(S.getArtifact('component', 'Chip').hasCode, false);

    H.redo();
    assert.equal(S.getRun('r1').approved, 'a');
    assert.equal(S.getArtifact('component', 'Chip').spec.status, 'approved');
  });

  test('only the approved variant of the run is put back, not the rest of the run', async () => {
    round();
    await H.track('Approved variant A', () => S.approveVariant('r1', 'a'), ['r1']);
    S.saveRun({ ...S.getRun('r1'), note: 'later' });
    H.undo();
    const run = S.getRun('r1');
    assert.equal(run.approved, undefined);
    assert.equal(run.note, 'later', 'a later change to the run survives the undo');
  });

  test('a run that is gone by the time of the undo is skipped', async () => {
    round();
    await H.track('Approved variant A', () => S.approveVariant('r1', 'a'), ['r1']);
    fs.rmSync(path.join(ROOT, 'runs', 'r1'), { recursive: true, force: true });
    assert.doesNotThrow(() => H.undo());
    assert.equal(S.getArtifact('component', 'Chip').spec.status, 'draft');
  });

  test('a bad run id is ignored', async () => {
    round();
    await H.track('Approved variant A', () => S.approveVariant('r1', 'a'), ['../evil', 'r1']);
    H.undo();
    assert.equal(S.getRun('r1').approved, undefined);
  });
});

describe('history: an approval by the agent after the step', () => {
  beforeEach(() => {
    resetRoot();
    fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  });
  const css = path.join(ROOT, 'components', 'Chip', 'Chip.css');
  const spec = () => S.getArtifact('component', 'Chip').spec;
  const agentRevises = () => {
    S.saveRun({ id: 'r2', kind: 'component', name: 'Chip', brief: 'b', createdAt: '2026-01-02T00:00:00Z', variants: [{ id: 'a', status: 'ready' }] });
    put('runs/r2/a/Chip.tsx', 'export const Chip = () => null;\n');
    put('runs/r2/a/Chip.css', '.ds-chip { color: var(--color-text); }\n');
    put('runs/r2/a/spec.json', { description: 'New', states: [{ id: 'default' }], transitions: [] });
    S.approveVariant('r2', 'a');
  };

  test('undo and redo of a review keep which round the design came from', async () => {
    round();
    S.approveVariant('r1', 'a');
    await H.track('Reviewed Chip', () => S.markReviewed('component', 'Chip'));
    agentRevises();
    const now = spec();
    const text = fs.readFileSync(path.join(ROOT, 'components', 'Chip', 'spec.json'), 'utf8');
    assert.deepEqual(now.approvedFrom, { run: 'r2', variant: 'a' });
    H.undo();
    assert.deepEqual(spec(), now);
    H.redo();
    assert.deepEqual(spec(), now);
    assert.equal(fs.readFileSync(path.join(ROOT, 'components', 'Chip', 'spec.json'), 'utf8').endsWith('}\n'), text.endsWith('}\n'));
    assert.match(fs.readFileSync(css, 'utf8'), /--color-text/);
  });

  test('the step itself is still taken back', async () => {
    round();
    S.approveVariant('r1', 'a');
    await H.track('Moved Chip to Forms', () => S.setGroup('component', 'Chip', 'Forms'));
    agentRevises();
    assert.equal(spec().group, 'Forms');
    H.undo();
    assert.equal(spec().group, undefined);
    assert.deepEqual(spec().approvedFrom, { run: 'r2', variant: 'a' });
    H.redo();
    assert.equal(spec().group, 'Forms');
    assert.deepEqual(spec().approvedFrom, { run: 'r2', variant: 'a' });
  });
});

describe('history: an action that fails partway', () => {
  beforeEach(() => {
    resetRoot();
    fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  });

  test('what it had already changed is put back, and no step is recorded', async () => {
    S.createArtifact('component', 'Chip');
    const file = path.join(ROOT, 'components', 'Chip', 'spec.json');
    const before = fs.readFileSync(file, 'utf8');

    await assert.rejects(
      H.track('Half a change', () => {
        S.saveSpec('component', 'Chip', { ...S.getArtifact('component', 'Chip').spec, description: 'Changed, then it failed' });
        S.createArtifact('component', 'Leftover');
        throw new Error('failed partway');
      }),
      /failed partway/,
    );
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    assert.equal(fs.existsSync(path.join(ROOT, 'components', 'Leftover', 'spec.json')), false);
    assert.equal(H.history().canUndo, false);
  });
});

describe('history: a file changed outside the undo history since the step', () => {
  beforeEach(() => {
    resetRoot();
    fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  });

  const describeAs = (text) => S.saveSpec('component', 'Chip', { ...S.getArtifact('component', 'Chip').spec, description: text });

  test('undo refuses, names the file, and changes nothing; it works again once the file is back', async () => {
    S.createArtifact('component', 'Chip', 'First');
    await H.track('Described Chip', () => describeAs('Second'));
    const spec = path.join(ROOT, 'components', 'Chip', 'spec.json');
    const ours = fs.readFileSync(spec, 'utf8');
    put('components/Chip/Chip.css', '.ds-chip { color: red; }\n');
    fs.writeFileSync(spec, ours.replace('Second', 'Third, from an editor'));
    S.forget(spec);
    assert.throws(() => H.undo(), (e) => e.status === 409 && e.message === `Can't undo "Described Chip". Chip/spec.json was changed after it, so nothing was changed. Earlier versions are under Versions.`);
    assert.match(fs.readFileSync(spec, 'utf8'), /Third, from an editor/);
    assert.equal(H.history().canUndo, true, 'the step is still there');
    fs.writeFileSync(spec, ours);
    S.forget(spec);
    H.undo();
    assert.equal(S.getArtifact('component', 'Chip').spec.description, 'First');
  });

  test('redo refuses the same way', async () => {
    S.createArtifact('component', 'Chip', 'First');
    await H.track('Described Chip', () => describeAs('Second'));
    H.undo();
    describeAs('Typed by hand');
    assert.throws(() => H.redo(), (e) => e.status === 409 && /Can't redo "Described Chip"\. Chip\/spec\.json was changed since, so/.test(e.message));
    assert.equal(S.getArtifact('component', 'Chip').spec.description, 'Typed by hand');
  });

  test('line endings, a byte order mark, or a file already where the undo would put it are not a change', async () => {
    S.createArtifact('component', 'Chip', 'First');
    put('components/Chip/Chip.css', '.ds-chip {\n  color: red;\n}\n');
    await H.track('Recolored Chip', () => put('components/Chip/Chip.css', '.ds-chip {\n  color: blue;\n}\n'));
    const css = path.join(ROOT, 'components', 'Chip', 'Chip.css');
    fs.writeFileSync(css, '﻿.ds-chip {\r\n  color: blue;\r\n}\r\n');
    H.undo();
    assert.equal(fs.readFileSync(css, 'utf8'), '.ds-chip {\n  color: red;\n}\n');
    H.redo();
    fs.writeFileSync(css, '.ds-chip {\n  color: red;\n}\n');
    H.undo();
    assert.equal(H.history().canRedo, true);
    assert.equal(fs.readFileSync(css, 'utf8'), '.ds-chip {\n  color: red;\n}\n');
  });

  test('with several changed files the first is named and the others are counted, and a spec that no longer parses refuses', async () => {
    S.createArtifact('component', 'Chip', 'First');
    const files = ['A', 'B', 'C', 'D'].map((n) => `components/Chip/Part${n}.css`);
    await H.track('Added parts', () => {
      for (const f of files) put(f, '.x { color: red; }\n');
      describeAs('Second');
    });
    for (const f of files) put(f, '.x { color: green; }\n');
    assert.throws(() => H.undo(), /Added parts"\. PartA\.css and 3 more were changed after it, /);
    for (const f of files) put(f, '.x { color: red; }\n');
    fs.writeFileSync(path.join(ROOT, 'components', 'Chip', 'spec.json'), '{ not json');
    assert.throws(() => H.undo(), /Chip\/spec\.json was changed after it/);
  });

  test('what Flipbook writes on its own without a step (checks, measured widths) does not block an undo', async () => {
    S.createArtifact('component', 'Chip', 'First');
    put('components/Chip/checks.json', { code: 'x', findings: [] });
    await H.track('Described Chip', () => {
      describeAs('Second');
      put('components/Chip/checks.json', { code: 'y', findings: [] });
    });
    put('components/Chip/checks.json', { code: 'z', findings: [{ rule: 'contrast', text: 'low' }] });
    S.saveSpec('component', 'Chip', { ...S.getArtifact('component', 'Chip').spec, contentWidths: { main: 900 } });
    H.undo();
    assert.equal(S.getArtifact('component', 'Chip').spec.description, 'First');
  });
});
