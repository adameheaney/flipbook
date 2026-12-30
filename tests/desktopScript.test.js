import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { OWN, close, desktopEnv } from '../scripts/desktop.mjs';
import { STILL_OPEN, pipePath } from '../desktop/place.js';

test('npm run desktop keeps to folders of its own, apart from the person\'s Flipbook', () => {
  const env = desktopEnv({ PATH: 'kept' });
  assert.equal(env.PATH, 'kept');
  assert.equal(env.FLIPBOOK_CONFIG_DIR, path.join(OWN, 'config'));
  assert.equal(env.FLIPBOOK_WORKSPACE, path.join(OWN, 'workspace'));
  assert.notEqual(pipePath(env), pipePath({}));
});

test('npm run desktop uses the folders it is given, as full paths', () => {
  const env = desktopEnv({ FLIPBOOK_CONFIG_DIR: 'my-config', FLIPBOOK_WORKSPACE: 'my-workspace' });
  assert.equal(env.FLIPBOOK_CONFIG_DIR, path.resolve('my-config'));
  assert.equal(env.FLIPBOOK_WORKSPACE, path.resolve('my-workspace'));
});

test('npm run desktop drops what an agent\'s own app may have set', () => {
  const env = desktopEnv({ ELECTRON_RUN_AS_NODE: '1', FLIPBOOK_PIPE: 'another' });
  assert.ok(!('ELECTRON_RUN_AS_NODE' in env));
  assert.ok(!('FLIPBOOK_PIPE' in env));
});

test('npm run desktop asks its open copy to close until it has', async () => {
  const codes = [STILL_OPEN, STILL_OPEN, 0];
  assert.equal(await close(() => codes.shift(), { step: 1 }), true);
  assert.deepEqual(codes, []);
});

test('npm run desktop gives up on a copy that stays open, and at once when the app cannot run', async () => {
  assert.equal(await close(() => STILL_OPEN, { ms: 5, step: 1 }), false);
  let asked = 0;
  assert.equal(await close(() => (asked++, null)), false);
  assert.equal(asked, 1);
});
