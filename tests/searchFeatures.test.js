import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardsOf } from '../src/flipbook/flip/cards.ts';
import { buildOf } from '../src/flipbook/flip/sharing.ts';
import { featuresOf } from '../src/flipbook/search/features.ts';
import { atRest, entriesOf, find } from '../src/flipbook/search/find.ts';
import { addressOf, parsePlace } from '../src/flipbook/shell/address.ts';
import { buildAsk } from '../src/flipbook/shell/asks.ts';
import { createDoors } from '../src/flipbook/shell/doors.ts';
import { shownAt } from '../src/flipbook/shell/places.ts';

const run = (id, name, more = {}) => ({ id, kind: 'page', name, brief: '', createdAt: '2026-12-01T00:00:00Z', picks: [], variants: ['a', 'b'].map((v) => ({ id: v, status: 'ready' })), ...more });
const item = (name, kind = 'page', spec = {}, more = {}) => ({ kind, name, dir: `${kind}s/${name}`, hasCode: true, stale: [], spec: { status: 'approved', examples: [], states: [], ...spec }, ...more });
const dataOf = (artifacts, runs = []) => ({ project: { artifacts, standards: [], tokens: { flat: [{ path: 'color.accent', name: '--color-accent', value: '#111', description: '', type: 'color' }] } }, runs });
const data = dataOf([item('HomeFeed'), item('PostCard', 'component'), item('AppFrame', 'shell')], [run('r1', 'HomeFeed')]);
const at = (hash, of = data) => featuresOf(of, shownAt(parsePlace(hash).place, of));
const the = (list, id) => list.find((f) => f.id === `feature:${id}`);
const search = (query, hash = '#/scenes/HomeFeed', of = data) => find([...entriesOf(of), ...at(hash, of)], query);
const doing = (query, ...rest) => search(query, ...rest).find((s) => s.title === 'Do')?.hits.map((h) => h.label) ?? [];

test('everyday words find the thing to do', () => {
  const wanted = { phone: 'See it on a phone', mobile: 'See it on a phone', responsive: 'See it on a phone', tablet: 'See it on a tablet', dark: 'See it in dark', share: 'Share', export: 'Share', send: 'Share', developer: 'Share', handoff: 'Share', version: 'Earlier versions', history: 'Earlier versions', restore: 'Earlier versions', old: 'Earlier versions', 'new scene': 'New scene', 'new component': 'New component' };
  for (const [query, label] of Object.entries(wanted)) assert.equal(doing(query)[0], label, query);
  const pages = (query) => search(query).find((s) => s.title === 'Pages').hits.map((h) => h.label);
  for (const query of ['brand', 'logo']) assert.deepEqual(pages(query).sort(), ['Design brief', 'Mood board', 'Tokens'], query);
  assert.deepEqual(pages('contrast'), ['Tokens']);
});

test('a design whose name matches comes before a thing to do', () => {
  const named = dataOf([item('Share'), item('ShareSheet', 'component'), item('PhoneFrame', 'component')]);
  for (const query of ['share', 'phone', 'share sheet']) assert.equal(search(query, '#/scenes', named)[0].title, 'Designs', query);
  assert.deepEqual(doing('home feed'), []);
  assert.equal(search('new scene')[0].title, 'Do');
  assert.ok(search('share').flatMap((s) => s.hits).every((h) => !('place' in h) && !('door' in h) && !('more' in h)));
});

test('nothing is added to an empty search', () => {
  assert.ok(!atRest([...entriesOf(data), ...at('#/scenes')], []).some((s) => s.title === 'Do'));
});

test('a feature acts on the design on screen, and a component uses its own width', () => {
  const part = at('#/system/components/PostCard');
  assert.deepEqual(the(part, 'phone').look, { part: 390 });
  assert.equal(the(part, 'share').note, 'Post card');
  assert.equal(addressOf(the(part, 'share').place), '#/system/components/PostCard');
  assert.deepEqual(the(at('#/activity/r1'), 'monitor').look, { scene: 1920 });
  assert.equal(addressOf(the(at('#/activity/r1'), 'versions').place), '#/activity/r1');
  assert.deepEqual(the(part, 'dark').look, { paper: 'dark' });
});

test('seeing it on a phone changes every design the page may show, whatever screen each is made for', () => {
  const phone = item('HomeFeed', 'page', { size: 'phone' });
  assert.deepEqual(the(at('#/scenes/HomeFeed', dataOf([phone])), 'tablet').look, { sized: { phone: 768 } });
  const round = run('r1', 'HomeFeed', { variants: [{ id: 'a', status: 'ready' }, { id: 'b', status: 'ready', size: 'tablet' }] });
  assert.deepEqual(the(at('#/scenes/HomeFeed', dataOf([phone], [round])), 'phone').look, { scene: 390, sized: { tablet: 390, phone: 390 } });
  assert.deepEqual(the(at('#/scenes/HomeFeed/version/v1', dataOf([phone])), 'phone').look, { scene: 390, sized: { phone: 390, tablet: 390, monitor: 390 } });
});

test('with no design on screen it uses the first scene, and leaves out what has nothing to act on', () => {
  assert.equal(addressOf(the(at('#/direction/brief'), 'share').place), '#/scenes/HomeFeed');
  assert.equal(the(at('#/system/tokens'), 'versions').note, 'Tokens');
  assert.equal(the(at('#/system/tokens'), 'phone').note, 'Home feed');
  const none = dataOf([item('PostCard', 'component')]);
  assert.deepEqual(at('#/settings/app', none).map((f) => f.label), ['New scene', 'New component', 'New rule', 'Save as a design system']);
  assert.deepEqual(featuresOf(null, null), []);
  const undrawn = dataOf([item('Empty', 'page', {}, { hasCode: false }), item('HomeFeed')]);
  assert.equal(the(at('#/scenes/Empty', undrawn), 'share').note, 'Home feed');
});

test('sharing leaves an earlier version or a dismissed round, which cannot be shared', () => {
  const old = at('#/scenes/HomeFeed/version/v1');
  assert.equal(addressOf(the(old, 'share').place), '#/scenes/HomeFeed');
  assert.equal(addressOf(the(old, 'dark').place), '#/scenes/HomeFeed/version/v1');
  const gone = dataOf([item('HomeFeed')], [run('r1', 'HomeFeed', { dismissed: 5 })]);
  assert.equal(addressOf(the(at('#/scenes/HomeFeed/round/r1', gone), 'share').place), '#/scenes/HomeFeed');
});

test('the new form opens in its own list, and stays where you are when you are there', () => {
  assert.equal(addressOf(the(at('#/direction'), 'new-component').place), addressOf(parsePlace('#/system/components').place));
  assert.equal(addressOf(the(at('#/scenes/HomeFeed'), 'new-scene').place), '#/scenes/HomeFeed');
});

test('what was asked for opens once, and not long after', () => {
  let now = 0;
  const doors = createDoors(() => now);
  let told = 0;
  doors.subscribe(() => told++);
  doors.ask('share');
  assert.equal(told, 1);
  assert.equal(doors.take('history'), false);
  assert.equal(doors.take('share'), true);
  assert.equal(doors.take('share'), false);
  doors.ask('share');
  now = 60_000;
  assert.equal(doors.take('share'), false);
});

test('only an approved design that is not in the app yet is offered for building', () => {
  const says = (artifact, id, r) => buildOf(cardsOf(r, artifact).find((c) => c.id === id), artifact, r);
  const from = { approvedFrom: { run: 'r1', variant: 'a' } };
  assert.equal(says(item('HomeFeed', 'page', from), 'now'), 'ask');
  assert.equal(says(item('HomeFeed', 'page', from), 'a', run('r1', 'HomeFeed', { approved: 'a' })), 'ask');
  assert.equal(says(item('HomeFeed', 'page', from), 'b', run('r2', 'HomeFeed')), 'first');
  assert.equal(says(undefined, 'a', run('r1', 'HomeFeed')), 'first');
  assert.equal(says(item('HomeFeed', 'page', { status: 'draft' }), 'now'), 'first');
  assert.equal(says(item('HomeFeed', 'page', { approvedFrom: { run: 'r2', variant: 'a' } }), 'a', run('r1', 'HomeFeed', { approved: 'a' })), '');
  assert.equal(says(item('PostCard', 'component', { link: { file: 'src/Card.tsx', export: 'Card' } }), 'now'), 'built');
  assert.equal(says(item('PostCard', 'component', { link: { file: 'src/Card.tsx', export: 'Card' } }, { inApp: 'gone' }), 'now'), '');
  assert.equal(says(item('AppFrame', 'shell'), 'now'), '');
  assert.equal(buildOf(undefined, undefined, undefined), '');
});

test('the request to build names the design, its kind and how to record it', () => {
  const text = buildAsk('page', 'HomeFeed');
  assert.match(text, /^Use Flipbook: build the approved design of the scene HomeFeed into my app\./);
  assert.match(text, /own components and tokens/);
  assert.match(text, /flipbook_library, action "built"/);
});

test('many matches keep the best five, and equal ones stay in the order they came', () => {
  const tokens = Array.from({ length: 40 }, (_, i) => ({ path: `brand.c${i + 10}`, name: `brand-c${i + 10}`, value: '#111', description: '', type: 'color' }));
  const many = { project: { artifacts: [], standards: [], tokens: { flat: [...tokens, { path: 'brand', name: 'brand', value: '#222', description: '', type: 'color' }] } }, runs: [] };
  const { hits } = find(entriesOf(many), 'brand').find((s) => s.title === 'Tokens');
  assert.deepEqual(hits.map((h) => h.token), ['brand', 'brand.c10', 'brand.c11', 'brand.c12', 'brand.c13']);
});

test('a flow is found by its name and its pages', () => {
  const some = dataOf([item('HomeFeed')]);
  some.project.flows = [{ id: 'sign-up', name: 'Sign up', pages: [{ label: 'Your plants' }] }];
  for (const query of ['sign up', 'plants', 'flow']) assert.equal(search(query, '#/scenes', some)[0].hits[0].href, '#/scenes/flow/sign-up', query);
});
