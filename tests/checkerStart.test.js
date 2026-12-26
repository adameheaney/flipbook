import './setup.js';
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { TICK_MS, runChecker } from '../server/checks/checker.js';

test('its first look waits until the files have been read ahead', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  let looked = 0;
  let read;
  const checker = runChecker({ own: true, on: () => true, find: () => 'own', open: () => new Promise(() => {}), keys: () => (looked++, []) });
  try {
    checker.listen('http://127.0.0.1:5199', new Promise((done) => (read = done)));
    assert.equal(checker.ready(), true, 'checks are still promised');
    mock.timers.tick(3 * TICK_MS);
    assert.equal(looked, 0);
    read();
    await new Promise((done) => setImmediate(done));
    mock.timers.tick(TICK_MS);
    assert.equal(looked, 1);
  } finally {
    checker.close();
    mock.timers.reset();
  }
});
