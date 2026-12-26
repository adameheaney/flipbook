import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askPhase, askedHere, stillAsked } from '../src/flipbook/activity/asked.ts';
import { createFailures, isBroken, mendAsk, whyFailed } from '../src/flipbook/flip/failures.ts';
import { around } from '../src/flipbook/flip/view.ts';
import { createLive } from '../src/flipbook/shell/live.ts';
import { roundLine } from '../src/flipbook/shell/places.ts';
import { describeLoadFailure } from '../src/preview/loadProblem.ts';

const broken = describeLoadFailure('Select', 'x', { message: 'The package "date-fns" is not installed.', file: 'components/Select/Select.tsx', line: 4 }, 'components/Select');

test('a design that cannot be drawn says why, and what to ask', () => {
  assert.equal(whyFailed(broken), 'It imports the package "date-fns", which is not installed in the workspace.');
  assert.match(mendAsk('Select', 'components/Select', broken), /^Use Flipbook: Select can't be drawn\. It imports .* It is in Select\.tsx, line 4\. .*Fix it\.$/);
  assert.match(mendAsk('Select', 'runs/r1/b', broken), /^Use Flipbook: variant B of Select, round r1, can't be drawn\./);
  assert.equal(mendAsk('Select', 'versions/.view/components/Select/v1', broken), '');
});

test('what cannot be drawn is told once, and forgotten when it draws', () => {
  const failures = createFailures();
  let told = 0;
  failures.subscribe(() => told++);
  failures.set('components/Select', null);
  failures.set('components/Select', broken);
  failures.set('components/Select', { ...broken });
  assert.deepEqual([told, failures.all().size], [1, 1]);
  failures.set('components/Select', null);
  assert.deepEqual([told, failures.all().size], [2, 0]);
});

test('the first request waits, then goes quiet, and starts again on Keep waiting', () => {
  const minute = 60_000;
  const asked = { kind: 'scenes', text: 'A page', at: 1000, waited: 0 };
  assert.equal(askPhase(asked, 0, 1000 + minute), 'busy');
  assert.equal(askPhase(asked, 0, 1000 + 4 * minute), 'quiet');
  assert.equal(askPhase({ ...asked, waited: 1000 + 4 * minute }, 0, 1000 + 5 * minute), 'busy');
  assert.equal(askPhase(asked, 1000 + 3 * minute, 1000 + 5 * minute), 'busy');
  assert.deepEqual(['scenes', 'activity', 'components'].map((kind) => Boolean(askedHere(asked, kind))), [true, true, false]);
  assert.deepEqual(['scenes', 'activity', 'shells'].map((kind) => Boolean(askedHere({ ...asked, kind: 'activity' }, kind))), [true, true, false]);
});

test('a row on the board is as wide as everything in it', () => {
  assert.deepEqual(around([{ x: 0, y: 10, w: 200, h: 100 }, { x: 214, y: 5, w: 350, h: 170 }]), { x: 0, y: 5, w: 564, h: 170 });
});

test('a round with one named design is told by its name', () => {
  const run = (notes) => ({ id: 'r', kind: 'page', name: 'Home', variants: [{ id: 'a', status: 'ready', notes }] });
  assert.equal(roundLine(run('Cover story: the lead first.')), 'Cover story');
  assert.equal(roundLine(run('')), 'One design to look at');
});

test('the workspace is known while its designs are still loading, and when they fail', async () => {
  const workspace = { current: { path: '/a', name: 'A', root: '/a/.flipbook' }, recent: [], missing: null };
  let fail;
  const live = createLive({ get: (path) => (path === 'workspace' ? Promise.resolve(workspace) : new Promise((_, no) => (fail = no))), subscribe: () => () => {}, leave() {} });
  live.start();
  await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual([live.get().phase, live.get().workspace?.current.name], ['opening', 'A']);
  fail(new Error('It broke'));
  await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual([live.get().phase, live.get().workspace?.current.name], ['lost', 'A']);
});

test('a design Flipbook did not answer for is not called broken, and is drawn again once it is back', () => {
  const lost = describeLoadFailure('Select', 'Failed to fetch', null, 'components/Select');
  assert.deepEqual([isBroken(lost), isBroken(broken), isBroken(undefined)], [false, true, false]);
  assert.equal(mendAsk('Select', 'components/Select', lost), '');
  assert.doesNotMatch(whyFailed(lost), /fetch/);
  assert.match(whyFailed({ ...lost, held: true }), /Close every Flipbook tab, wait 15 seconds/);
  assert.equal(isBroken(describeLoadFailure('Select', "Cannot read properties of undefined (reading 'map')", null, '')), true);
  const failures = createFailures();
  failures.set('components/Select', lost);
  failures.set('components/Tabs', broken);
  failures.back();
  assert.deepEqual(['components/Select', 'components/Tabs'].map(failures.turn), [1, 0]);
  failures.again('components/Tabs');
  assert.equal(failures.turn('components/Tabs'), 1);
});

test('the first request is over once a round made after it lands, and not before', () => {
  const asked = { kind: 'activity', text: 'A page', at: Date.parse('2026-01-02'), waited: 0 };
  const round = (kind, createdAt) => ({ id: createdAt, kind, name: 'Home', variants: [], createdAt });
  assert.equal(stillAsked(asked, [round('tokens', '2026-01-03'), round('page', '2026-01-01')]), asked);
  assert.equal(stillAsked(asked, [round('page', '2026-01-03')]), null);
  assert.equal(stillAsked(null, []), null);
});
