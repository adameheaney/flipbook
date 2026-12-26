import './setup.js';
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { TMP, put, resetRoot } from './setup.js';
import * as S from '../server/store.js';
import { STUCK_MS, FIRST_WORD_MS, HELP_AGAIN_MS, HELP_FROM, IDLE_MS, JUST_DRAWN_MS, LEFT_MS, RETRY_MS, SILENT_MS, TICK_MS, UNUSED_MS, checkKeys, makeChecker, runChecker } from '../server/checks/checker.js';
import { CORES, HELPERS, START, STAY, makeRoom } from '../server/checks/room.js';
import { browserEnv, browserPaths, findBrowser, ownerOf, sweepProfiles } from '../server/checks/browser.js';
import { canDraw, setChecker } from '../server/mcp/agentState.js';

const A_WHILE = 4_000;

function setup({ keys = ['a'], open, room = null } = {}) {
  const world = { at: 1_000_000, keys, on: true, bin: 'edge', opened: [], closed: 0, up: true };
  const checker = makeChecker({
    keys: () => world.keys,
    on: () => world.on,
    find: () => world.bin,
    now: () => world.at,
    room,
    lastCheck: () => world.checked || 0,
    open:
      open ||
      (async (_bin, url) => {
        world.opened.push(new URL(url));
        world.up = true;
        return { alive: () => world.up, close: async () => void world.closed++, kill: () => void world.closed++ };
      }),
  });
  checker.listen('http://127.0.0.1:5199');
  const after = async (ms) => {
    for (let left = ms; left > 10_000; left -= 10_000) {
      world.at += 10_000;
      ms -= 10_000;
      await checker.tick();
    }
    world.at += ms;
    await checker.tick();
  };
  const say = (busy) => checker.heard({ id: world.opened.at(-1).searchParams.get('id'), busy });
  const start = async () => {
    await after(0);
  };
  return { world, checker, after, say, start };
}

test('it starts only when work waits, and one browser at a time', async () => {
  const { world, checker, after } = setup();
  await after(0);
  assert.equal(world.opened.length, 1);
  assert.equal(world.opened[0].pathname, '/preview/checks.html');
  await after(A_WHILE);
  assert.equal(world.opened.length, 1, 'one browser at a time');
  assert.equal(checker.ready(), true);

  const idle = setup({ keys: [] });
  await idle.start();
  assert.equal(idle.world.opened.length, 0);
});

test('it closes when the work is done and has been quiet', async () => {
  const { world, checker, after, say, start } = setup();
  await start();
  say(true);
  world.keys = [];
  checker.changed();
  say(false);
  await after(IDLE_MS);
  assert.equal(world.closed, 0);
  say(false);
  await after(1);
  assert.equal(world.closed, 1);
});

test('work it leaves is not started for again until it changes', async () => {
  const { world, checker, after, say, start } = setup();
  await start();
  say(false);
  await after(LEFT_MS);
  say(false);
  await after(1);
  assert.equal(world.closed, 1);
  assert.equal(checker.ready(), false);
  await after(A_WHILE * 5);
  assert.equal(world.opened.length, 1);
  world.keys = ['b'];
  checker.changed();
  await after(1);
  assert.equal(world.opened.length, 2);
  assert.equal(checker.ready(), true);
});

test('a page that hangs is closed, and its work left for later', async () => {
  const { world, checker, after, say, start } = setup();
  await start();
  say(true);
  await after(SILENT_MS + 1);
  assert.equal(world.closed, 1);
  await after(A_WHILE * 5);
  assert.equal(world.opened.length, 1);
  assert.equal(checker.ready(), false);
});

test('a design that hangs the page is set aside, and the others are still checked', async () => {
  const { world, checker, after, say, start } = setup({ keys: ['r1/a/0@x', 'r1/b/0@x'] });
  await start();
  assert.deepEqual(checker.heard({ id: world.opened.at(-1).searchParams.get('id'), busy: true, doing: ['r1/a'] }).skip, []);
  await after(SILENT_MS + 1);
  assert.equal(world.closed, 1);
  assert.equal(checker.ready(), true, 'the other one can still be drawn');
  await after(1);
  assert.equal(world.opened.length, 2);
  assert.deepEqual(say(true).skip, ['r1/a']);
  assert.deepEqual(checker.hung(), ['r1/a'], 'the agent can be told which one');
  world.keys = ['r1/a/1@x', 'r1/b/0@x'];
  assert.deepEqual(checker.hung(), [], 'until it is written again');
});

test('a browser that does not start, or a page that never loads, is tried again later', async () => {
  let tries = 0;
  const broken = setup({
    open: async () => {
      tries++;
      throw new Error('no');
    },
  });
  await broken.start();
  assert.equal(tries, 1);
  assert.equal(broken.checker.ready(), false);
  assert.match(broken.checker.status().problem, /did not start: no/);
  await broken.after(RETRY_MS - 1);
  assert.equal(tries, 1);
  await broken.after(1);
  assert.equal(tries, 2);
  broken.checker.again();
  assert.equal(broken.checker.ready(), true);

  const silent = setup();
  await silent.start();
  await silent.after(FIRST_WORD_MS + 1);
  assert.equal(silent.world.closed, 1);
  assert.match(silent.checker.status().problem, /did not load/);
});

test('turned off, or with no browser, it never starts, and turning it off closes it', async () => {
  const { world, checker, after, say, start } = setup();
  await start();
  say(true);
  world.on = false;
  await after(1);
  assert.equal(world.closed, 1);
  assert.equal(checker.ready(), false);
  const none = setup();
  none.world.bin = null;
  await none.start();
  assert.equal(none.world.opened.length, 0);
  assert.equal(none.checker.ready(), false);
});

test('a page of another session is told to leave the work alone', async () => {
  const { checker, start } = setup();
  await start();
  assert.deepEqual(checker.heard({ id: 'someone-else', busy: true }), { othersInView: true });
});

test('designs can be drawn exactly when the checker is ready', () => {
  let ready = false;
  setChecker({ ready: () => ready });
  assert.equal(canDraw(), false);
  ready = true;
  assert.equal(canDraw(), true);
  setChecker(null);
  assert.equal(canDraw(), false);
});

test('it finds a browser per platform, and FLIPBOOK_BROWSER wins or turns it off', () => {
  const win = { ProgramFiles: 'C:/PF', 'ProgramFiles(x86)': 'C:/PF86' };
  const edge = browserPaths('win32', win)[0];
  assert.match(edge, /msedge\.exe$/);
  assert.equal(findBrowser({ platform: 'win32', env: win, exists: (p) => p === edge }), edge);
  assert.equal(findBrowser({ platform: 'win32', env: win, exists: () => false }), null);
  assert.equal(findBrowser({ env: { FLIPBOOK_BROWSER: '/x/brave' }, exists: (p) => p === '/x/brave' }), '/x/brave');
  assert.equal(findBrowser({ env: { FLIPBOOK_BROWSER: '/x/gone' }, exists: () => false }), null);
  assert.equal(findBrowser({ env: { ...win, FLIPBOOK_BROWSER: 'off' }, exists: () => true }), null);
  assert.equal(findBrowser({ platform: 'linux', env: { PATH: '/opt/bin:.' }, exists: (p) => p === '/opt/bin/chromium' }), '/opt/bin/chromium');
});

test('the browser gets no variable it does not need', () => {
  assert.deepEqual(browserEnv({ Path: 'x', LOCALAPPDATA: 'y', 'ProgramFiles(x86)': 'z', GITHUB_TOKEN: 's', SHELL: 'bash' }), { Path: 'x', LOCALAPPDATA: 'y', 'ProgramFiles(x86)': 'z' });
});

test('it removes only the profiles of servers that are gone', async () => {
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  const tmp = fs.mkdtempSync(path.join(TMP, 'sweep-'));
  const names = [`flipbook-checker-${dead}-aaa`, `flipbook-checker-${process.pid}-bbb`, 'flipbook-checker-x', 'other'];
  for (const n of names) fs.mkdirSync(path.join(tmp, n));
  assert.equal(ownerOf(names[0]), dead);
  assert.equal(await sweepProfiles(tmp), 1);
  assert.deepEqual(fs.readdirSync(tmp).sort(), names.slice(1).sort());
});

test('one leftover check does not hide new work, and is tried again later, a few times', async () => {
  const { world, checker, after, say, start } = setup();
  await start();
  say(true);
  await after(SILENT_MS + 1);
  assert.equal(checker.ready(), false);
  world.keys = ['a', 'new'];
  assert.equal(checker.ready(), true, 'also before the file watcher reports the new work');
  await after(1);
  assert.equal(world.opened.length, 2);
  say(true);
  world.keys = ['a'];
  checker.changed();
  await after(SILENT_MS + 1);
  assert.equal(world.opened.length, 2);
  await after(RETRY_MS);
  assert.equal(world.opened.length, 3);
});

test('a computer that slept does not count as a page that hangs', async () => {
  const { world, checker, say, start } = setup();
  await start();
  say(true);
  world.at += SILENT_MS * 60;
  await checker.tick();
  assert.equal(world.closed, 0);
});

test('a page that stays busy and finishes nothing is closed, and one that goes on is not', async () => {
  const { world, checker, start, say } = setup();
  await start();
  const run = async (ms, each = () => {}) => {
    for (let t = 0; t < ms; t += 10_000) {
      world.at += 10_000;
      each();
      say(true);
      await checker.tick();
    }
  };
  await run(STUCK_MS * 2, () => (world.checked = world.at));
  assert.equal(world.closed, 0);
  await run(STUCK_MS + 20_000);
  assert.equal(world.closed, 1);
});

test('what waits follows the tokens and the app folder, and a checked variant does not wait', () => {
  resetRoot();
  put('app/config.json', {});
  put('app/preview.tsx', 'export default ({ children }) => children;');
  const run = { id: '20260101000000-abcd', kind: 'component', name: 'Badge', createdAt: '2026-01-01T00:00:00.000Z', variants: [{ id: 'a', status: 'ready', writtenAt: 1, agentWrites: 1 }] };
  S.saveRun(run);
  assert.equal(checkKeys().length, 1);
  assert.notEqual(S.checkBasis(), S.getTokens().hash);
  S.saveRun({ ...run, variants: [{ ...run.variants[0], checked: true, checkedTokens: S.checkBasis() }] });
  assert.deepEqual(checkKeys(), []);
});

const many = (n) => Array.from({ length: n }, (_, i) => `r1/v${i}/0@x`);

async function helped(n = HELP_FROM) {
  const world = { roomy: true, stay: true };
  const it = setup({ keys: many(n), room: { look: () => {}, toStart: () => world.roomy, toStay: () => world.stay } });
  const idOf = (i) => it.world.opened[i].searchParams.get('id');
  const from = (i, doing = []) => it.checker.heard({ id: idOf(i), busy: true, doing });
  await it.after(0);
  from(0);
  await it.after(1);
  await it.after(1);
  return { ...it, room: world, from };
}

test('more browsers help with a long queue, and each design is drawn by one of them', async () => {
  const { world, after, from } = await helped();
  assert.equal(world.opened.length, 1 + HELPERS);
  assert.deepEqual(from(0, ['r1/v0']).elsewhere, []);
  assert.deepEqual(from(1, ['r1/v0']).elsewhere, ['r1/v0']);
  assert.deepEqual(from(1, ['r1/v1']).elsewhere, []);
  assert.deepEqual(from(0, ['r1/v1']).elsewhere, ['r1/v1']);
  await after(1);
  assert.equal(world.opened.length, 1 + HELPERS);
});

test('a design one browser just finished is not drawn by another from an older list, unless it changed', async () => {
  const { world, checker, after, from } = await helped();
  from(1, ['r1/v1']);
  from(1);
  assert.deepEqual(from(0, ['r1/v1']).elsewhere, ['r1/v1']);
  assert.deepEqual(from(1, ['r1/v1']).elsewhere, [], 'its own second try');
  from(1);
  world.keys = world.keys.map((key) => (key.startsWith('r1/v1/') ? `${key}-new` : key));
  checker.changed();
  await after(1);
  assert.deepEqual(from(0, ['r1/v1']).elsewhere, []);
  from(0);
  assert.deepEqual(from(1, ['r1/v1']).elsewhere, ['r1/v1']);
  await after(JUST_DRAWN_MS);
  assert.deepEqual(from(1, ['r1/v1']).elsewhere, []);
});

test('a short queue, or a busy computer, gets one browser', async () => {
  assert.equal((await helped(HELP_FROM - 1)).world.opened.length, 1);
  const full = setup({ keys: many(HELP_FROM), room: { look: () => {}, toStart: () => false, toStay: () => true } });
  await full.start();
  full.say(true);
  await full.after(1);
  await full.after(1);
  assert.equal(full.world.opened.length, 1);
});

test('the helpers leave when Flipbook is used, after the design they are on, and come back later', async () => {
  const { world, checker, after, from } = await helped();
  from(1, ['r1/v1']);
  from(2);
  checker.used();
  await after(1);
  assert.equal(world.closed, 1, 'the one with nothing to finish');
  const said = from(1, ['r1/v1']);
  assert.equal(said.othersInView, true);
  assert.deepEqual(said.elsewhere, []);
  assert.deepEqual(from(1, ['r1/v2']).elsewhere, ['r1/v2'], 'it starts no other');
  await after(1);
  assert.equal(world.closed, 2);
  assert.equal(from(0).othersInView, false, 'the first one goes on');
  await after(UNUSED_MS);
  from(0);
  assert.equal(world.opened.length, 1 + HELPERS);
  await after(HELP_AGAIN_MS);
  assert.equal(world.opened.length, 1 + 2 * HELPERS);
});

test('a helper that hangs is closed and only its design is set aside', async () => {
  const { world, after, from, checker } = await helped();
  from(1, ['r1/v1']);
  for (let i = 0; i < 7; i++) {
    from(0);
    from(2);
    await after(10_000);
  }
  assert.equal(world.closed, 1);
  assert.deepEqual(from(0).skip, ['r1/v1']);
  assert.equal(checker.ready(), true);
});

test('the first browser does not give up while a helper is still drawing', async () => {
  const { world, checker, after, from } = await helped();
  for (let i = 0; i < 12; i++) {
    from(1, ['r1/v0']);
    from(2, ['r1/v1']);
    checker.heard({ id: world.opened[0].searchParams.get('id'), busy: false });
    await after(10_000);
  }
  assert.equal(world.closed, 0);
});

test('waking from sleep sets no helper aside', async () => {
  const { world, checker, from } = await helped();
  from(1, ['r1/v1']);
  world.at += SILENT_MS * 10;
  await checker.tick();
  assert.equal(world.closed, 0);
  assert.deepEqual(from(0).skip, []);
});

test('closing Flipbook closes every browser', async () => {
  const { world, checker } = await helped();
  checker.close();
  assert.equal(world.closed, 1 + HELPERS);
});

test('there is room only on a computer with cores and memory to spare', () => {
  const seen = { idle: 0, busy: 0, free: START.free, cores: CORES, at: 0 };
  const room = makeRoom({ cpus: () => [{ times: { user: seen.busy, nice: 0, sys: 0, idle: seen.idle, irq: 0 } }], free: () => seen.free, cores: () => seen.cores });
  const pass = (idle, busy) => {
    seen.idle += idle;
    seen.busy += busy;
    seen.at += 2_000;
    room.look(seen.at);
  };
  room.look(0);
  assert.equal(room.toStart(), false, 'nothing is known yet');
  pass(80, 20);
  assert.equal(room.toStart(), true);
  seen.cores = CORES - 1;
  assert.equal(room.toStart(), false);
  seen.cores = CORES;
  pass(40, 60);
  assert.equal(room.toStart(), false);
  assert.equal(room.toStay(), true);
  pass(5, 95);
  assert.equal(room.toStay(), false);
  seen.at += 60 * 60_000;
  pass(9_000, 100);
  assert.equal(room.toStart(), false, 'an hour old reading says nothing');
  pass(80, 20);
  assert.equal(room.toStart(), true);
  seen.free = STAY.free - 1;
  assert.equal(room.toStay(), false);
});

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
