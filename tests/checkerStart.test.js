import './setup.js';
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { TICK_MS, makeChecker, runChecker } from '../server/checks/checker.js';
import { checkSoon } from '../server/mcp/agentState.js';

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

test('a variant just written is looked at right away, not at the next tick', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  let keys = [];
  let opened = 0;
  let read;
  const checker = runChecker({ own: true, on: () => true, find: () => 'own', open: () => (opened++, new Promise(() => {})), keys: () => keys });
  try {
    checkSoon();
    mock.timers.tick(1);
    assert.equal(opened, 0, 'nothing listens yet');
    checker.listen('http://127.0.0.1:5199', new Promise((done) => (read = done)));
    keys = ['r1/a/0@x'];
    checkSoon();
    mock.timers.tick(1);
    assert.equal(opened, 0, 'the files are still being read ahead');
    read();
    await new Promise((done) => setImmediate(done));
    checkSoon();
    assert.equal(opened, 0, 'the answer to the agent goes first');
    mock.timers.tick(1);
    assert.equal(opened, 1);
    checkSoon();
    mock.timers.tick(1);
    assert.equal(opened, 1, 'one browser at a time');
  } finally {
    checker.close();
    mock.timers.reset();
  }
});

test('while no design hung, asking which did reads no design', () => {
  let looked = 0;
  const checker = makeChecker({ own: true, on: () => true, find: () => 'own', keys: () => (looked++, ['r1/a/0@x']) });
  assert.deepEqual(checker.hung(), []);
  assert.equal(looked, 0);
});
