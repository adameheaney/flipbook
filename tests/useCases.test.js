import { resetRoot, put } from './setup.js';
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../server/store.js';
import * as U from '../server/useCases.js';
import * as M from '../src/checks/renderMath.ts';
import { previewKey } from '../src/specProps.ts';
import { readFolder, DESIGN_FORMAT } from '../server/rounds/context.js';
import { recordChecks } from '../server/rounds/generate.js';

const systemPrompt = () => DESIGN_FORMAT;

before(() => resetRoot());

const CASES = [
  [{ id: 'neutral', label: 'Neutral' }, 'use'],
  [{ id: 'destructive', label: 'Destructive' }, 'use'],
  [{ id: 'without-icon', label: 'Without icon' }, 'use'],
  [{ id: 'small', label: 'Small' }, 'use'],
  [{ id: 'long-label', label: 'Long label' }, 'edge'],
  [{ id: 'long-text', label: 'Long title and message' }, 'edge'],
  [{ id: 'very-large', label: 'Very large value' }, 'edge'],
  [{ id: 'overflowing-menu', label: 'Overflowing menu' }, 'edge'],
  [{ id: 'empty', label: 'Empty' }, 'use'],
  [{ id: 'cards-required', label: 'Cards, choice missing' }, 'use'],
  [{ id: 'at-max', label: 'At maximum' }, 'use'],
  [{ id: 'align-edge', label: 'Align to edge' }, 'use'],
  [{ id: 'wrap', label: 'Wrap' }, 'use'],
  [{ id: 'secondary-card', label: 'Secondary on card', note: 'Checks the border on a card surface.' }, 'use'],
  [{ id: 'no-message', label: 'No message' }, 'use'],
  [{ id: 'long-label', label: 'Long label', kind: 'use' }, 'use'],
  [{ id: 'neutral', label: 'Neutral', kind: 'edge' }, 'edge'],
  [{ id: 'neutral', kind: 'other' }, 'use'],
  [null, 'use'],
];

describe('classifying an example', () => {
  test('a kind that was given wins; otherwise the words of its id and label decide, narrowly', () => {
    for (const [e, kind] of CASES) assert.equal(U.exampleKind(e), kind, JSON.stringify(e));
  });
});

describe('keeping the kind and the contract', () => {
  test('a valid kind and non-empty contract text are kept; anything else is dropped', () => {
    const e = U.cleanExample({ id: 'd', label: 'Danger', kind: 'use', when: '  Something failed. ', notFor: '', wording: 3, note: 'n', extra: 1 });
    assert.deepEqual(e, { id: 'd', label: 'Danger', kind: 'use', when: 'Something failed.', note: 'n', extra: 1, props: {} });
    assert.equal(U.cleanExample({ id: 'x', kind: 'sometimes' }).kind, undefined);
    assert.equal(U.cleanExample({ id: 'x', when: 'a'.repeat(900) }).when.length, 400);
  });

  test('readFolder keeps the kind and contract, and an example without them reads as before', () => {
    const spec = { states: [{ id: 'default' }], examples: [{ id: 'danger', kind: 'use', props: { tone: 'danger' }, when: 'Failed.', notFor: 'A warning: use Warning.' }, { id: 'long', kind: 'edge', note: 'Checks wrap.' }, { id: 'old', label: 'Old' }, { id: 'bad', kind: 'nope' }] };
    const files = { 'Chip.tsx': 'export function Chip() { return null; }\n', 'Chip.css': '.ds-chip {}\n', 'Chip.demo.tsx': 'export default function Demo() { return null; }\n' };
    const { spec: out } = readFolder(files, JSON.stringify(spec), 'Chip');
    assert.deepEqual(out.examples[0], { id: 'danger', kind: 'use', props: { tone: 'danger' }, when: 'Failed.', notFor: 'A warning: use Warning.' });
    assert.equal(out.examples[1].kind, 'edge');
    assert.deepEqual(out.examples[2], { id: 'old', label: 'Old', props: {} });
    assert.equal('kind' in out.examples[3], false);
  });
});

describe('which examples a rendered finding is about', () => {
  const SPEC = { examples: [{ id: 'disabled-look', label: 'Disabled' }, { id: 'red', label: 'Red' }], states: [{ id: 'default', label: 'Default' }, { id: 'disabled', label: 'Disabled' }] };

  test('the probe marks the cell\'s id beside its name, and takes the mark out into cells', () => {
    const f = M.takeCells({ rule: 'contrast', text: `"Error" in "Disabled"${M.markCell('disabled')} has 3.2:1 contrast` });
    assert.deepEqual(f, { rule: 'contrast', text: '"Error" in "Disabled" has 3.2:1 contrast', cells: ['disabled'] });
    const two = M.takeCells({ rule: 'overlap', text: `In "A"${M.markCell('a')}, x is covered by something from "B"${M.markCell('b')}${M.markCell('a')}` });
    assert.deepEqual(two.cells, ['a', 'b'], 'each once, in order');
    assert.deepEqual(M.takeCells({ rule: 'render-error', text: 'It did not render' }), { rule: 'render-error', text: 'It did not render' });
    assert.deepEqual(M.takeCells({ rule: 'dead-control', text: 'x', cells: ['pressed'] }).cells, ['pressed'], 'cells already given are kept');
    assert.equal(M.markCell(null), '');
  });

  test('the server keeps only ids the rendered spec has, each once', () => {
    assert.deepEqual(U.cleanCells(['disabled', 'disabled', 'gone', 3, 'red'], SPEC), ['disabled', 'red']);
    assert.deepEqual(U.cleanCells(undefined, SPEC), []);
    assert.deepEqual(U.cleanCells(['red'], null), []);
  });

  test('kept on a variant\'s warnings and on the approved design\'s checks; text is never read for it', () => {
    S.createArtifact('component', 'Tag', 'A tag.');
    put('runs/u1/a/Tag.tsx', 'export function Tag() { return null; }\n');
    put('runs/u1/a/spec.json', { name: 'Tag', kind: 'component', ...SPEC });
    S.saveRun({ id: 'u1', kind: 'component', name: 'Tag', engine: 'sample', chat: 'c0', createdAt: new Date().toISOString(), picks: [], variants: [{ id: 'a', status: 'ready' }] });
    recordChecks({ runId: 'u1', variant: 'a', findings: [{ rule: 'overlap', text: 'In "Disabled", the label is covered', cells: ['disabled'] }, { rule: 'overflow', text: '"Red" runs 66px past its frame' }] });
    const w = S.getRun('u1').variants[0].warnings;
    assert.deepEqual(w.find((x) => x.rule === 'overlap').cells, ['disabled'], 'the state, not the example that shares its label');
    assert.equal('cells' in w.find((x) => x.rule === 'overflow'), false, 'a finding without cells gets none from its text');

    put('components/Tag/Tag.tsx', 'export function Tag() { return null; }\n');
    S.saveSpec('component', 'Tag', { ...S.getArtifact('component', 'Tag').spec, ...SPEC });
    recordChecks({ kind: 'component', name: 'Tag', findings: [{ rule: 'clipped', text: '"Red" is cut off', cells: ['red'] }] });
    assert.deepEqual(S.readChecks('component', 'Tag')[0].cells, ['red']);
  });
});

describe('a use case\'s words change nothing else', () => {
  test('editing the contract does not reload the mockups', () => {
    const spec = { examples: [{ id: 'a', props: { tone: 'x' } }], states: [{ id: 'default' }] };
    assert.equal(previewKey({ ...spec, examples: [{ ...spec.examples[0], when: 'Always.', notFor: 'Never.', wording: 'Short.' }] }), previewKey(spec));
    assert.notEqual(previewKey({ ...spec, examples: [{ id: 'a', props: { tone: 'y' } }] }), previewKey(spec));
  });
});
