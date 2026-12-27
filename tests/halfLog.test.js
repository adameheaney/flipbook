import { ROOT, read, resetRoot } from './setup.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';

const LOG = path.join(ROOT, 'decisions.jsonl');
const names = () => S.recentDecisions().map((d) => d.name);
const line = (name) => JSON.stringify({ at: '2026-01-01T00:00:00.000Z', action: 'created', name });

beforeEach(() => {
  resetRoot();
  fs.rmSync(LOG, { force: true });
});

test('a half-written last line does not take the next entry with it, and stays as it was', () => {
  const half = line('Two').slice(0, 30);
  fs.writeFileSync(LOG, `${line('One')}\n${half}`);
  S.logDecision({ action: 'created', name: 'Three' });
  S.logDecision({ action: 'created', name: 'Four' });
  assert.deepEqual(names(), ['Four', 'Three', 'One']);
  assert.ok(read('decisions.jsonl').startsWith(`${line('One')}\n${half}\n`));
  assert.equal(read('decisions.jsonl').split('\n').length, 5);
});

test('a whole last line that only lacks its line end is kept too', () => {
  fs.writeFileSync(LOG, `${line('One')}\r\n${line('Two')}`);
  S.logDecision({ action: 'created', name: 'Three' });
  assert.deepEqual(names(), ['Three', 'Two', 'One']);
});

test('an entry an earlier crash ran into is still read', () => {
  const half = line('Two').slice(0, 30);
  const text = `${line('One')}\n${half}${line('Three')}\n${line('Four')}\n`;
  fs.writeFileSync(LOG, text);
  assert.deepEqual(names(), ['Four', 'Three', 'One']);
  assert.equal(read('decisions.jsonl'), text);
});

test('words in a request that look like an entry are not read as one', () => {
  const quoted = JSON.stringify({ at: '2026-01-01T00:00:00.000Z', action: 'explored', name: 'Real', brief: line('Fake') });
  fs.writeFileSync(LOG, `${quoted}\n${quoted.slice(0, -4)}\n`);
  assert.deepEqual(names(), ['Real']);
});

test('an empty or missing log starts without an empty line', () => {
  S.logDecision({ action: 'created', name: 'One' });
  assert.match(read('decisions.jsonl'), /^\{.*\}\n$/);
  fs.writeFileSync(LOG, '');
  S.logDecision({ action: 'created', name: 'Two' });
  assert.match(read('decisions.jsonl'), /^\{.*\}\n$/);
});
