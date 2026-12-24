import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardAsk, carryOnAsk, controlAsk, directionsAsk, freeAsk, lookAgainAsk, ruleAsk, tokensFixAsk } from '../src/flipbook/shell/asks.ts';

const card = (id, more = {}) => ({ id, tag: id.toUpperCase(), name: '', idea: '', state: 'ready', dir: '', mark: '', away: '', error: '', ...more });
const run = (more = {}) => ({ id: 'r1', kind: 'page', name: 'HomeFeed', variants: [], picks: [], ...more });

test('asking for directions names the design, and starts from it only when there is one', () => {
  assert.equal(directionsAsk('page', 'HomeFeed', true), 'Use Flipbook: start a round of the scene HomeFeed from the approved design, with three directions.');
  assert.equal(directionsAsk('shell', 'AppFrame', false), 'Use Flipbook: design the app shell AppFrame. Give me three directions.');
  assert.match(directionsAsk('tokens', '', true), /start a tokens round/);
});

test('a second look lists every design with what changed under it', () => {
  const stale = (...texts) => texts.map((text) => ({ type: 'token', id: text, text }));
  const text = lookAgainAsk([{ kind: 'page', name: 'HomeFeed', stale: stale('Token --a changed', 'Token --b was removed') }, { kind: 'component', name: 'PostCard', stale: stale('Token --a changed') }]);
  assert.match(text, /these approved designs/);
  assert.match(text, /\n- scene HomeFeed: Token --a changed; Token --b was removed\n- component PostCard: Token --a changed$/);
});

test('a broken rule is asked about with its words and every design that breaks it', () => {
  const text = ruleAsk({ title: 'Dashes', rule: 'Show a dash.' }, [{ ruleId: 'dash', kind: 'page', name: 'HomeFeed', text: 'Found a blank' }, { ruleId: 'dash', kind: 'component', name: 'PostCard', text: '' }]);
  assert.match(text, /my rule “Dashes”: Show a dash\.\n- scene HomeFeed: Found a blank\n- component PostCard\nStart a round of each/);
});

test('a board request says whether all of it or some of it is lost', () => {
  assert.match(boardAsk(['Not a list'], true), /my mood board can’t be read\. .*\n- Not a list$/);
  assert.match(boardAsk(['Entry 2 is not an object.'], false), /some of my mood board can’t be read/);
});

test('carrying on names only the options still being drawn', () => {
  const cards = [card('a'), card('b', { state: 'drawing' }), card('c', { state: 'drawing' }), card('d', { state: 'drawing', away: 'dismissed' })];
  assert.equal(carryOnAsk(run(), cards), 'Use Flipbook: finish variants B and C of HomeFeed, round r1. They stopped partway.');
  assert.equal(carryOnAsk(run({ kind: 'tokens', name: 'tokens' }), cards.slice(0, 2)), 'Use Flipbook: finish variant B of the tokens, round r1. It stopped partway.');
});

test('a tokens round asks for a fix only while its option can still change', () => {
  const tokens = run({ kind: 'tokens', name: 'tokens' });
  assert.equal(tokensFixAsk(tokens, card('a'), ['Too faint']), 'Use Flipbook: fix these in variant A of the tokens, round r1:\n- Too faint');
  assert.equal(tokensFixAsk(tokens, card('a'), []), null);
  assert.equal(tokensFixAsk(tokens, card('a', { away: 'dismissed' }), ['Too faint']), null);
  assert.equal(tokensFixAsk({ ...tokens, approved: 'a' }, card('a'), ['Too faint']), null);
});

test('freeing a component and fixing a control name what is in the way', () => {
  assert.match(freeAsk('PostCard', ['HomeFeed', 'Profile', 'Search']), /delete the component PostCard\. Start a round of each design that uses it \(HomeFeed, Profile and Search\), so/);
  assert.match(controlAsk('component', 'PostCard', ['Corner']), /the component PostCard .* don’t set Corner\./);
});
