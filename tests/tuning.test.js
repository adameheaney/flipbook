import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { isTuned, knobDefaults, knobVars, tuneKey, tunedList, usableKnobs, withSavedDefaults } from '../src/tuning.ts';

const speed = { id: 'pulse-speed', label: 'Pulse speed', type: 'range', min: 400, max: 3000, step: 100, unit: 'ms', default: 1600 };
const reach = { id: 'ring-reach', label: 'Ring reach', type: 'range', min: 1, max: 4, step: 0.5, unit: 'x', default: 2 };
const shape = { id: 'shape', label: 'Shape', type: 'select', default: 'var(--radius-full)', options: [{ label: 'Pill', value: 'var(--radius-full)' }, { label: 'Soft', value: 'var(--radius-md)' }] };
const KNOBS = [speed, reach, shape];

describe('the knobs of a design', () => {
  test('only knobs that can be drawn are offered', () => {
    const odd = [null, { id: 'x', type: 'range', min: 0 }, { id: 'y', type: 'select', options: [] }, { type: 'range', min: 0, max: 1 }];
    assert.deepEqual(usableKnobs([...KNOBS, ...odd]).map((k) => k.id), ['pulse-speed', 'ring-reach', 'shape']);
    assert.deepEqual(usableKnobs(undefined), []);
  });

  test('a tuned value becomes a custom property; a default sets nothing', () => {
    assert.deepEqual(knobVars(KNOBS, {}), {});
    assert.deepEqual(knobVars(KNOBS, { 'pulse-speed': 1600 }), {}, 'at its default');
    assert.deepEqual(knobVars(KNOBS, { 'pulse-speed': 900, 'ring-reach': 3, shape: 'var(--radius-md)' }), { '--knob-pulse-speed': '900ms', '--knob-ring-reach': '3', '--knob-shape': 'var(--radius-md)' });
  });

  test('the approved variant starts from the values it was saved with', () => {
    const saved = [{ ...speed, default: 900 }];
    const knobs = withSavedDefaults(KNOBS, saved);
    assert.equal(knobs[0].default, 900);
    assert.equal(knobs[1].default, 2, 'a knob that was not saved keeps its own default');
    assert.equal(KNOBS[0].default, 1600, 'the generated spec is not changed');
    assert.deepEqual(knobVars(KNOBS, { ...knobDefaults(knobs) }), { '--knob-pulse-speed': '900ms' });
    assert.deepEqual(knobVars(KNOBS, { ...knobDefaults(knobs), 'pulse-speed': 1200 }), { '--knob-pulse-speed': '1200ms' });
    assert.equal(isTuned(knobs, { 'pulse-speed': 900 }), false, 'back at the saved value is not tuned');
    assert.equal(isTuned(knobs, { 'pulse-speed': 1600 }), true);
  });
});

describe('one piece of state per design', () => {
  test('a variant, wherever it is looked at, has one key', () => {
    assert.equal(tuneKey({ runId: '20261214-ab12', variant: 'b' }), '20261214-ab12/b');
  });
  test('the approved design is the variant it was approved from', () => {
    assert.equal(tuneKey({ approved: { kind: 'component', name: 'Badge', from: { run: '20261214-ab12', variant: 'b' } } }), '20261214-ab12/b');
    assert.equal(tuneKey({ approved: { kind: 'component', name: 'Badge' } }), 'current/component:Badge');
  });
  test('a version has the key of a pick of it, so a refine carries its tuning', () => {
    assert.equal(tuneKey({ version: 'v4' }), 'version/v4');
  });
});

describe('the tuned values the agent is told about', () => {
  const ours = (id) => id === 'version' || id === 'r1';
  test('keeps tuned variants of this item, skips approved designs, empty values and other items', () => {
    const list = tunedList({
      'r1/a': { 'pulse-speed': 900 },
      'r1/b': {},
      'current/component:Button': { 'pulse-speed': 700 },
      'r9/a': { 'pulse-speed': 800 },
      'version/v3': { shape: 'var(--radius-md)' },
    }, ours);
    assert.deepEqual(list, [
      { runId: 'r1', variant: 'a', knobs: { 'pulse-speed': 900 } },
      { runId: 'version', variant: 'v3', knobs: { shape: 'var(--radius-md)' } },
    ]);
  });
  test('sends at most 12', () => {
    const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`r1/v${i}`, { 'ring-reach': 3 }]));
    assert.equal(tunedList(many, ours).length, 12);
    assert.deepEqual(tunedList({}, ours), []);
  });
});
