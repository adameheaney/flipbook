import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FLIPBOOK_DIR } from './setup.js';

test('the starter standards.json starts with no rules', () => {
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(FLIPBOOK_DIR, 'server/starter/standards.json'), 'utf8')), []);
});
