import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { openRound, staleLine, openTokenRounds } from '../src/status.ts';

const run = (id, name, statuses, over = {}) => ({ id, kind: 'component', name, brief: `brief ${id}`, instruction: '', engine: 'agent', picks: [], createdAt: `2026-01-01T00:00:${id}Z`, variants: statuses.map((status, i) => ({ id: 'abcd'[i], status })), ...over });

describe('openRound', () => {
  test('is the newest design round until it is approved', () => {
    assert.equal(openRound([run('02', 'Badge', ['ready']), run('01', 'Badge', ['ready'])]).id, '02');
    assert.equal(openRound([run('02', 'Badge', ['ready'], { approved: 'a' }), run('01', 'Badge', ['ready'])]), null);
  });
  test('looks past answers and stopped replies', () => {
    assert.equal(openRound([run('03', 'Badge', ['answer']), run('02', 'Badge', ['stopped']), run('01', 'Badge', ['ready', 'ready'])]).id, '01');
    assert.equal(openRound([run('01', 'Badge', ['answer'])]), null);
    assert.equal(openRound([]), null);
  });
});

test('staleLine names the first reason and counts the rest', () => {
  assert.equal(staleLine([]), '');
  assert.equal(staleLine([{ type: 'component', id: 'BerthCard', text: 'Component BerthCard changed, and this scene uses it' }], () => 'Berth card'), 'Berth card changed, and this scene uses it');
  assert.equal(staleLine([{ type: 'token', id: 'a', text: 'Token --a changed' }]), 'Token --a changed');
  assert.equal(staleLine([{ type: 'token', id: 'a', text: 'Token --a changed' }, { type: 'token', id: 'b', text: 'x' }, { type: 'token', id: 'c', text: 'y' }]), 'Token --a changed, and 2 more changes');
});

describe('tokens rounds', () => {
  const tokens = (id, statuses, over = {}) => run(id, 'Tokens', statuses, { kind: 'tokens', ...over });
  test('every tokens round with variants stays open until approved or refined', () => {
    const runs = [tokens('04', ['ready'], { picks: [{ runId: '03', variant: 'a', note: '' }] }), tokens('03', ['ready']), tokens('02', ['ready', 'generating']), tokens('01', ['ready'], { approved: 'a' })];
    assert.deepEqual(openTokenRounds(runs).map((r) => r.id), ['04', '02']);
  });
});

