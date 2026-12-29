import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { makeChecks, idleFirst, couldNotCheck, IMPORT_TRIES } from '../src/checks/checkHealth.ts';
import { pendingChecks, checksBody, onlyWith } from '../src/checks/renderMath.ts';
import { approvedJobs, approvedKey, mayRecheck, nextUp, recheckKeys } from '../src/checks/recheck.ts';

const tick = () => new Promise((r) => setTimeout(r, 0));

function gate() {
  const open = new Map();
  const started = [];
  const run = (job) =>
    new Promise((resolve) => {
      started.push(job.key);
      open.set(job.key, resolve);
    });
  const finish = async (key) => {
    open.get(key)();
    open.delete(key);
    await tick();
    await tick();
  };
  return { run, started, open, finish };
}

test('the pool runs up to four import checks at once and starts the next as one ends', async () => {
  const g = gate();
  const pool = makeChecks(4, g.run);
  pool.set([1, 2, 3, 4, 5, 6].map((n) => ({ key: `k${n}`, at: n, imported: true })));
  await tick();
  assert.deepEqual(g.started, ['k1', 'k2', 'k3', 'k4']);
  assert.equal(pool.running(), 4);
  assert.equal(pool.waiting(), 2);
  await g.finish('k2');
  assert.deepEqual(g.started, ['k1', 'k2', 'k3', 'k4', 'k5']);
  for (const k of ['k1', 'k3', 'k4', 'k5']) await g.finish(k);
  assert.deepEqual(g.started, ['k1', 'k2', 'k3', 'k4', 'k5', 'k6']);
  await g.finish('k6');
  assert.equal(pool.busy(), false);
});

test('among import ports the oldest written goes first, so a burst of new writes cannot starve an older one', async () => {
  const g = gate();
  const pool = makeChecks(1, g.run);
  pool.set([{ key: 'old', at: 10, imported: true }]);
  await tick();
  pool.set([{ key: 'b', at: 300, imported: true }, { key: 'a', at: 200, imported: true }, { key: 'older', at: 20, imported: true }]);
  pool.add({ key: 'retried', at: 15, imported: true });
  await g.finish('old');
  await g.finish('retried');
  await g.finish('older');
  await g.finish('a');
  assert.deepEqual(g.started, ['old', 'retried', 'older', 'a', 'b']);
});

test('a job already running or queued is not started twice', async () => {
  const g = gate();
  const pool = makeChecks(4, g.run);
  pool.set([{ key: 'x', at: 1, imported: true }, { key: 'x', at: 1, imported: true }]);
  await tick();
  pool.set([{ key: 'x', at: 1, imported: true }, { key: 'y', at: 2, imported: true }]);
  pool.add({ key: 'y', at: 2, imported: true });
  await tick();
  assert.deepEqual(g.started, ['x', 'y']);
});

test('a check that throws frees its slot', async () => {
  const seen = [];
  const pool = makeChecks(1, async (job) => {
    seen.push(job.key);
    throw new Error('boom');
  });
  pool.set([{ key: 'a', at: 1, imported: true }, { key: 'b', at: 2 }, { key: 'c', at: 3, imported: true }]);
  for (let i = 0; i < 6; i++) await tick();
  assert.deepEqual(seen, ['b', 'a', 'c'], 'a throwing design check also frees the way for the ports');
  assert.equal(pool.busy(), false);
});

test('only a lone check waits for idle time', () => {
  assert.equal(idleFirst(0, 1), true);
  assert.equal(idleFirst(3, 1), false);
  assert.equal(idleFirst(0, 2), false);
});

test('an imported port says how many times it was tried', () => {
  assert.match(couldNotCheck(IMPORT_TRIES).text, /2 times/);
});

test('a landed import port is still checked and its result says what it landed as; a design round body carries the tokens', () => {
  const now = 1_000_000_000;
  const runs = [
    { id: 'imp', kind: 'component', name: 'Chip', approved: 'a', import: { from: 'x' }, variants: [{ id: 'a', status: 'ready', writtenAt: now - 10 }] },
    { id: 'des', kind: 'page', name: 'Home', variants: [{ id: 'a', status: 'ready', writtenAt: now - 5 }] },
    { id: 'done', kind: 'page', name: 'About', approved: 'a', variants: [{ id: 'a', status: 'ready', writtenAt: now }] },
  ];
  const [des, imp, ...rest] = pendingChecks(runs, new Set(), 'h1');
  assert.equal(rest.length, 0, 'a decided design round is not checked');
  assert.equal(imp.key, 'imp/a/new/landed@h1', 'a port checked before it landed is checked again once it lands');
  assert.equal(des.key, 'des/a/new@h1');
  assert.equal(imp.imported, true);
  assert.deepEqual(imp.landed, { kind: 'component', name: 'Chip' });
  assert.equal(des.kind, 'page');
  assert.equal(des.imported, undefined);
  const found = { findings: [{ rule: 'overflow', text: 't' }], shape: [], contentWidths: undefined };
  assert.deepEqual(checksBody(imp, found), { runId: 'imp', variant: 'a', writes: 0, findings: found.findings, shape: [], contentWidths: undefined, tokens: 'h1', kind: 'component', name: 'Chip' });
  assert.deepEqual(Object.keys(checksBody(des, found)), ['runId', 'variant', 'writes', 'findings', 'shape', 'contentWidths', 'tokens']);
});

test('import ports are not cut to the design backlog', () => {
  const variants = Array.from({ length: 20 }, (_, i) => ({ id: `v${i}`, status: 'ready', writtenAt: i + 1 }));
  assert.equal(pendingChecks([{ id: 'imp', kind: 'component', name: 'Chip', import: { from: 'x' }, variants }], new Set(), 'h').length, 20);
});

test('an option is checked again when the tokens go back to what they were', () => {
  const taken = new Set();
  const runs = (checkedTokens) => [{ id: 'r1', kind: 'component', name: 'Chip', variants: [{ id: 'a', status: 'ready', checked: 1, checkedTokens }] }];
  const tries = new Map();
  const check = (was, now) => {
    onlyWith(now, taken, tries);
    const jobs = pendingChecks(runs(was), taken, now);
    for (const { key } of jobs) {
      taken.add(key);
      tries.set(key, 3);
    }
    return jobs.length;
  };
  assert.equal(check('', 'one'), 1);
  assert.equal(check('', 'one'), 0, 'not twice while its result is on the way');
  assert.equal(check('one', 'two'), 1);
  assert.equal(check('two', 'one'), 1);
  onlyWith('two', taken, tries);
  assert.equal(tries.size, 0, 'and its earlier failures no longer count');
  assert.equal(check('one', 'one'), 0);
  assert.equal(check('two', 'one'), 1, 'also when another browser did the check in between');
});

describe('rechecking approved items in the background', () => {
  const quiet = { visible: true, idle: true, waiting: 0, running: 0, designBusy: false, showing: false };
  test('a recheck starts only when the tab is visible, idle and nothing else is checking or drawing', () => {
    assert.equal(mayRecheck(quiet), true);
    for (const [k, v] of Object.entries({ visible: false, idle: false, waiting: 1, running: 1, designBusy: true, showing: true })) {
      assert.equal(mayRecheck({ ...quiet, [k]: v }), false, k);
    }
  });
  test('a tokens round goes before rechecks, but not before a design that was never drawn', () => {
    assert.equal(mayRecheck({ ...quiet, showcase: true }), false);
    assert.equal(mayRecheck({ ...quiet, showcase: true, first: true }), true);
    assert.equal(mayRecheck({ ...quiet, showcase: true, first: true, designBusy: true }), false);
  });
  test('the item open in Flipbook goes first, and the others keep their order', () => {
    const queue = ['Chip', 'Button', 'Tabs'].map((name) => ({ kind: 'component', name }));
    const names = (open) => nextUp(queue, open).map((j) => j.name);
    assert.deepEqual(names('component/Tabs'), ['Tabs', 'Chip', 'Button']);
    assert.deepEqual(names('component/Chip'), ['Chip', 'Button', 'Tabs']);
    assert.deepEqual(names('page/Tabs'), ['Chip', 'Button', 'Tabs']);
    assert.deepEqual(names(''), ['Chip', 'Button', 'Tabs']);
    const during = (open) => nextUp([queue[0], { ...queue[1], first: true }, { ...queue[2], first: true }], open, true).map((j) => j.name);
    assert.deepEqual(during('component/Chip'), ['Button', 'Chip', 'Tabs'], 'a tokens round lets only a design never drawn go before it');
    assert.deepEqual(during('component/Tabs'), ['Tabs', 'Chip', 'Button']);
  });
  test('an answer asked for before a check was saved does not check that design again', () => {
    const keys = recheckKeys();
    const items = [{ kind: 'component', name: 'Chip', against: { tokens: 'a' } }];
    const key = approvedKey('component', 'Chip', { tokens: 'a' });
    const jobs = (asked) => approvedJobs(items, { has: (k) => keys.has(k) || keys.finishedSince(k, asked) }).length;
    keys.start(key);
    keys.finish(key, 1000);
    assert.equal(jobs(999), 0);
    assert.equal(jobs(1000), 0);
    assert.equal(jobs(1001), 1, 'a later answer counts');
  });
  test('due items become jobs keyed by what they are checked against, each once', () => {
    const items = [
      { kind: 'component', name: 'Chip', against: { tokens: 'a', shell: null } },
      { kind: 'component', name: 'Chip', against: { shell: null, tokens: 'a' } },
      { kind: 'page', name: 'Home', against: { tokens: 'a' } },
      { kind: 'page', name: 'Broken' },
    ];
    const jobs = approvedJobs(items, new Set());
    assert.deepEqual(jobs.map((j) => j.name), ['Chip', 'Home']);
    assert.equal(jobs[0].key, approvedKey('component', 'Chip', { shell: null, tokens: 'a' }));
    assert.notEqual(approvedKey('component', 'Chip', { tokens: 'b' }), approvedKey('component', 'Chip', { tokens: 'a' }));
    assert.deepEqual(approvedJobs(items, new Set([jobs[0].key])).map((j) => j.name), ['Home']);
    assert.deepEqual(approvedJobs({ items }, new Set()), []);
  });
  test('a recheck is skipped only while it runs or after it failed for good, so going back to earlier inputs checks again', () => {
    const keys = recheckKeys();
    const a = approvedKey('component', 'Chip', { tokens: 'a', code: 'c1' });
    const b = approvedKey('component', 'Chip', { tokens: 'b', code: 'c1' });
    const item = (tokens) => [{ kind: 'component', name: 'Chip', against: { tokens, code: 'c1' } }];
    keys.start(a);
    assert.deepEqual(approvedJobs(item('a'), keys), [], 'not twice while it runs');
    keys.release(a);
    keys.start(b);
    keys.release(b);
    assert.deepEqual(approvedJobs(item('a'), keys).map((j) => j.key), [a], 'A, then B, then back to A is checked again');
    keys.start(a);
    keys.giveUp(a);
    assert.deepEqual(approvedJobs(item('a'), keys), [], 'a check that failed for good is not tried forever');
    assert.notEqual(approvedKey('component', 'Chip', { tokens: 'a', code: 'c2' }), a, 'new code is a new check');
  });
});

test('design round checks run one at a time, newest first, as before', async () => {
  const g = gate();
  const pool = makeChecks(4, g.run);
  pool.set([{ key: 'old', at: 10 }, { key: 'new', at: 30 }, { key: 'mid', at: 20 }]);
  await tick();
  assert.deepEqual(g.started, ['new']);
  assert.equal(pool.running(), 1);
  assert.equal(pool.designBusy(), true);
  pool.set([{ key: 'old', at: 10 }, { key: 'newest', at: 40 }, { key: 'mid', at: 20 }]);
  await g.finish('new');
  assert.deepEqual(g.started, ['new', 'newest']);
  await g.finish('newest');
  await g.finish('mid');
  await g.finish('old');
  assert.deepEqual(g.started, ['new', 'newest', 'mid', 'old']);
  assert.equal(pool.designBusy(), false);
  assert.equal(pool.busy(), false);
});

test('a design round check never runs alongside an import port, and goes ahead of the import backlog', async () => {
  const g = gate();
  const pool = makeChecks(4, g.run);
  const ports = [1, 2, 3, 4, 5, 6].map((n) => ({ key: `p${n}`, at: n, imported: true }));
  pool.set(ports);
  await tick();
  assert.deepEqual(g.started, ['p1', 'p2', 'p3', 'p4']);
  pool.set([...ports.slice(4), { key: 'design', at: 100 }]);
  await tick();
  assert.equal(pool.designBusy(), true, 'measuring and showcases wait while a design check is pending');
  await g.finish('p1');
  await g.finish('p2');
  await g.finish('p3');
  assert.deepEqual(g.started, ['p1', 'p2', 'p3', 'p4'], 'no new port starts while a design check waits');
  await g.finish('p4');
  assert.deepEqual(g.started, ['p1', 'p2', 'p3', 'p4', 'design']);
  assert.equal(pool.running(), 1);
  pool.add({ key: 'p7', at: 7, imported: true });
  await tick();
  assert.equal(pool.running(), 1, 'ports wait until the design check ends');
  await g.finish('design');
  assert.deepEqual(g.started.slice(5).sort(), ['p5', 'p6', 'p7']);
  assert.equal(pool.designBusy(), false);
});

test('an import backlog alone does not count as a design check', async () => {
  const g = gate();
  const pool = makeChecks(4, g.run);
  pool.set([1, 2, 3, 4, 5].map((n) => ({ key: `p${n}`, at: n, imported: true })));
  await tick();
  assert.equal(pool.designBusy(), false);
  assert.equal(pool.busy(), true);
});

test('a design round retry goes to the back of the design queue', async () => {
  const g = gate();
  const pool = makeChecks(4, g.run);
  pool.set([{ key: 'a', at: 30 }, { key: 'b', at: 20 }]);
  await tick();
  pool.add({ key: 'r', at: 99 });
  await g.finish('a');
  await g.finish('b');
  assert.deepEqual(g.started, ['a', 'b', 'r']);
});
