import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNREAD, goingLine, goingSaid, goingWith } from '../src/flipbook/flip/going.ts';

const spec = (...examples) => ({ examples });
const ex = (id, label, more = {}) => ({ id, label, ...more });

test('approving says which examples go, by name', () => {
  const now = spec(ex('usual', 'A usual day'), ex('loading', 'Loading'), ex('error', 'Error'));
  assert.equal(goingLine(goingWith(now, spec(ex('usual', 'A usual day')))), 'This drops 2 of its 3 examples: Loading and Error.');
  assert.equal(goingLine(goingWith(now, spec(ex('usual'), ex('loading')))), 'This drops 1 of its 3 examples: Error.');
  assert.equal(goingLine(goingWith(now, spec(ex('new', 'New')))), 'This drops all 3 of its examples: A usual day, Loading and Error.');
  assert.equal(goingLine(goingWith(spec(ex('one', 'One')), spec())), 'This drops its only example: One.');
});

test('nothing goes when an example is still there, was only given a new id, or is the person’s own', () => {
  const now = spec(ex('empty', 'Empty'), ex('mine', 'Mine', { by: 'person' }));
  assert.equal(goingLine(goingWith(now, spec(ex('empty', 'Nothing yet')))), '');
  assert.equal(goingLine(goingWith(now, spec(ex('empty-view', 'empty')))), '');
});

test('nothing is claimed about a first design or an option that is not read yet', () => {
  assert.equal(goingLine(goingWith(undefined, spec(ex('a', 'A')))), '');
  assert.equal(goingLine(goingWith(spec(ex('a', 'A')), null)), '');
  assert.equal(goingLine(goingWith(spec(ex('a', 'A')), {})), 'This drops its only example: A.');
});

test('a long list of examples is cut short', () => {
  const now = spec(...Array.from({ length: 9 }, (_, i) => ex(`e${i}`, `E${i}`)));
  assert.equal(goingLine(goingWith(now, spec(ex('x', 'X')))), 'This drops all 9 of its examples: E0, E1, E2, E3, E4 and 4 more.');
});

test('states the panel lists count as examples, and hover and focus do not', () => {
  const now = { examples: [ex('usual', 'A usual day')], states: [{ id: 'default' }, { id: 'loading', label: 'Loading', via: { props: { state: 'loading' } } }, { id: 'hover', label: 'Hover', via: { pseudo: 'hover' } }] };
  assert.equal(goingLine(goingWith(now, { examples: [ex('usual', 'A usual day')], states: [{ id: 'default' }] })), 'This drops 1 of its 2 examples: Loading.');
  assert.equal(goingLine(goingWith(now, { examples: [ex('usual'), ex('busy', 'Loading')], states: [] })), '');
  assert.equal(goingLine(goingWith(now, { examples: [ex('x', 'X')], states: [] })), 'This drops both its examples: A usual day and Loading.');
});

test('the plain default state is never named as lost', () => {
  const bare = { states: [{ id: 'default', label: 'Default' }] };
  assert.equal(goingSaid(bare, { examples: [ex('a', 'A')], states: [{ id: 'default' }] }), '');
  assert.equal(goingSaid(bare, null), '');
});

test('an option that could not be read is said to be so, instead of passing in silence', () => {
  assert.equal(goingSaid(spec(ex('a', 'A')), null), UNREAD);
  assert.equal(goingSaid(spec(ex('a', 'A')), { states: [] }), 'This drops its only example: A.');
});
