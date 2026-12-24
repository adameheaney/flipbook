import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newerRound, newerSays, restingRound } from '../src/flipbook/flip/newer.ts';

const run = (id, statuses, more = {}) => ({ id, kind: 'page', name: 'Home', brief: '', variants: statuses.map((status, i) => ({ id: 'abc'[i], status })), ...more });
const r1 = run('r1', ['ready', 'ready']);
const r2 = run('r2', ['ready', 'generating']);

test('the newest round is named, numbered as the round bar numbers it', () => {
  const r3 = run('r3', ['generating']);
  assert.deepEqual(newerRound([r3, r2, r1], r1), { run: r3, n: 3 });
  assert.equal(newerRound([r2, r1], r2), null);
  assert.equal(newerRound([r2, r1], undefined), null);
  assert.equal(newerRound([r2], r1), null, 'a dismissed round is not in the list');
  assert.equal(newerRound([run('r2', ['ready'], { name: 'Other' }), r1], r1), null);
});

test('a round that ended empty is skipped, one still planning counts, and an approved one ends it', () => {
  assert.equal(newerRound([run('r3', ['stopped']), r2, r1], r1).n, 2);
  assert.equal(newerRound([run('r2', []), r1], r1).n, 2);
  assert.equal(newerRound([run('r3', ['ready'], { approved: 'a' }), r2, r1], r1), null);
});

test('it says how far the newer round is', () => {
  const says = (statuses, quiet) => newerSays({ run: run('r2', statuses), n: 2 }, quiet);
  assert.deepEqual(says([]), { state: 'drawing', title: 'Round 2 is being drawn', line: '' });
  assert.deepEqual(says(['generating']), { state: 'drawing', title: 'Round 2 is being drawn', line: '' });
  assert.equal(says(['ready', 'generating']).line, '1 ready, 1 still being drawn');
  assert.deepEqual(says(['generating'], true), { state: 'broken', title: 'Round 2 isn’t finished', line: 'Your agent went quiet' });
  assert.deepEqual(says(['ready', 'ready']), { state: 'ready', title: 'Round 2 is ready', line: '2 directions to choose from' });
  assert.deepEqual(says(['error']), { state: 'broken', title: 'Round 2 never finished', line: '' });
});

test('the round you are looking at stays when a newer one starts, until that one is approved', () => {
  const home = { kind: 'page', name: 'Home' };
  assert.equal(restingRound([r1], home, ''), r1);
  assert.equal(restingRound([run('r2', ['generating']), r1], home, 'r1'), r1);
  assert.equal(restingRound([r2, r1], home, 'r1'), r1);
  assert.equal(restingRound([r2, r1], home, ''), r2);
  assert.equal(restingRound([run('r2', ['ready'], { approved: 'a' }), r1], home, 'r1'), undefined);
  assert.equal(restingRound([r2], home, 'r1'), r2, 'a round that was dismissed is let go');
});
