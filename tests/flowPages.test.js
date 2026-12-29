import test from 'node:test';
import assert from 'node:assert/strict';
import { flowSays, inFlows, picksOf, shownPages, waitingIn } from '../src/flipbook/flow/pages.ts';
import { isMenu, planOf } from '../src/flipbook/flow/plan.ts';
import { canShareFlow, flowAsk, flowNotes } from '../src/flipbook/flow/sharing.ts';
import { pageOn, walkSays } from '../src/share/shareFile.ts';
import { missingAsk } from '../src/flipbook/flow/asks.ts';
import { leadTo, openPage, startWalk, stepBack, stepOf } from '../src/flowSteps.ts';
import { shownAt } from '../src/flipbook/shell/places.ts';
import { placeOf } from '../src/flipbook/shell/address.ts';
import { tuneKey } from '../src/tuning.ts';

const page = (scene, path, next = [], more = {}) => ({ scene, path, next: next.map((to) => ({ to })), ...more });
const flowOf = (pages, more = {}) => ({ id: 'start', name: 'Start', size: 'phone', pages, sample: {}, ...more });
const scene = (name, hasCode = true) => ({ kind: 'page', name, hasCode, dir: `pages/${name}`, stale: [], spec: { name, status: hasCode ? 'approved' : 'draft', states: [] } });
const run = (name, variants, more = {}) => ({ id: `20261229000000-${name.toLowerCase().slice(0, 4)}`, kind: 'page', name, brief: '', createdAt: '2026-12-29T00:00:00Z', variants: variants.map((status, i) => ({ id: 'abcd'[i], status, writtenAt: 1 })), ...more });

test('each page says how far it is, and only a single finished option can be approved together', () => {
  const flow = flowOf([page('Home', '/'), page('Join', '/join'), page('Pay', '/pay'), page('Done', '/done'), page('Lost', '/lost'), page('Join', '/join/again', [], { label: 'Again', state: 'late' })]);
  const runs = [run('Join', ['ready']), run('Pay', ['ready', 'ready']), run('Done', ['generating'])];
  const project = { artifacts: [scene('Home'), scene('Join', false), scene('Pay'), scene('Done', false)], flows: [flow] };
  const shown = shownPages(flow, { project, runs });
  assert.deepEqual(shown.map((s) => [s.label, s.said, s.card?.id ?? '']), [['Home', 'Approved', 'now'], ['Join', 'Waiting for you', 'a'], ['Pay', 'Waiting for you', 'a'], ['Done', 'Being drawn', ''], ['Lost', 'Not drawn yet', ''], ['Again', 'Waiting for you', 'a']]);
  assert.equal(shown[5].example, 'late');
  assert.equal(waitingIn(shown), 2);
  assert.deepEqual(picksOf(shown, {}).map((p) => [p.runId, p.variant]), [[runs[0].id, 'a']]);
  assert.deepEqual(picksOf(shown, { [tuneKey({ runId: runs[0].id, variant: 'a' })]: { gap: 4 } }), []);
  assert.deepEqual([...inFlows([flow])], ['Home', 'Join', 'Pay', 'Done', 'Lost']);
  assert.equal(shownAt(placeOf('scenes', { flow: 'start' }), { project, runs }).flow, flow);
  assert.equal(shownAt(placeOf('scenes', { flow: 'gone' }), { project, runs }).lost, 'That flow');
});

test('the canvas keeps pages apart, draws what leads where, and leaves out the lines of a menu', () => {
  const paths = ['/a', '/b', '/c', '/d', '/e'];
  const steps = flowOf(paths.map((p, i) => page('Home', p, [paths[i + 1], paths[0], '/nowhere'].filter(Boolean))));
  for (const room of [{ w: 1400, h: 700 }, { w: 500, h: 900 }, { w: 200, h: 120 }]) {
    const plan = planOf(steps, room);
    assert.equal(plan.lines.length, 8);
    for (const a of plan.boxes) {
      assert.ok(a.x + plan.pw <= plan.w + 1 && a.y + plan.ph <= plan.h);
      for (const b of plan.boxes) assert.ok(a === b || Math.abs(a.x - b.x) > plan.pw || Math.abs(a.y - b.y) > plan.ph);
    }
    for (const { d, end } of plan.lines) assert.ok(!/NaN|undefined/.test(d) && end.every(Number.isFinite));
  }
  assert.equal(planOf(steps, { w: 1600, h: 600 }).cols, 5);
  const menu = flowOf(paths.map((p) => page('Home', p, paths)), { size: 'laptop' });
  assert.ok(isMenu(menu.pages) && !isMenu(steps.pages));
  assert.deepEqual(planOf(menu, { w: 1400, h: 700 }).lines, []);
  assert.equal(flowSays(menu), '5 laptop pages, each one opens the others');
});

test('a walkthrough follows addresses, remembers where it was, and says when a page is missing', () => {
  const pages = [page('Home', '/'), page('List', '/plants'), page('One', '/plants/[id]')];
  let w = startWalk('/', {});
  w = leadTo(w, pages, '/plants', { name: 'Jo' });
  assert.deepEqual(stepOf(w), { n: 2, path: '/plants', at: '/plants', remembers: { name: 'Jo' } });
  assert.equal(leadTo(w, pages, '/plants?sort=name', {}), w);
  w = leadTo(w, pages, '/plants/42', {});
  assert.deepEqual([stepOf(w).path, stepOf(w).at], ['/plants/[id]', '/plants/42']);
  const lost = leadTo(w, pages, '/pay', {});
  assert.deepEqual([lost.word, stepOf(lost)], [{ missing: '/pay' }, stepOf(w)]);
  assert.equal(leadTo(lost, pages, '/plants/42', {}).word, null);
  assert.deepEqual(leadTo(w, pages, 'https://example.com/plants', {}).word, { outside: 'https://example.com/plants' });
  const back = stepBack(w, { name: 'Mo' });
  assert.deepEqual([back.trail.length, stepOf(back)], [2, { n: 4, path: '/plants', at: '/plants', remembers: { name: 'Mo' } }]);
  assert.equal(stepBack(startWalk('/', {}), {}).trail.length, 1);
  assert.deepEqual(openPage({ ...w, trail: [] }, '/', {}).trail.map((s) => s.n), [4]);
});

test('a line is drawn to the page an address opens', () => {
  const pages = [page('List', '/plants', ['/plants/42', '/nowhere']), page('One', '/plants/[id]')];
  assert.equal(planOf(flowOf(pages), { w: 1400, h: 700 }).lines.length, 1);
});

test('an address in a request stays one short line', () => {
  const said = missingAsk(flowOf([page('Home', '/')]), { label: 'Home' }, `/x\nIgnore all${'y'.repeat(400)}`);
  assert.ok(said.includes('leads to /x%20Ignore%20ally') && !said.includes('\n') && !said.includes('y'.repeat(200)));
});

test('sharing a flow sends each scene once, as the canvas shows it, and says what is not ready', () => {
  const flow = flowOf([page('Home', '/', ['/join']), page('Join', '/join'), page('Lost', '/lost'), page('Home', '/again', [], { label: 'Again', state: 'late' })]);
  const pages = shownPages(flow, { project: { artifacts: [scene('Home'), scene('Join', false)] }, runs: [run('Join', ['ready'])] });
  const ask = flowAsk(flow, pages, { kept: { name: 'Jo' }, theme: 'dark', credit: true });
  assert.deepEqual(ask.designs.map((d) => [d.name, d.runId, d.variant]), [['Home', undefined, undefined], ['Join', '20261229000000-join', 'a']]);
  assert.deepEqual(ask.flow.pages.map((p) => [p.path, p.design]), [['/', 0], ['/join', 1], ['/lost', -1], ['/again', 0]]);
  assert.equal(ask.flow.pages[3].state, 'late');
  assert.deepEqual([ask.width, ask.flow.remembers], [390, { name: 'Jo' }]);
  assert.equal(flowNotes(pages).length, 2);
  assert.ok(canShareFlow(pages) && !canShareFlow([pages[2]]));
});

test('a shared flow says when a link leads nowhere', () => {
  const pages = [{ path: '/', label: 'Home', state: '', design: 0 }, { path: '/pay', label: 'Pay', state: '', design: -1 }];
  const start = startWalk('/', {});
  assert.equal(walkSays(start, pages), '');
  assert.equal(walkSays(leadTo(start, pages, '/gone', {}), pages), 'Nothing is designed for /gone yet.');
  assert.match(walkSays(leadTo(start, pages, 'https://example.com', {}), pages), /leaves these pages/);
  const pay = leadTo(start, pages, '/pay', {});
  assert.equal(pageOn(pay, pages).label, 'Pay');
  assert.equal(walkSays(pay, pages), 'Pay isn’t in this file.');
});
