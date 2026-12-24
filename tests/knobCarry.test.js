import { put, resetRoot } from './setup.js';
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';

const S = await import('../server/store.js');
const C = await import('../server/rounds/context.js');
const K = await import('../server/rounds/knobCarry.js');

const SIZE = { id: 'value-size', label: 'Value size', type: 'range', min: 24, max: 48, step: 1, unit: 'px', default: 32 };
const SHAPE = { id: 'shape', label: 'Shape', type: 'select', default: 'var(--radius-md)', options: [{ label: 'Soft', value: 'var(--radius-md)' }, { label: 'Pill', value: 'var(--radius-full)' }] };
const CSS = '.ds-stat { --knob-value-size: 32px; --knob-shape: var(--radius-md); }\n.ds-stat__value { font-size: var(--knob-value-size); }\n';

describe('cleaning what a pick says it was tuned to', () => {
  test('numbers and plain strings stay; ids that are not knob ids, CSS breakers and empty sets go', () => {
    assert.deepEqual(K.cleanKnobValues({ 'value-size': 40, shape: 'var(--radius-full)' }), { 'value-size': 40, shape: 'var(--radius-full)' });
    assert.equal(K.cleanKnobValues({ 'bad id': 4, x: 'a;b', y: Infinity }), undefined);
    assert.equal(K.cleanKnobValues(null), undefined);
    assert.deepEqual(K.cleanPick({ runId: 'r', variant: 'a', note: '', knobs: { 'bad id': 1 } }), { runId: 'r', variant: 'a', note: '' });
  });

  test('only knobs moved away from the generated default, to a value the knob accepts, count as tuned', () => {
    const spec = { knobs: [SIZE, SHAPE] };
    assert.deepEqual(K.tunedKnobs({ knobs: { 'value-size': 40, shape: 'var(--radius-md)' } }, spec).map((t) => [t.id, t.from, t.to]), [['value-size', 32, 40]]);
    assert.deepEqual(K.tunedKnobs({ knobs: { shape: 'nonsense' } }, spec), []);
    assert.deepEqual(K.tunedKnobs({ knobs: { 'value-size': '40px' } }, spec), [], 'a range knob takes a number');
    assert.deepEqual(K.tunedKnobs({}, spec), []);
  });
});

describe('the refined variant starts from the tuned values', () => {
  const tuned = K.tunedKnobs({ knobs: { 'value-size': 40, shape: 'var(--radius-full)' } }, { knobs: [SIZE, SHAPE] });

  test('a knob the designer left at the generated value gets the tuned value, in the CSS and the spec', () => {
    const out = K.carryKnobs({ 'Stat.css': CSS, 'Stat.tsx': 'x' }, { knobs: [SIZE, SHAPE] }, tuned);
    assert.match(out.files['Stat.css'], /--knob-value-size: 40px;/);
    assert.match(out.files['Stat.css'], /--knob-shape: var\(--radius-full\);/);
    assert.equal(out.spec.knobs.find((k) => k.id === 'value-size').default, 40);
    assert.deepEqual(out.kept, ['Value size 40px', 'Shape Pill']);
    assert.equal(K.carryNote(out), 'Started from your tuning: Value size 40px, Shape Pill.');
  });

  test('a knob the designer already set to the tuned value is reported as kept and not rewritten', () => {
    const css = CSS.replace('32px', '40px');
    const out = K.carryKnobs({ 'Stat.css': css }, { knobs: [{ ...SIZE, default: 40 }] }, tuned.slice(0, 1));
    assert.equal(out.files['Stat.css'], css);
    assert.deepEqual(out.kept, ['Value size 40px']);
  });

  test('a knob the designer moved on purpose keeps its value, and the notes say so', () => {
    const css = CSS.replace('32px', '36px');
    const out = K.carryKnobs({ 'Stat.css': css }, { knobs: [{ ...SIZE, default: 36 }] }, tuned.slice(0, 1));
    assert.equal(out.files['Stat.css'], css);
    assert.match(K.carryNote(out), /^Changed from your tuning: Value size is 36px \(you tuned it to 40px\)\.$/);
  });

  test('a knob that is gone, or whose new range no longer holds the value, is said and not forced', () => {
    const gone = K.carryKnobs({ 'Stat.css': CSS }, { knobs: [SHAPE] }, tuned.slice(0, 1));
    assert.equal(K.carryNote(gone), 'No longer a knob: Value size.');
    const narrow = K.carryKnobs({ 'Stat.css': CSS }, { knobs: [{ ...SIZE, max: 36 }] }, tuned.slice(0, 1));
    assert.match(narrow.files['Stat.css'], /--knob-value-size: 32px;/);
    assert.match(K.carryNote(narrow), /could not be carried over/);
  });
});

describe('the designer is told the tuned values', () => {
  before(() => {
    resetRoot();
    S.init();
    S.createArtifact('component', 'Stat', 'A number with a label.');
    put('runs/20261214000000-knob/run.json', { id: '20261214000000-knob', kind: 'component', name: 'Stat', brief: 'x', picks: [], variants: [{ id: 'a', status: 'ready' }], createdAt: '2026-12-14T00:00:00Z' });
    put('runs/20261214000000-knob/a/spec.json', { name: 'Stat', kind: 'component', status: 'draft', states: [{ id: 'default' }], transitions: [], knobs: [SIZE, SHAPE] });
    put('runs/20261214000000-knob/a/Stat.tsx', 'export function Stat() { return null; }\n');
    put('runs/20261214000000-knob/a/Stat.css', CSS);
  });

  test('the picked variant section lists each tuned knob with its generated value', () => {
    const prompt = C.buildPrompt({ kind: 'component', name: 'Stat', brief: 'Refine A', index: 0, count: 1, picks: [{ runId: '20261214000000-knob', variant: 'a', note: 'Bigger', knobs: { 'value-size': 40 } }] });
    assert.match(prompt, /tuned its knobs on the canvas before picking it/);
    assert.match(prompt, /- Value size \(--knob-value-size\): 40px, from its default of 32px/);
    assert.doesNotMatch(prompt, /--knob-shape\)/, 'a knob left as generated is not listed');
  });

  test('a pick without tuning says nothing about knobs', () => {
    const prompt = C.buildPrompt({ kind: 'component', name: 'Stat', brief: 'Refine A', index: 0, count: 1, picks: [{ runId: '20261214000000-knob', variant: 'a', note: 'Bigger' }] });
    assert.doesNotMatch(prompt, /tuned its knobs/);
  });
});
