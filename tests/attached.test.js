import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_DIRECTIONS, splitAttached } from '../src/attached.ts';

describe('what is attached to a request', () => {
  const badge = { kind: 'component', name: 'Badge' };
  const f = (name) => ({ kind: 'flavor', name });
  const lib = (name) => ({ kind: 'library', name });
  const ref = (name) => ({ kind: 'reference', name });
  const pat = (name) => ({ kind: 'pattern', name });

  test('sent as what each thing is', () => {
    const sent = splitAttached([badge, f('editorial'), { kind: 'page', name: 'Billing' }, f('calm'), { kind: 'count', name: '3' }]);
    assert.deepEqual(sent, { inspiration: [badge, { kind: 'page', name: 'Billing' }], flavors: ['editorial', 'calm'], libraries: [], references: [], patterns: [], directions: ['editorial', 'calm'], count: 3 });
    assert.equal(splitAttached([{ kind: 'count', name: '9' }]).count, 0);
    assert.deepEqual(splitAttached([]), { inspiration: [], flavors: [], libraries: [], references: [], patterns: [], directions: [], count: 0 });
  });

  test('split by kind, one list in the order attached, three directions at most', () => {
    assert.equal(MAX_DIRECTIONS, 3);
    const sent = splitAttached([ref('spotify'), lib('base-ui'), f('editorial')]);
    assert.deepEqual([sent.flavors, sent.libraries, sent.references], [['editorial'], ['base-ui'], ['spotify']]);
    assert.deepEqual(sent.directions, ['spotify', 'base-ui', 'editorial']);
    assert.deepEqual(splitAttached([lib('a'), ref('b'), f('c'), f('d')]).directions, ['a', 'b', 'c']);
    const withPattern = splitAttached([f('editorial'), pat('page-drop'), ref('spotify')]);
    assert.deepEqual(withPattern.patterns, ['page-drop']);
    assert.deepEqual(withPattern.directions, ['editorial', 'page-drop', 'spotify']);
  });
});
