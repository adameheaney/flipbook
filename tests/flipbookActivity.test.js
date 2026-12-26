import './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildsPicks, drawingLine, earlierPlace, recentDesigns, secondLooks, topCards, whyLook } from '../src/flipbook/activity/rounds.ts';
import { askFor, cardsOf, landed } from '../src/flipbook/flip/cards.ts';
import { ASK_EVERY, createQuiet } from '../src/flipbook/shell/quiet.ts';
import { roundLine } from '../src/flipbook/shell/places.ts';
import { QUIET_MS, noteHeard, noteWork, quietRounds, resetQuiet } from '../server/mcp/quiet.js';

const v = (id, status = 'ready', more = {}) => ({ id, status, ...more });
const run = (id, name, variants, more = {}) => ({ id, kind: 'page', name, brief: '', instruction: '', engine: 'agent', picks: [], createdAt: '2026-12-01T00:00:00.000Z', variants, ...more });
const asks = [{ n: 1, name: 'Opening', fidelity: 'design', options: ['1a', '1b'] }, { n: 2, name: 'Notes', fidelity: 'design', options: ['2a', '2b'] }];
const asked = (chosen) => run('q', 'Post', [v('1a'), v('1b'), v('2a'), v('2b')], { decisions: asks, chosen });

describe('what the Activity list says', () => {
  test('the first design ready to look at is on top, and put-aside ones stay out', () => {
    const r = run('r', 'Home', [v('a', 'generating'), v('b'), v('c'), v('d')]);
    assert.deepEqual(topCards(r, undefined).map((c) => c.id), ['b', 'a', 'c']);
    assert.deepEqual(topCards({ ...r, approved: 'd' }, undefined, 1).map((c) => c.id), ['d']);
  });

  test('a question round counts what is left, then asks you to tell your agent', () => {
    assert.equal(roundLine(asked({})), '2 questions to settle');
    assert.equal(roundLine(asked({ 1: '1a' })), '1 question to settle');
    assert.equal(roundLine(asked({ 1: '1a', 2: '2b' })), 'Picks ready to combine');
  });

  test('a drawing round says when it is made from your picks, and when the agent went quiet', () => {
    const next = run('n', 'Post', [v('a', 'generating')], { picks: [{ runId: 'q', variant: '1a', note: '' }] });
    const plain = run('p', 'Post', [v('a', 'generating')], { picks: [{ runId: 'z', variant: 'a', note: '' }] });
    const runs = [next, plain, asked({}), run('z', 'Post', [v('a')])];
    assert.equal(buildsPicks(next, runs), true);
    assert.equal(drawingLine(next, runs, false), 'Your agent is building your picks');
    assert.equal(drawingLine(plain, runs, false), 'Your agent is drawing');
    assert.equal(drawingLine(next, runs, true), 'Your agent went quiet');
    assert.equal(roundLine(run('m', 'Home', [v('a'), v('b', 'generating')]), true), '1 ready, then your agent went quiet');
  });

  test('an approved round with one design opens the design itself, and any other opens the round', () => {
    const r = run('r', 'Home', [v('a')], { approved: 'a', approvedAt: 2 });
    const home = { kind: 'page', name: 'Home', hasCode: true, stale: [], dir: '', spec: { approvedFrom: { run: 'r', variant: 'a' } } };
    const at = (round, artifact = home, runs = [round]) => {
      const place = earlierPlace(round, artifact, runs);
      return [place.room, place.item, place.round];
    };
    assert.deepEqual(at(r), ['scenes', 'Home', '']);
    const round = ['activity', '', 'r'];
    assert.deepEqual(at({ ...r, aside: 2 }), round, 'it had other designs');
    assert.deepEqual(at(r, { ...home, spec: { approvedFrom: { run: 'later', variant: 'a' } } }), round, 'a later round replaced it');
    assert.deepEqual(at(r, null), round);
    assert.deepEqual(at({ ...r, kind: 'tokens' }), round);
    assert.deepEqual(at(r, home, [run('new', 'Home', [v('a')], { createdAt: '2026-12-05T00:00:00.000Z', requestedAt: 9 }), r]), round, 'its page would show the round waiting for you');
  });

  test('the calm page shows each design approved last once, and leaves out what is gone', () => {
    const art = (name, kind = 'page', hasCode = true) => ({ kind, name, hasCode, stale: [], spec: {}, dir: '' });
    const ok = (id, name, approvedAt, more) => run(id, name, [v('a')], { approved: 'a', approvedAt, ...more });
    const runs = [ok('1', 'Home', 1), ok('2', 'Post', 2), ok('3', 'Home', 3), ok('4', 'Gone', 4), ok('5', 'Tokens', 5, { kind: 'tokens' }), ok('6', 'Empty', 6), run('7', 'About', [v('a')])];
    const artifacts = [art('Post'), art('Home'), art('Empty', 'page', false), art('About')];
    assert.deepEqual(recentDesigns(artifacts, runs).map((a) => a.name), ['Home', 'Post']);
    assert.deepEqual(recentDesigns(artifacts, runs, 1).map((a) => a.name), ['Home']);
  });

  test('designs worth another look say what changed, and leave out what already waits', () => {
    const stale = (name, reasons) => ({ kind: 'page', name, stale: reasons, spec: {}, hasCode: true, dir: '' });
    const token = (id) => ({ type: 'token', id, text: '' });
    const items = [stale('Post', [token('a')]), stale('Home', [token('a')]), stale('About', [token('a')]), stale('Fine', [])];
    assert.deepEqual(secondLooks(items, [run('r', 'Home', [v('a')])]).map((a) => a.name), ['About', 'Post']);
    assert.equal(whyLook([token('a'), token('a')]), 'A token changed');
    assert.equal(whyLook([{ type: 'component', id: 'BerthCard' }]), 'Berth card changed');
    assert.equal(whyLook([{ type: 'component', id: 'One' }, { type: 'component', id: 'Two' }, token('a')]), '2 components and a token changed');
    assert.equal(whyLook([token('a'), token('b'), { type: 'shell', id: 'Main' }]), '2 tokens and its app shell changed');
    assert.equal(whyLook([{ type: 'app', id: 'x' }]), 'Your app’s own code changed');
    assert.equal(whyLook([{ type: 'new-kind', id: 'x' }]), 'Something it uses changed');
  });

  test('a design that landed is noticed once, and only an open one can be asked for', () => {
    const r = run('r', 'Home', [v('a'), v('b', 'generating'), v('c', 'stopped'), v('d', 'error')]);
    const cards = cardsOf(r, undefined);
    assert.deepEqual(landed(['a'], cards), []);
    assert.deepEqual(landed(['a'], cardsOf(run('r', 'Home', [v('a'), v('b')]), undefined)), ['b']);
    const ask = (id, quiet = false, of = r) => askFor(of, cards.find((c) => c.id === id), 'Home', quiet)?.label ?? null;
    assert.deepEqual([ask('a'), ask('b'), ask('b', true), ask('c'), ask('d')], [null, null, 'Ask it to finish B', 'Ask it to finish C', 'Ask it to fix D']);
    assert.equal(ask('c', false, { ...r, approved: 'a' }), null);
  });
});

test('quiet rounds are asked about only while something is being drawn', async () => {
  let answers = 0;
  let timers = [];
  const quiet = createQuiet(async () => (answers++, { quiet: answers > 1 ? ['r'] : [] }), (fn, ms) => (timers.push([fn, ms]), timers.length), () => (timers = []));
  const settle = () => new Promise((done) => setImmediate(done));
  quiet.watch([run('r', 'Home', [v('a')])]);
  await settle();
  assert.equal(answers, 0);
  quiet.watch([run('r', 'Home', [v('a', 'generating')])]);
  await settle();
  assert.deepEqual(quiet.get(), []);
  assert.equal(timers.length, 1);
  assert.equal(timers[0][1], ASK_EVERY);
  await timers[0][0]();
  assert.deepEqual(quiet.get(), ['r']);
  quiet.watch([run('r', 'Home', [v('a')])]);
  assert.deepEqual(quiet.get(), []);
  assert.equal(timers.length, 0);
});

describe('which rounds went quiet', () => {
  const T = Date.parse('2026-12-01T10:00:00.000Z');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-quiet-'));
  const r = run('r', 'Home', [v('a', 'generating')], { createdAt: new Date(T).toISOString() });
  const late = T + QUIET_MS + 1;

  test('three minutes with nothing new, and a call from the agent drawing it clears it', () => {
    resetQuiet();
    noteWork('one', 'r', T);
    assert.deepEqual(quietRounds([r], root, T + QUIET_MS), []);
    assert.deepEqual(quietRounds([r], root, late), ['r']);
    noteHeard('two', late);
    assert.deepEqual(quietRounds([r], root, late), ['r']);
    noteHeard('one', late);
    assert.deepEqual(quietRounds([r], root, late), []);
  });

  test('after a restart any call counts, since which agent drew it is not known', () => {
    resetQuiet();
    assert.deepEqual(quietRounds([r], root, late), ['r']);
    noteHeard(null, late);
    assert.deepEqual(quietRounds([r], root, late), []);
  });

  test('files being written in the round count as news', () => {
    resetQuiet();
    const file = path.join(root, 'runs', 'r', 'a', 'Home.tsx');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '');
    fs.utimesSync(file, late / 1000, late / 1000);
    assert.deepEqual(quietRounds([r], root, late + 1000), []);
    assert.deepEqual(quietRounds([r], root, late + QUIET_MS + 1000), ['r']);
  });

  test('a settled or finished round is never quiet', () => {
    resetQuiet();
    const settled = [{ ...r, approved: 'a' }, { ...r, dismissed: 1 }, { ...r, variants: [v('a'), v('b', 'stopped')] }];
    assert.deepEqual(quietRounds(settled, root, late + 10 * QUIET_MS), []);
  });
});
