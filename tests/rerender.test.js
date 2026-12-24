import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { runsByItem } from '../src/status.ts';

const run = (id, name, statuses, over = {}) => ({ id, kind: 'component', name, brief: '', instruction: '', engine: 'agent', picks: [], createdAt: `2026-01-01T00:00:${id}Z`, variants: statuses.map((status, i) => ({ id: 'abcd'[i], status })), ...over });

describe('runsByItem', () => {
  test('groups by kind and name', () => {
    assert.equal(runsByItem([run('04', 'Badge', ['ready']), run('03', 'Card', ['ready'], { kind: 'page' }), run('02', 'Card', ['ready']), run('01', 'Badge', ['error'])]).size, 3);
  });
  test('is built once per runs array', () => {
    const runs = [run('01', 'Badge', ['ready'])];
    assert.equal(runsByItem(runs), runsByItem(runs));
    assert.notEqual(runsByItem(runs), runsByItem([...runs]));
  });
});

