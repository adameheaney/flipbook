import { test } from 'node:test';
import assert from 'node:assert/strict';
import { originLine, parseItems } from '../src/ruleText.ts';
import { leafAt, setAt } from '../src/tokenLeaf.ts';

test('a token leaf is set, read and removed without touching the raw tokens', () => {
  const raw = { color: { blue: { $value: '#00f' } } };
  const next = setAt(raw, 'color.blue.500', { $value: '#11f' });
  assert.deepEqual(next, { color: { blue: { 500: { $value: '#11f' } } } });
  assert.deepEqual(raw, { color: { blue: { $value: '#00f' } } });
  assert.deepEqual(leafAt(next, 'color.blue.500'), { $value: '#11f' });
  assert.deepEqual(leafAt(next, 'space.1'), {});
  assert.deepEqual(setAt(next, 'color.blue.500', undefined), { color: { blue: {} } });
});

test('rule words: covered names and where a rule came from', () => {
  assert.deepEqual(parseItems('button, avatar,, button'), ['Button', 'Avatar']);
  assert.equal(originLine({ by: 'person' }), 'From you');
  assert.equal(originLine({ by: 'agent', said: ' keep it calm ' }), 'Added by the agent, from your words: “keep it calm”');
  assert.equal(originLine(undefined), '');
});

