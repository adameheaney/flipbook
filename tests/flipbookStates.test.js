import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askPhase, askedHere, stillAsked } from '../src/flipbook/activity/asked.ts';
import { crashFailure, createFailures, isBroken, mendAsk, troubleSays, versionTrouble, whyFailed } from '../src/flipbook/flip/failures.ts';
import { around } from '../src/flipbook/flip/view.ts';
import { createLive } from '../src/flipbook/shell/live.ts';
import { roundLine } from '../src/flipbook/shell/places.ts';
import { describeLoadFailure } from '../src/preview/loadProblem.ts';

const broken = describeLoadFailure('Select', 'x', { message: 'The package "date-fns" is not installed.', file: 'components/Select/Select.tsx', line: 4 }, 'components/Select');

test('a design that cannot be drawn says why, and what to ask', () => {
  assert.equal(whyFailed(broken), 'It imports the package "date-fns", which is not installed in the workspace.');
  assert.match(mendAsk('Select', 'components/Select', broken), /^Use Flipbook: Select can't be drawn\. It imports .* It is in Select\.tsx, line 4\. .*Fix it\.$/);
  assert.match(mendAsk('Select', 'runs/r1/b', broken), /^Use Flipbook: variant B of Select, round r1, can't be drawn\./);
});

const REDUCE = "Cannot read properties of undefined (reading 'reduce')";

test('an earlier version that no longer draws says so plainly, keeps the error apart, and asks for it back', () => {
  const dir = 'versions/.view/pages/Home/v3';
  const crash = crashFailure('Home', { example: 'empty', said: REDUCE });
  const says = troubleSays('Home', dir, crash);
  assert.equal(says.title, 'This version can’t be drawn here anymore');
  assert.doesNotMatch(says.title + says.line + says.where, /reduce/);
  assert.equal(says.said, REDUCE);
  assert.match(troubleSays('Select', 'versions/.view/components/Select/v1', broken).said, /date-fns[^]*Select\.tsx, line 4/);
  const ask = mendAsk('Home', dir, crash);
  assert.match(ask, /^Use Flipbook: version 3 of Home \(scene\) can't be drawn anymore, .* on the example "empty"\. The error said: .*reduce/);
  assert.match(ask, /picks \[\{ runId: "version", variant: "v3" \}\]/);
  assert.equal(mendAsk('Home', dir, { ...crash, lost: true }), '');
  assert.equal(troubleSays('Home', dir, { ...crash, lost: true }).title, 'Home didn’t load');
});

test('a design you have now that stops with an error names the example to its agent', () => {
  const crash = crashFailure('Home', { example: 'empty', said: REDUCE });
  assert.equal(troubleSays('Home', 'pages/Home', crash).title, 'Home can’t be drawn');
  assert.match(mendAsk('Home', 'pages/Home', crash), /on the example "empty"\. The error said: .*Fix it\.$/);
});

test('a crash belongs to its example, and is forgotten when that example draws', () => {
  const failures = createFailures();
  let told = 0;
  failures.subscribe(() => told++);
  failures.crash('pages/Home', { example: 'full', said: '' });
  assert.equal(told, 0);
  failures.crash('pages/Home', { example: 'empty', said: REDUCE });
  failures.crash('pages/Home', { example: 'empty', said: REDUCE });
  failures.crash('pages/Home', { example: 'full', said: '' });
  assert.deepEqual([told, [...failures.crashes('pages/Home').keys()], failures.all().size], [1, ['empty'], 0]);
  failures.crash('pages/Home', { example: 'empty', said: '' });
  assert.deepEqual([told, failures.crashes('pages/Home').size, failures.crashes('pages/Home') === failures.crashes('pages/Other')], [2, 0, true]);
});

test('when an example that stopped draws again, what the others said is forgotten too', () => {
  const failures = createFailures();
  failures.crash('d', { example: 'empty', said: REDUCE });
  failures.crash('d', { example: 'full', said: REDUCE });
  assert.equal(failures.crashes('d').size, 2);
  failures.crash('d', { example: 'full', said: '' });
  assert.equal(failures.crashes('d').size, 0);
});

test('a version is only in trouble for examples of its own', () => {
  const own = [{ id: 'full', label: 'Full' }, { id: 'late', label: 'Late' }];
  assert.deepEqual(versionTrouble('Home', undefined, new Map([['empty', REDUCE]]), own), { failing: [], whole: false });
  const some = versionTrouble('Home', undefined, new Map([['empty', REDUCE], ['late', REDUCE]]), own);
  assert.deepEqual([some.broken.crashedOn, some.failing, some.whole], ['late', ['Late'], false]);
  const none = versionTrouble('Home', undefined, new Map([['', REDUCE]]), []);
  assert.deepEqual([none.broken.crashedOn, none.failing, none.whole], ['', [], true]);
  assert.deepEqual(versionTrouble('Select', broken, new Map(), own), { broken, failing: [], whole: true });
  assert.equal(versionTrouble('Select', { ...broken, lost: true }, new Map(), own).broken, undefined);
});

test('an error that comes from the options chosen is not blamed on the design', () => {
  const crash = crashFailure('Badge', { example: 'new', said: REDUCE, options: '{"tone":"odd"}' });
  const version = 'versions/.view/components/Badge/v2';
  assert.equal(troubleSays('Badge', version, crash).title, 'Badge can’t be drawn with these options');
  assert.equal(mendAsk('Badge', version, crash), '');
  assert.match(mendAsk('Badge', 'components/Badge', crash), /on the example "new" with these options: \{"tone":"odd"\}\. The error said/);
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
