import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitsInRow, addExample, canSave, dropExample, editExample, heldStates, optionsOf, ownStates, partExamples, playWith, playedOf, savedProps, usersOf, withOption, withState, wordsOf } from '../src/flipbook/item/play.ts';
import { newsOf } from '../src/flipbook/item/linked.ts';
import { COMPARE, comparedCards, inBoth } from '../src/flipbook/item/compare.ts';
import { addressOf, itemPlace, parsePlace } from '../src/flipbook/shell/address.ts';

const spec = {
  states: [{ id: 'default' }, { id: 'hover', via: { pseudo: 'hover' } }, { id: 'busy', label: 'Busy', via: { props: { loading: true } } }],
  examples: [
    { id: 'long', label: 'Long label', kind: 'edge', props: { children: 'A very long label' } },
    { id: 'plain', label: 'Plain', kind: 'use', when: 'Most of the time.', props: { children: 'Save', size: 'sm' } },
  ],
  props: [
    { name: 'children', type: 'ReactNode' },
    { name: 'icon', type: 'ReactNode' },
    { name: 'size', type: "'sm' | 'md'", default: "'md'" },
    { name: 'loading', type: 'boolean' },
    { name: 'limit', type: 'number' },
    { name: 'defaultOpen', type: 'boolean' },
    { name: 'items', type: 'string[]' },
    { name: 'onPress', type: '() => void' },
  ],
};

test('examples come with use cases first, and a component with none shows as it comes', () => {
  assert.deepEqual(partExamples(spec).map((e) => [e.id, e.edge]), [['plain', false], ['long', true]]);
  assert.deepEqual(partExamples({ states: [{ id: 'rest' }] }).map((e) => [e.id, e.label]), [['rest', 'As it comes']]);
  assert.equal(partExamples(null)[0].id, 'default');
  assert.deepEqual(partExamples({ examples: [null, { id: 'a' }, { id: 'a' }] }).map((e) => e.id), ['a']);
});

test('options are the ones a person can set, with the choices before the words', () => {
  const at = playWith('plain');
  assert.deepEqual(optionsOf(spec, at).map((o) => [o.name, o.kind, o.value]), [['size', 'choice', 'sm'], ['loading', 'switch', false], ['children', 'text', 'Save'], ['limit', 'number', undefined]]);
  assert.equal(optionsOf(spec, playWith('long')).find((o) => o.name === 'size').value, 'md');
});

test('an option set back to what it was is no longer a change', () => {
  const changed = withOption(spec, playWith('plain'), 'size', 'md');
  assert.deepEqual(changed.opts, { size: 'md' });
  assert.deepEqual(withOption(spec, changed, 'size', 'sm').opts, {});
  assert.deepEqual(withOption(spec, withOption(spec, playWith('plain'), 'loading', true), 'loading', false).opts, {});
});

test('a held state sets its options, and lets go of them', () => {
  const held = (reacts, play = playWith('plain')) => heldStates(spec, reacts, play).map((s) => s.id);
  assert.deepEqual(held(['hover', 'focus-visible']), ['hover', 'focus-visible'], 'nothing for the mouse down, and busy is the Loading option');
  assert.deepEqual(held(undefined), []);
  assert.deepEqual(held([], { example: 'plain', states: ['busy', 'active'], opts: {} }), ['active', 'busy'], 'one that is on can be let go');
  assert.deepEqual(heldStates({ states: [{ id: 'default' }, { id: 'pressed', label: 'Pressed', via: { props: { pressed: true } } }], props: [{ name: 'pressed', type: 'boolean' }] }, ['active'], playWith('default')), [{ id: 'active', label: 'Mouse down' }]);
  assert.deepEqual(ownStates(spec).map((s) => s.label), ['Hover', 'Busy']);
  const busy = withState(spec, withOption(spec, playWith('plain'), 'loading', true), 'busy');
  assert.deepEqual(busy, { example: 'plain', states: ['busy'], opts: {} });
  assert.deepEqual(playedOf(spec, busy), { override: { loading: true }, force: { pseudo: [] } });
  assert.deepEqual(playedOf(spec, withState(spec, busy, 'busy')), {});
  assert.deepEqual(playedOf(spec, withState(spec, playWith('plain'), 'hover')).force, { pseudo: ['hover'] });
});

test('another design in the round is only given the options it has', () => {
  assert.deepEqual(playedOf({ states: [], props: [{ name: 'size', type: 'string' }] }, { example: 'plain', states: ['busy'], opts: { size: 'md', loading: true } }).override, { size: 'md' });
  assert.deepEqual(playedOf(null, { example: 'x', states: ['hover'], opts: {} }), {});
});

test('only something that differs can be saved, with everything it shows', () => {
  assert.equal(canSave(spec, withState(spec, playWith('plain'), 'hover')), false);
  const at = withState(spec, withOption(spec, playWith('plain'), 'children', 'Publish'), 'busy');
  assert.equal(canSave(spec, at), true);
  assert.deepEqual(savedProps(spec, at), { children: 'Publish', size: 'sm', loading: true });
});

test('examples are added under a free name, edited in words only, and dropped', () => {
  const words = { label: ' Busy ', kind: 'use', when: ' Saving. ', notFor: '', wording: ' ' };
  const { id, examples } = addExample(spec, words, { loading: true });
  assert.equal(id, 'busy-2');
  assert.deepEqual(examples.at(-1), { id, label: 'Busy', kind: 'use', props: { loading: true }, when: 'Saving.' });
  assert.equal(spec.examples.length, 2);
  const start = wordsOf(spec.examples[1]);
  assert.deepEqual(editExample(spec, 'plain', { ...start, label: 'Busy', when: '' }, start)[1], { id: 'plain', label: 'Busy', kind: 'use', props: { children: 'Save', size: 'sm' } });
  const newer = { ...spec, examples: [{ ...spec.examples[1], when: 'Newer words.' }] };
  assert.equal(editExample(newer, 'plain', { ...start, label: 'Busy' }, start)[0].when, 'Newer words.');
  assert.throws(() => editExample(spec, 'gone', start, start), /isn’t here/);
  assert.throws(() => dropExample(spec, 'gone'), /isn’t here/);
  assert.deepEqual(dropExample(spec, 'long').map((e) => e.id), ['plain']);
});

test('what a design is used in', () => {
  const item = (kind, name, more = {}) => ({ kind, name, hasCode: true, spec: { states: [], ...more } });
  const all = [item('component', 'Button'), item('component', 'Card', { uses: { components: ['Button'] } }), item('page', 'Home', { uses: { components: ['Button', 'Card'] } }), item('page', 'Bare', { shell: 'none' }), item('shell', 'Frame')];
  assert.deepEqual(usersOf(all[0], all).map((a) => a.name), ['Card', 'Home']);
  assert.deepEqual(usersOf(all[4], all).map((a) => a.name), ['Home']);
  assert.deepEqual(usersOf(all[2], all), []);
});

test('news from a linked app is only there when there is something to do', () => {
  assert.equal(newsOf(null, true), null);
  assert.equal(newsOf({ shown: 3, new: 1, changed: 0, gone: 0 }, false), null);
  assert.equal(newsOf({ shown: 3, new: 0, changed: 0, gone: 0 }, true), null);
  assert.equal(newsOf({ shown: 0, new: 12, changed: 0, gone: 0 }, true).title, 'Your app has 12 components');
  assert.match(newsOf({ shown: 0, new: 12, changed: 0, gone: 0 }, true).line, /^Sync to bring in the building blocks/);
  assert.deepEqual(newsOf({ shown: 3, new: 1, changed: 2, gone: 1 }, true), { title: '2 components changed in your app', line: '1 new under Left out. 1 more is gone from it.', update: true });
  assert.equal(newsOf({ shown: 3, new: 1, changed: 0, gone: 0 }, true).title, '1 new component in your app');
  assert.equal(newsOf({ shown: 3, new: 1, changed: 0, gone: 0 }, true).update, undefined);
  assert.equal(newsOf({ shown: 0, new: 0, changed: 0, gone: 1 }, true).title, '1 component gone from your app');
  assert.equal(newsOf({ shown: 3, new: 0, changed: 2, gone: 0, scenes: 1 }, true).title, '2 designs changed in your app');
  assert.match(newsOf({ shown: 0, new: 2, changed: 0, gone: 1 }, true).line, /1 component listed here is gone/);
  assert.match(newsOf({ shown: 3, new: 0, changed: 0, gone: 2 }, true).line, /^They’re still listed here\. Sync to see which/);
});

test('a linked design is compared with the version it was built from, on the examples both have', () => {
  const versions = [{ id: 'v3', n: 3, hash: 'c', label: 'Linked', live: true }, { id: 'v2', n: 2, hash: 'b', label: 'Linked', live: false }, { id: 'v1', n: 1, hash: 'a', label: 'Bold', live: false }];
  const artifact = { kind: 'page', name: 'Orders', dir: 'pages/Orders', hasCode: true, spec: {} };
  const cards = comparedCards(versions, 'v1', artifact, 'page', 'Orders');
  assert.deepEqual(cards.map((c) => [c.id, c.tag, c.dir]), [['v1', 'Design', 'versions/.view/pages/Orders/v1'], ['now', 'Your app', 'pages/Orders']]);
  assert.deepEqual(comparedCards(versions, undefined, artifact, 'page', 'Orders'), []);
  assert.deepEqual(comparedCards(versions, 'v1', { ...artifact, hasCode: false }, 'page', 'Orders'), []);
  const of = (...ids) => ids.map((id) => ({ id, label: id, about: '' }));
  assert.deepEqual(inBoth(of('a', 'b', 'c'), of('c', 'a')).map((x) => x.id), ['a', 'c']);
  assert.deepEqual(inBoth(of('a'), of('z')).map((x) => x.id), ['a']);
  const place = { ...itemPlace('page', 'Orders'), version: COMPARE };
  assert.deepEqual(parsePlace(addressOf(place)), { place, unknown: '' });
});

test('an option is shown as tabs only when they fit beside its name', () => {
  assert.equal(fitsInRow('Type', ['Button', 'Submit', 'Reset']), true);
  assert.equal(fitsInRow('Image status', ['Loading', 'Loaded', 'Error']), false);
  assert.equal(fitsInRow('Kind', ['Primary', 'Secondary', 'Plain', 'Destructive']), false);
});
