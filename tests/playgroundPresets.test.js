import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { onlyFor, namesOf } from '../src/playgroundPresets.ts';

const rows = (...names) => names.map((name) => ({ name, type: '', shape: { kind: 'open' }, editable: true, fallback: undefined }));

describe('carrying settings from one variant to the next', () => {
  test('a design is drawn only with the props it takes; the rest are kept for one that takes them', () => {
    const set = { checked: true, tone: 'red' };
    assert.deepEqual(onlyFor(set, new Set(['checked', 'size'])), { checked: true });
    assert.deepEqual(set, { checked: true, tone: 'red' });
  });
  test('a prop only a state or an example sets still counts as one the design takes', () => {
    const names = namesOf(rows('checked'), [{ id: 'default' }, { id: 'busy', via: { props: { loading: true } } }], [{ id: 'long', props: { label: 'x' } }]);
    assert.deepEqual([...names].sort(), ['checked', 'label', 'loading']);
  });
});

