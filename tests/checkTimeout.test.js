import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROBE_LIMIT_MS, IMPORT_LIMIT_MS, IMPORT_HEAVY_MS, ProbeTimedOut, retryDelay, CHECK_TRIES, waitWhile, withinLimit, limitFor, triesFor } from '../src/checks/checkHealth.ts';

test('a probe that never settles is stopped at the limit, and its signal tells it to clean up', async () => {
  let seen;
  const started = Date.now();
  await assert.rejects(
    withinLimit((signal) => {
      seen = signal;
      return new Promise(() => {});
    }, 40),
    (err) => err instanceof ProbeTimedOut,
  );
  assert.ok(Date.now() - started >= 30);
  assert.equal(seen.aborted, true);
  assert.ok(seen.reason instanceof ProbeTimedOut, 'the probe sees why it was stopped');
});

test('a probe that finishes in time keeps its answer and is not stopped', async () => {
  let seen;
  const out = await withinLimit(async (signal) => {
    seen = signal;
    return { findings: [] };
  }, 1000);
  assert.deepEqual(out, { findings: [] });
  assert.equal(seen.aborted, false);
});

test('a probe that fails, at once or later, fails with its own error', async () => {
  await assert.rejects(withinLimit(() => Promise.reject(new Error('dev server restarting')), 1000), /dev server restarting/);
  await assert.rejects(
    withinLimit(() => {
      throw new Error('thrown before any await');
    }, 1000),
    /thrown before any await/,
  );
});

test('a design round check keeps the long limit and four tries, also as the default for every other probe', () => {
  assert.equal(PROBE_LIMIT_MS, 180_000);
  for (const kind of ['component', 'page', 'shell']) assert.equal(limitFor(kind, false), PROBE_LIMIT_MS, kind);
  assert.equal(limitFor('component'), PROBE_LIMIT_MS);
  assert.equal(triesFor(false), CHECK_TRIES);
  assert.equal(triesFor(), CHECK_TRIES);
  assert.equal(CHECK_TRIES, 4);
  let total = 0;
  for (let n = 1; n <= CHECK_TRIES; n++) total += PROBE_LIMIT_MS + (n < CHECK_TRIES ? retryDelay(n) : 0);
  assert.ok(total < 20 * 60_000, `${CHECK_TRIES} timed-out tries end within 20 minutes`);
});

test('an imported component gets a short limit and two tries; imported scenes and shells get a minute', () => {
  assert.equal(limitFor('component', true), IMPORT_LIMIT_MS);
  assert.ok(IMPORT_LIMIT_MS <= 30_000);
  assert.equal(limitFor('page', true), IMPORT_HEAVY_MS);
  assert.equal(limitFor('shell', true), IMPORT_HEAVY_MS);
  assert.equal(IMPORT_HEAVY_MS, 60_000);
  assert.equal(triesFor(true), 2);
});

test('a busy flag that is never cleared holds the queue only up to the limit', async () => {
  let t = 0;
  const now = () => t;
  const pause = async () => {
    t += 500;
  };
  assert.equal(await waitWhile(() => true, pause, 2000, now), false);
  assert.equal(t, 2000);
  let left = 2;
  t = 0;
  assert.equal(await waitWhile(() => left-- > 0, pause, 2000, now), true);
  assert.equal(t, 1000);
});

test('a stopped probe stops counting as probing at once, even while it still waits on something that never settles', async () => {
  const { isProbing, whileProbing } = await import('../src/clipboardGuard.ts');
  const stop = new AbortController();
  const stuck = whileProbing(() => new Promise(() => {}), stop.signal);
  assert.equal(isProbing(), true);
  stop.abort(new ProbeTimedOut(10));
  assert.equal(isProbing(), false, 'clipboard writes are not dropped for the rest of the tab');
  const done = await whileProbing(async () => 'ok', stop.signal);
  assert.equal(done, 'ok');
  assert.equal(isProbing(), false, 'the count does not go below zero or stay up');
  const ended = new AbortController();
  await whileProbing(async () => {
    ended.abort();
  }, ended.signal);
  assert.equal(isProbing(), false, 'a probe that ends and is aborted is counted down once');
  void stuck;
});

test('a probe given a time limit through withinLimit leaves probing when it times out', async () => {
  const { isProbing, whileProbing } = await import('../src/clipboardGuard.ts');
  await assert.rejects(withinLimit((signal) => whileProbing(() => new Promise(() => {}), signal), 20), ProbeTimedOut);
  assert.equal(isProbing(), false);
});
