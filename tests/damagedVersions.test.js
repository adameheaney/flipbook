import { ROOT, resetRoot } from './setup.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as V from '../server/versions.js';
import { cleanup } from '../server/storage.js';

const INDEX = path.join(ROOT, 'versions/tokens/index.json');
const color = (value) => ({ color: { a: { $value: value, $type: 'color' } } });
const blobs = () => fs.readdirSync(path.join(ROOT, 'versions/blobs')).sort();

beforeEach(() => {
  resetRoot();
  V.forgetSyncs();
  for (const value of ['#111111', '#222222', '#333333']) {
    S.saveTokens(color(value));
    S.logDecision({ action: 'tokens-changed' });
    V.syncAll();
  }
});

test('a version list that does not parse is left as it is, and so are its files', async () => {
  const whole = fs.readFileSync(INDEX, 'utf8');
  const kept = blobs();
  for (const broken of [whole.slice(0, whole.length >> 1), `<<<<<<< HEAD\n${whole}`, '', '{}']) {
    fs.writeFileSync(INDEX, broken);
    S.forget();
    S.saveTokens(color('#444444'));
    V.syncAll();
    await cleanup();
    assert.equal(fs.readFileSync(INDEX, 'utf8'), broken);
    assert.deepEqual(kept.filter((b) => !blobs().includes(b)), []);
    assert.throws(() => V.list('tokens', 'tokens'), /tokens\/index\.json .*changes nothing in it/);
    assert.throws(() => V.restore('tokens', 'tokens', 'v1'), /index\.json .*changes nothing in it/);
  }
  fs.writeFileSync(INDEX, whole);
  S.forget();
  assert.equal(V.list('tokens', 'tokens').versions.length, JSON.parse(whole).versions.length + 1);
});
