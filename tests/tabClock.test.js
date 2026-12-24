import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeClock, makeStreak, mayStart, tabStateOf, whoseFault } from '../src/checks/tabClock.ts';
import { makeGate, SAMPLE_AGAIN_MS } from '../src/checks/tabGate.ts';
import { IMPORT_LIMIT_MS, limitFor, neverDrew, NOT_RENDERED, PROBE_LIMIT_MS } from '../src/checks/checkHealth.ts';

const setUp = () => {
  const at = { now: 0, hidden: false };
  const clock = makeClock({ now: () => at.now, hidden: () => at.hidden });
  const ticks = (gap, n = 5) => {
    for (let i = 0; i < n; i++) {
      at.now += gap;
      clock.tick();
    }
  };
  return { at, clock, ticks };
};

test('a tab is judged by its timers as well as by what it says about being hidden', () => {
  assert.equal(tabStateOf(false, [500, 501, 510, 500, 505], 10), 'view');
  assert.equal(tabStateOf(false, [1000, 1000, 1000, 1000, 1000], 10), 'slow', 'a pane that claims to be in view but runs once a second');
  assert.equal(tabStateOf(false, [60000, 60000, 60000, 60000, 60000], 10), 'stalled');
  assert.equal(tabStateOf(false, [1200, 9000, 1200, 500, 1200], 10), 'view', 'long tasks of a heavy design are not a slow tab');
  assert.equal(tabStateOf(true, [1000], 10), 'slow');
  assert.equal(tabStateOf(true, [60000], 10), 'stalled');
  assert.equal(tabStateOf(true, [1000], 20000), 'stalled', 'it stalls before the late timer fires');
});

test('a watch keeps the worst state of a check, also after the tab is back in view', () => {
  const { at, clock, ticks } = setUp();
  const calm = clock.watch();
  ticks(500);
  calm.end();
  assert.deepEqual([calm.worst(), calm.slipped()], ['view', false]);
  const watch = clock.watch();
  at.hidden = true;
  clock.turned();
  ticks(1000, 2);
  at.hidden = false;
  clock.turned();
  ticks(500);
  watch.end();
  assert.equal(clock.state(), 'view');
  assert.equal(watch.worst(), 'slow');
  assert.deepEqual([watch.hidden(), calm.hidden()], [true, false]);
  const block = clock.watch();
  ticks(8000, 1);
  block.end();
  assert.deepEqual([block.worst(), block.slipped()], ['view', true], 'a blocked tab in view is a question for the sample');
});

test('a hidden tab may try a check once while it is slow and no other tab is in view', () => {
  assert.equal(mayStart('view', { othersInView: true, triedAway: true }), true);
  assert.equal(mayStart('slow', { othersInView: false, triedAway: false }), true);
  assert.equal(mayStart('slow', { othersInView: true, triedAway: false }), false);
  assert.equal(mayStart('slow', { othersInView: false, triedAway: true }), false);
  assert.equal(mayStart('stalled', { othersInView: false, triedAway: false }), false);
});

test('the sample decides between the tab and the design only when the tab is in doubt', async () => {
  let drawn = 0;
  const sample = (ok) => async () => (drawn++, ok);
  assert.equal(await whoseFault({ hidden: true, worst: 'slow', slipped: false, streak: false }, sample(true)), 'tab');
  assert.equal(await whoseFault({ hidden: false, worst: 'view', slipped: false, streak: false }, sample(false)), 'design');
  assert.equal(drawn, 0);
  assert.equal(await whoseFault({ hidden: false, worst: 'view', slipped: true, streak: false }, sample(true)), 'design');
  assert.equal(await whoseFault({ hidden: false, worst: 'view', slipped: false, streak: true }, sample(false)), 'tab');
  assert.equal(await whoseFault({ hidden: false, worst: 'slow', slipped: false, streak: false }, sample(true)), 'design', 'a heavy design slows a tab in view');
  assert.equal(drawn, 3);
});

test('a streak counts different designs, not tries of one', () => {
  const s = makeStreak(3);
  assert.deepEqual([s.failed('A'), s.failed('A'), s.failed('A'), s.failed('B'), s.failed('C')], [false, false, false, false, true]);
  s.reset();
  assert.equal(s.failed('D'), false);
});

const gateWith = ({ state = 'view', others = false, sample = true } = {}) => {
  const env = { state, others, sample, asked: 0, freed: 0, timers: [] };
  const gate = makeGate({ state: () => env.state, hidden: () => false, othersInView: async () => (env.asked++, env.others), drawSample: async () => env.sample, later: (fn, ms) => env.timers.push({ fn, ms }), onFree: () => env.freed++ });
  return { env, gate };
};
const watchOf = (worst, slipped = false) => ({ worst: () => worst, hidden: () => worst !== 'view', slipped: () => slipped, end() {} });

test('a check that failed in a hidden tab waits, and runs when the tab is back in view', async () => {
  const { env, gate } = gateWith({ state: 'slow' });
  assert.equal(await gate.mayRun('a'), true);
  assert.equal(await gate.fault('a', 'Card', watchOf('slow')), 'tab');
  gate.hold({ key: 'a' });
  assert.equal(await gate.mayRun('a'), false, 'it is not tried over and over while hidden');
  assert.deepEqual(gate.take(false), []);
  assert.equal(gate.waiting(), 1);
  env.state = 'view';
  gate.free();
  assert.equal(env.freed, 1);
  assert.deepEqual(gate.take(false), [{ key: 'a' }]);
  assert.equal(gate.waiting(), 0);
});

test('a hidden tab leaves checks to a tab in view, and takes them when that one goes', async () => {
  const { env, gate } = gateWith({ state: 'slow', others: true });
  assert.equal(await gate.mayRun('a'), false);
  gate.hold({ key: 'a' });
  gate.hold({ key: 'b' });
  gate.keepOnly(new Set(['a']));
  assert.deepEqual(gate.take(true), []);
  assert.deepEqual(gate.take(false), [{ key: 'a' }], 'the one the other tab checked is gone');
  env.state = 'view';
  env.asked = 0;
  assert.equal(await gate.mayRun('a'), true);
  assert.equal(env.asked, 0, 'a tab in view asks nobody');
});

test('many designs in a row that cannot be drawn hold the checks until the sample draws', async () => {
  const { env, gate } = gateWith({ sample: false });
  assert.equal(await gate.fault('a', 'A', watchOf('view')), 'design');
  assert.equal(await gate.fault('b', 'B', watchOf('view')), 'design');
  assert.equal(await gate.fault('c', 'C', watchOf('view')), 'tab');
  assert.equal(gate.state(), 'stalled');
  assert.equal(await gate.mayRun('d'), false);
  assert.deepEqual(env.timers.map((t) => t.ms), [SAMPLE_AGAIN_MS]);
  await env.timers[0].fn();
  assert.equal(env.timers.length, 2, 'it asks again');
  env.sample = true;
  await env.timers[1].fn();
  assert.deepEqual([gate.state(), env.freed], ['view', 1]);
});

test('a design that slows a tab in view is not held for ever', async () => {
  const { env, gate } = gateWith({ sample: false });
  const heavy = { worst: () => 'slow', hidden: () => false, slipped: () => true, end() {} };
  const said = [];
  for (let i = 0; i < 4; i++) {
    said.push(await gate.fault('a', 'A', heavy));
    gate.free();
  }
  assert.deepEqual(said, ['tab', 'tab', 'tab', 'design']);
  env.sample = true;
  assert.equal(await gate.fault('b', 'B', heavy), 'design');
});

test('when the sample draws, designs that cannot be drawn are at fault as before', async () => {
  const { gate } = gateWith({ sample: true });
  for (const name of ['A', 'B', 'C', 'D']) assert.equal(await gate.fault(name, name, watchOf('view')), 'design');
  assert.equal(gate.state(), 'view');
});

test('a slowed tab gives an import more time, and only a design that never drew is in doubt', () => {
  assert.equal(limitFor('component', true), IMPORT_LIMIT_MS);
  assert.equal(limitFor('component', true, true), IMPORT_LIMIT_MS * 3);
  assert.equal(limitFor('component', false, true), PROBE_LIMIT_MS);
  assert.equal(neverDrew([{ rule: 'render-error', text: NOT_RENDERED }]), true);
  assert.equal(neverDrew([{ rule: 'render-error', text: 'It could not render in any example or state. x' }]), false);
  assert.equal(neverDrew([{ rule: 'blank', text: 'Nothing is drawn in any example or state' }]), false);
});

