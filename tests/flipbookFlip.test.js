import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOW, agentsPick, isAgentsPick, approvedName, cardsOf, examplesOf, firstCard, inQuestion, isDone, leftBehind, nextLeft, nextUnpicked, othersReady, pickOf, putAside, questionsOf, recordTitle, roundsOfItem, sameThumb, spokenCard, stepCard, tagOf } from '../src/flipbook/flip/cards.ts';
import { createLook, followApp, papersOf, pickWidth, widthIn } from '../src/flipbook/flip/look.ts';
import { goesBack, tuck } from '../src/flipbook/flip/tuck.ts';
import { LEAST, MOST, viewOn, zoomBy } from '../src/flipbook/flip/view.ts';

const run = (more = {}) => ({ id: '2026-r1', kind: 'page', name: 'HomeFeed', brief: '', variants: ['a', 'b', 'c'].map((id) => ({ id, status: 'ready' })), ...more });
const item = (more = {}) => ({ kind: 'page', name: 'HomeFeed', dir: 'pages/HomeFeed', hasCode: true, spec: { states: [], examples: [], ...more } });
const ids = (cards) => cards.map((c) => c.id);

test('a round is its options in order, then what you have now', () => {
  assert.deepEqual(ids(cardsOf(run(), item())), ['a', 'b', 'c', NOW]);
  assert.deepEqual(ids(cardsOf(run(), undefined)), ['a', 'b', 'c']);
  assert.deepEqual(ids(cardsOf(run(), { ...item(), hasCode: false })), ['a', 'b', 'c']);
  assert.deepEqual(ids(cardsOf(undefined, item())), [NOW]);
});

test('the approved option is what you have now, so it is not shown twice', () => {
  const r = run({ approved: 'b', variants: [{ id: 'b', status: 'ready' }] });
  const art = item({ approvedFrom: { run: r.id, variant: 'b' } });
  const cards = cardsOf(r, art, [{ id: 'a', status: 'ready', left: 'unpicked' }, { id: 'c', status: 'ready', left: 'dismissed' }]);
  assert.deepEqual(cards.map((c) => [c.id, c.away]), [['a', 'unpicked'], ['b', ''], ['c', 'dismissed']]);
  assert.equal(firstCard(cards, r), 'b');
});

test('an approved round says what was approved, and names what was not picked', () => {
  const r = run({ approved: 'b', variants: [{ id: 'b', status: 'ready' }] });
  assert.equal(isDone(r), true);
  assert.equal(isDone({ ...r, dismissed: 1 }), false);
  assert.equal(isDone(run()), false);
  assert.equal(isDone(undefined), false);
  assert.equal(approvedName(r), 'B');
  assert.equal(approvedName({ ...r, plan: [{ id: 'b', name: 'Raised note' }] }), 'Raised note');
  const [a, b, c] = cardsOf(r, undefined, [{ id: 'a', status: 'ready', left: 'unpicked' }, { id: 'c', status: 'ready', left: 'dismissed' }]);
  assert.deepEqual([a, b, c].map(tagOf), ['A, not picked', 'B', 'C']);
  const kept = { ...r, variants: run().variants };
  assert.deepEqual(cardsOf(kept, item()).map((x) => leftBehind(kept, x).away), ['unpicked', '', 'unpicked', ''], 'a tokens round keeps its other options');
  assert.deepEqual(cardsOf(run(), undefined).map((x) => leftBehind(run(), x).away), ['', '', '']);
  assert.deepEqual([a, b, c].map(spokenCard), ['A, Option A, not picked', 'B, Option B', 'C, Option C, dismissed']);
});

test('an approved round shows its cards only when there is something to compare', () => {
  const r = run({ approved: 'b', variants: [{ id: 'b', status: 'ready' }] });
  const past = [{ id: 'a', status: 'ready', left: 'unpicked' }];
  assert.equal(recordTitle(r, cardsOf(r, undefined)), '');
  assert.equal(recordTitle(r, cardsOf(r, undefined, past)), 'Options from this round');
  assert.equal(recordTitle(r, cardsOf(r, item())), 'Then and now');
  assert.equal(recordTitle({ ...r, kind: 'tokens' }, cardsOf(r, item())), 'Before and after');
  assert.equal(recordTitle(run(), cardsOf(run(), item())), '');
});

test('an option that just left the round stays, put aside, until the server lists it', () => {
  const last = run().variants;
  const left = (r, past = null) => putAside(r, last, past).map((v) => [v.id, v.left]);
  assert.deepEqual(left(run({ variants: last.slice(1) })), [['a', 'dismissed']]);
  assert.deepEqual(left(run({ approved: 'b', variants: [last[1]] })), [['a', 'unpicked'], ['c', 'unpicked']]);
  assert.deepEqual(left(run({ variants: last.slice(1) }), []), []);
  const twice = [...last, ...last.map((v) => ({ ...v, left: 'dismissed' }))];
  assert.deepEqual(putAside(run({ variants: [] }), twice, null).map((v) => v.id), last.map((v) => v.id), 'an option seen both live and put aside is one card');
});

test('a card takes its name from the notes, then the plan', () => {
  const r = run({ plan: [{ id: 'a', name: 'Planned', idea: 'An idea', axes: [] }, { id: 'b', name: 'Quiet', idea: 'Less of it', axes: [] }], variants: [{ id: 'a', status: 'ready', notes: 'Cover story: the lead first.' }, { id: 'b', status: 'generating' }, { id: 'c', status: 'error', error: 'It broke' }] });
  const [a, b, c] = cardsOf(r, undefined);
  assert.deepEqual([a.name, a.idea], ['Cover story', 'The lead first.']);
  assert.deepEqual([b.name, b.idea, b.state], ['Quiet', 'Less of it', 'drawing']);
  assert.deepEqual([c.name, c.state, c.error], ['Option C', 'broken', 'It broke']);
});

test('it opens on the first option that is ready, and never on a dismissed one', () => {
  const r = run({ variants: [{ id: 'b', status: 'generating' }, { id: 'c', status: 'ready' }] });
  assert.equal(firstCard(cardsOf(r, item(), [{ id: 'a', status: 'ready', left: 'dismissed' }]), r), 'c');
  assert.equal(firstCard(cardsOf(run({ variants: [{ id: 'a', status: 'generating' }] }), item()), run()), 'a');
  assert.equal(firstCard([], undefined), '');
});

test('it opens on the option your agent would pick, once that one is ready', () => {
  const would = { recommend: { variant: 'b', why: 'It reads best.' } };
  const opens = (more) => firstCard(cardsOf(run({ ...would, ...more }), item()), run({ ...would, ...more }));
  assert.equal(opens({}), 'b');
  assert.equal(opens({ approved: 'c' }), 'c');
  assert.equal(opens({ variants: [{ id: 'a', status: 'ready' }, { id: 'b', status: 'generating' }, { id: 'c', status: 'ready' }] }), 'a');
  const asks = run({ variants: ['1a', '1b', '2a', '2b'].map((id) => ({ id, status: 'ready' })), decisions: [{ n: 1, name: 'Top', fidelity: 'design', options: ['1a', '1b'] }, { n: 2, name: 'List', fidelity: 'design', options: ['2a', '2b'] }], recommends: { 2: { variant: '2b', why: 'It is calmer.' } } });
  const [one, two] = questionsOf(asks).map((q) => firstCard(inQuestion(cardsOf(asks, undefined), q), asks));
  assert.deepEqual([one, two], ['1a', '2b']);
  const second = inQuestion(cardsOf(asks, undefined), questionsOf(asks)[1]);
  assert.equal(firstCard(second, asks, '2a'), '2a', 'what the person picked comes before it');
  assert.equal(firstCard(second, asks, '1b'), '2b', 'a pick of another question does not');
});

test('after a dismissal the next option still standing is shown', () => {
  const cards = cardsOf(run({ variants: ['a', 'c'].map((id) => ({ id, status: 'ready' })) }), item(), [{ id: 'b', status: 'ready', left: 'dismissed' }]);
  assert.equal(nextLeft(cards, 'a'), 'c');
  assert.equal(nextLeft(cards, 'c'), 'a');
});

test('stepping goes round at both ends', () => {
  const cards = cardsOf(run(), item());
  assert.equal(stepCard(cards, NOW, 1), 'a');
  assert.equal(stepCard(cards, 'a', -1), NOW);
  assert.equal(stepCard(cards, 'gone', 1), 'a');
  assert.equal(stepCard([], 'a', 1), 'a');
});

const asks = run({
  variants: ['1a', '1b', '2a', '2b'].map((id) => ({ id, status: 'ready' })),
  decisions: [{ n: 2, name: 'Contents', fidelity: 'design', options: ['2a', '2b'] }, { n: 1, name: 'Header', fidelity: 'design', options: ['1a', '1b'] }],
  chosen: { 1: '1b' },
  recommends: { 1: { variant: '1a', why: 'Calmer', at: 0 }, 2: { variant: '2b', why: '', at: 0 } },
});

test('a round of questions shows one question at a time, with a pick by the agent for each', () => {
  const qs = questionsOf(asks);
  assert.deepEqual(qs.map((q) => q.n), [1, 2]);
  assert.deepEqual(ids(inQuestion(cardsOf(asks, item()), qs[1])), ['2a', '2b', NOW]);
  assert.equal(agentsPick(asks, qs[0]).variant, '1a');
  assert.equal(agentsPick(asks, qs[1]).variant, '2b');
  assert.deepEqual(['1a', '1b', '2a', '2b', NOW].filter((id) => isAgentsPick(asks, id)), ['1a', '2b']);
  assert.equal(isAgentsPick({ ...asks, approved: '1a' }, '1a'), false);
  assert.equal(nextUnpicked(qs, (n) => pickOf(asks, {}, n)).n, 2);
  assert.equal(pickOf(asks, { 1: '' }, 1), '');
  assert.equal(nextUnpicked(qs, (n) => pickOf(asks, { 2: '2a' }, n)), undefined);
});

test('one question between finished designs is a round to approve; one between layouts is not', () => {
  const one = (fidelity) => run({ decisions: [{ n: 1, name: 'Header', fidelity, options: ['a', 'b', 'c'] }] });
  assert.deepEqual(questionsOf(one('design')), []);
  assert.equal(questionsOf(one('layout')).length, 1);
  assert.deepEqual(questionsOf(run()), []);
});

test('examples come before states, and the plain default only when there is nothing else', () => {
  assert.deepEqual(examplesOf({ examples: [{ id: 'feed', label: 'Feed' }, { id: 'feed' }], states: [{ id: 'default' }, { id: 'empty', label: 'Empty' }] }).map((e) => e.label), ['Feed', 'Empty']);
  assert.deepEqual(examplesOf({ states: [{ id: 'default' }] }).map((e) => e.id), ['default']);
  assert.deepEqual(examplesOf(undefined), []);
});

test('rounds of an item are counted from the oldest', () => {
  assert.deepEqual(roundsOfItem([run({ id: '3' }), run({ id: '1' }), run({ id: '2', name: 'Other' })], run()).map((r) => r.id), ['1', '3']);
});

test('the others that can be looked at are named', () => {
  assert.equal(othersReady(cardsOf(run(), item()), 'a'), 'B and C are ready to look at.');
  assert.equal(othersReady(cardsOf(run({ variants: [{ id: 'a', status: 'generating' }] }), item()), 'a'), '');
});

test('a card slides out along an arc and ends where it began, behind the others', () => {
  const frames = tuck(1000);
  const at = frames.map((f) => /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(f.transform).slice(1).map(Number));
  for (const [x, y] of [at[0], at.at(-1)]) assert.ok(Math.abs(x) < 0.01 && Math.abs(y) < 0.01);
  assert.ok(Math.min(...at.map((p) => p[0])) < -300);
  assert.ok(Math.min(...at.map((p) => p[1])) < -10 && Math.max(...at.map((p) => p[1])) > 10);
  assert.deepEqual([frames[0].zIndex, frames.at(-1).zIndex], [3, 1]);
});

test('going past either end keeps its direction', () => {
  const all = ['a', 'b', 'c'];
  assert.equal(goesBack(all, 'a', 'b'), false);
  assert.equal(goesBack(all, 'b', 'a'), true);
  assert.equal(goesBack(all, 'c', 'a'), false);
  assert.equal(goesBack(all, 'a', 'c'), true);
  assert.equal(goesBack(['a', 'b'], 'b', 'a'), true);
});

test('zooming keeps the point under the pointer and stops at the limits', () => {
  const v = zoomBy({ x: 10, y: 20, k: 0.5 }, 2, { x: 100, y: 200 });
  assert.equal(v.k, 1);
  assert.deepEqual([(100 - v.x) / v.k, (200 - v.y) / v.k], [(100 - 10) / 0.5, (200 - 20) / 0.5]);
  assert.equal(zoomBy(v, 100, { x: 0, y: 0 }).k, MOST);
  assert.equal(zoomBy(v, 0.001, { x: 0, y: 0 }).k, LEAST);
});

test('looking at something fits it, or only centers it', () => {
  const rect = { x: 100, y: 100, w: 1000, h: 500 };
  const fit = viewOn(rect, { w: 548, h: 1000 }, 'fit', 1);
  assert.equal(fit.k, 0.5);
  assert.equal(fit.x + 600 * fit.k, 274);
  assert.equal(viewOn(rect, { w: 548, h: 1000 }, 'center', 0.8).k, 0.8);
});

test('how designs are shown is remembered, and nonsense is ignored', () => {
  const kept = new Map([['flipbook.look', '{"paper":"pink","scene":12,"panel":false}']]);
  const store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  const look = createLook(store);
  assert.deepEqual(look.get(), { paper: 'light', panel: false, scene: 1440, part: 0, sized: {} });
  look.set({ paper: 'both' });
  assert.equal(createLook(store).get().paper, 'both');
  assert.deepEqual(papersOf('both'), ['light', 'dark']);
  assert.equal(createLook({ getItem: () => '{', setItem() {} }).get().paper, 'light');
});

test('a design opens on the screen it is made for, and another size picked is kept for that screen only', () => {
  const kept = new Map([['flipbook.look', '{"scene":1920,"sized":{"tablet":12,"watch":390}}']]);
  const store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  const look = createLook(store);
  assert.deepEqual(look.get().sized, {});
  assert.equal(widthIn(look.get(), 'page', 'phone'), 390);
  assert.equal(widthIn(look.get(), 'shell', 'tablet'), 768);
  assert.equal(widthIn(look.get(), 'page'), 1920);
  assert.equal(widthIn(look.get(), 'page', 'laptop'), 1920);
  assert.equal(widthIn(look.get(), 'component', 'phone'), 0);
  look.set(pickWidth('page', 'phone', 768));
  look.set(pickWidth('page', 'tablet', 390));
  const again = createLook(store).get();
  assert.equal(widthIn(again, 'page', 'phone'), 768);
  assert.equal(widthIn(again, 'page', 'tablet'), 390);
  assert.equal(widthIn(again, 'page'), 1920);
  assert.deepEqual(pickWidth('component', undefined, 390), { part: 390 });
});

const themed = (saved = '{}') => {
  const kept = new Map([['flipbook.look', saved]]);
  const heard = new Set();
  const state = { theme: 'dark', dark: true };
  const subscribe = (fn) => heard.add(fn);
  const app = followApp({ get: () => state.theme, subscribe }, { hasDark: () => state.dark, subscribe });
  const store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  return { look: createLook(store, app), again: () => createLook(store, app), turn(next) { Object.assign(state, next); heard.forEach((fn) => fn()); } };
};

test('designs follow the theme of Flipbook until another is picked', () => {
  const { look, again, turn } = themed();
  let told = 0;
  look.subscribe(() => told++);
  assert.equal(look.get().paper, 'dark');
  turn({ theme: 'light' });
  assert.equal(look.get().paper, 'light');
  assert.equal(told, 1);
  const same = look.get();
  turn({});
  assert.equal(look.get(), same);
  assert.equal(told, 1);
  turn({ theme: 'dark' });
  look.set({ panel: false });
  assert.equal(again().get().paper, 'dark');
  look.set({ paper: 'light' });
  assert.equal(look.get().paper, 'light');
  assert.equal(again().get().paper, 'light');
  look.set({ paper: 'dark' });
  turn({ theme: 'light' });
  assert.equal(look.get().paper, 'light', 'picking the theme Flipbook is in follows it again');
});

test('designs with no dark values start in light, and can still be shown in dark', () => {
  const { look, turn } = themed();
  turn({ dark: false });
  assert.equal(look.get().paper, 'light');
  look.set({ paper: 'dark' });
  assert.equal(look.get().paper, 'dark');
});

test('a light theme saved before designs followed Flipbook was only the default', () => {
  assert.equal(themed('{"paper":"light","panel":true}').look.get().paper, 'dark');
  const { look, turn } = themed('{"paper":"both"}');
  assert.equal(look.get().paper, 'both');
  turn({ theme: 'light' });
  assert.equal(look.get().paper, 'both');
});

test('a thumbnail is worked out again only when something it draws has changed', () => {
  const card = { id: 'a', tag: 'A', name: 'First', idea: '', state: 'ready', dir: 'runs/r1/a', mark: '12', away: '', error: '' };
  const props = { card, name: 'PostCard', kind: 'component', tokens: 't1', example: 'plain', paper: 'light', vars: { '--knob-gap': '4px' }, spot: undefined, part: undefined };
  assert.equal(sameThumb(props, { ...props, card: { ...card, idea: 'Another idea' }, vars: { ...props.vars } }), true);
  const { spot: _spot, part: _part, ...bare } = props;
  assert.equal(sameThumb(props, bare), true);
  assert.equal(sameThumb({ ...props, vars: undefined }, { ...props, vars: {} }), true);
  for (const [what, value] of Object.entries({ dir: 'runs/r1/b', mark: '13', state: 'broken' })) assert.equal(sameThumb(props, { ...props, card: { ...card, [what]: value } }), false, what);
  for (const [what, value] of Object.entries({ name: 'Post', kind: 'page', tokens: 't2', example: 'long', paper: 'dark', spot: 'Header', part: 'Header' })) {
    assert.equal(sameThumb(props, { ...props, [what]: value }), false, what);
    assert.equal(sameThumb({ ...props, [what]: value }, props), false, what);
  }
  for (const vars of [{ '--knob-gap': '5px' }, { '--knob-size': '4px' }, {}, undefined, { '--knob-gap': '4px', '--knob-size': '1px' }]) {
    assert.equal(sameThumb(props, { ...props, vars }), false);
    assert.equal(sameThumb({ ...props, vars }, props), false);
  }
});
