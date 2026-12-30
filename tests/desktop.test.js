import { TMP } from './setup.js';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIRST, windowPlace } from '../desktop/windowPlace.js';
import { allowScreens, createMenuAnswers, menuPoint, menuTemplate } from '../desktop/appMenu.js';
import { designProcesses } from '../desktop/stuck.js';
import { ACTUAL, ACTUAL_FACTOR, zoomAfter, zoomBy } from '../desktop/zoom.js';
import { differ } from '../desktop/differ.js';
import { EDGE, joined, sheetsOf } from '../desktop/sheets.js';
import { hexOf, openApart } from '../src/flipbook/shell/desktop.ts';
import { pipePath, runsFromDownload, sampleWorkspace, screenOf, whyItStopped, whyNotOpened, withScreen } from '../desktop/place.js';
import { setHost } from '../server/host.js';
import { listAgents, connectAgent } from '../server/agents/index.js';
import { configFile } from '../server/agents/config.js';
import { hello, toolList } from '../server/mcp/server.js';
import { callTool } from '../server/mcp/tools.js';
import { startRun } from '../server/rounds/generate.js';
import * as S from '../server/store.js';
import * as V from '../server/versions.js';

const CONNECTOR = fileURLToPath(new URL('../desktop/flipbook-connector.mjs', import.meta.url));
const SCREEN = { x: 0, y: 0, width: 1920, height: 1040 };

test('the packaged app keeps its sample workspace in the config folder, never inside itself', () => {
  const env = { FLIPBOOK_CONFIG_DIR: path.join(TMP, 'config') };
  assert.equal(sampleWorkspace(path.join(TMP, 'resources', 'app.asar', 'desktop'), env), path.join(TMP, 'config', 'workspace'));
  assert.equal(sampleWorkspace(path.join(TMP, 'checkout', 'desktop'), env), null);
  assert.equal(sampleWorkspace(path.join(TMP, 'resources', 'app.asar', 'desktop'), { ...env, FLIPBOOK_WORKSPACE: 'D:/mine' }), 'D:/mine');
});

test('on a Mac, Flipbook asks to move out of a place it only runs from for now', () => {
  const inside = 'Flipbook.app/Contents/MacOS/Flipbook';
  assert.equal(runsFromDownload(`/private/var/folders/x/T/AppTranslocation/1-2/d/${inside}`, false), true);
  assert.equal(runsFromDownload(`/Volumes/Flipbook/${inside}`, false), true);
  assert.equal(runsFromDownload(`/Volumes/My disk/Apps/${inside}`, true), false);
  assert.equal(runsFromDownload(`/Applications/${inside}`, true), false);
});

test('on Linux, an agent that does not say which screen to use gets the last one Flipbook opened on', () => {
  const kept = screenOf({ DISPLAY: ':0', WAYLAND_DISPLAY: 'wayland-0', HOME: '/home/me', SECRET: 'x' }, 'linux');
  assert.deepEqual(kept, { DISPLAY: ':0', WAYLAND_DISPLAY: 'wayland-0' });
  assert.deepEqual(screenOf({ DISPLAY: ':0' }, 'win32'), {});
  assert.deepEqual(withScreen({ HOME: '/home/me' }, kept), { ...kept, HOME: '/home/me' });
  assert.deepEqual(withScreen({ DISPLAY: ':1' }, kept), { DISPLAY: ':1' });
  assert.deepEqual(withScreen({ HOME: '/home/me' }, undefined), { HOME: '/home/me' });
});

test('the package holds every file of the desktop app that the app opens', () => {
  const read = (name) => fs.readFileSync(new URL(`../desktop/${name}`, import.meta.url), 'utf8');
  const packed = read('pack.mjs');
  const seen = new Set(['main.js', 'server.js', 'start.html', 'disconnect.js']);
  for (const name of seen) {
    assert.ok(packed.includes(`'desktop/${name}'`), `${name} is not in the package`);
    for (const [, next] of read(name).matchAll(/from '\.\/([\w-]+\.m?js)'/g)) seen.add(next);
  }
  assert.ok(seen.has('opening.js'));
});

test('a failed start shows the error, not a line of its stack', () => {
  assert.equal(whyItStopped('Error: ENOTDIR, not a directory\n    at createError (node:internal:3:3982)\n\nNode.js v24'), 'Error: ENOTDIR, not a directory');
  assert.equal(whyItStopped('nothing useful'), 'Its server stopped.');
});

test('a config folder too deep for a socket is named when Flipbook cannot open there', async () => {
  const pipe = path.join(TMP, 'deep'.repeat(30), 'flipbook.sock');
  const opened = { code: 'EINVAL', error: `listen EINVAL: invalid argument ${pipe}` };
  if (process.platform !== 'win32') {
    fs.mkdirSync(path.dirname(pipe));
    const [err] = await once(http.createServer().listen(pipe), 'error');
    assert.equal(err.code, opened.code);
  }
  const why = whyNotOpened(opened, pipe);
  assert.ok(why.includes(path.dirname(pipe)) && why.includes('FLIPBOOK_CONFIG_DIR'), why);
  assert.match(whyNotOpened({ code: 'EADDRINUSE', error: 'x' }, pipe), /still closing/);
  assert.equal(whyNotOpened({ code: 'EACCES', error: 'x' }, pipe), 'x');
});

describe('where the window opens', () => {
  test('the first time, on the main screen', () => assert.deepEqual(windowPlace(null, [SCREEN]), { ...FIRST, maximized: false }));
  test('where it was, when that is still on a screen', () => {
    const kept = { x: 2000, y: 50, width: 900, height: 700, maximized: true };
    assert.deepEqual(windowPlace(kept, [SCREEN, { x: 1920, y: 0, width: 1280, height: 1000 }]), kept);
  });
  test('back on the main screen when its screen is gone', () => assert.deepEqual(windowPlace({ x: 2000, y: 50, width: 900, height: 700 }, [SCREEN]), { width: 900, height: 700, maximized: false }));
  test('never larger than its screen, and a broken file is the first time', () => {
    assert.deepEqual(windowPlace({ x: 0, y: 0, width: 5000, height: 5000 }, [SCREEN]), { x: 0, y: 0, width: 1920, height: 1040, maximized: false });
    assert.deepEqual(windowPlace({ x: 'a' }, [SCREEN]), { ...FIRST, maximized: false });
  });
});

describe('the connector an agent starts', () => {
  const home = path.join(TMP, 'home');
  const env = { ...process.env, FLIPBOOK_CONFIG_DIR: home };
  let server;
  const open = () => once(server.listen(pipePath(env)), 'listening');
  const heard = [];
  const talk = (messages, given = env) => new Promise((resolve) => {
    const child = spawn(process.execPath, [CONNECTOR], { env: given, stdio: ['pipe', 'pipe', 'inherit'] });
    let text = '';
    child.stdout.on('data', (d) => (text += d));
    child.once('close', () => resolve(text.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))));
    child.stdin.end(messages.map((m) => `${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`).join(''));
  });
  const HELLO = { id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', clientInfo: { name: 'claude-code' } } };

  before(() => {
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'mcp-greeting.json'), JSON.stringify({ versions: ['2025-06-18', '2025-03-26'], hello: hello('9.9.9'), tools: toolList() }));
  });
  after(() => server?.close());

  test('answers a new chat by itself while Flipbook is closed', async () => {
    const out = await talk([HELLO, { method: 'notifications/initialized' }, { id: 2, method: 'tools/list' }, { id: 3, method: 'ping' }, { id: 4, method: 'logging/setLevel' }]);
    const by = Object.fromEntries(out.map((m) => [m.id, m.result]));
    assert.equal(out.length, 4);
    assert.equal(out.find((m) => m.id === 4).error.code, -32601);
    assert.equal(by[1].protocolVersion, '2025-03-26');
    assert.equal(by[1].serverInfo.version, '9.9.9');
    assert.ok(by[2].tools.some((t) => t.name === 'flipbook_overview'));
    assert.deepEqual(by[3], {});
  });

  test('says that the config folder is too deep, instead of an error code', { skip: process.platform === 'win32' && 'Windows uses a named pipe, whose name is always short' }, async () => {
    const deep = path.join(TMP, 'deeper'.repeat(20));
    const [{ error }] = await talk([{ id: 1, method: 'tools/call', params: { name: 'flipbook_overview' } }], { ...env, FLIPBOOK_CONFIG_DIR: deep });
    assert.ok(error.message.includes(deep) && error.message.includes('FLIPBOOK_CONFIG_DIR'), error.message);
  });

  test('greets Flipbook before the first call, and keeps the session it gets', async () => {
    server = http.createServer((req, res) => {
      let text = '';
      req.on('data', (d) => (text += d)).on('end', () => {
        const message = JSON.parse(text);
        heard.push([message.method, req.headers['mcp-session-id'] ?? null]);
        if (message.method === 'initialize') res.setHeader('Mcp-Session-Id', 'claude-code-session');
        res.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { ok: true } }));
      });
    });
    await open();
    const out = await talk([HELLO]);
    assert.deepEqual(out, [{ jsonrpc: '2.0', id: 1, result: { ok: true } }]);
    assert.deepEqual(heard, [['initialize', null]]);
    await talk([{ id: 5, method: 'tools/call', params: { name: 'flipbook_overview' } }]);
    assert.deepEqual(heard.at(-1), ['tools/call', null]);
  });

  test('calls sent together after Flipbook opens share one session', async () => {
    await new Promise((resolve) => server.close(resolve));
    heard.length = 0;
    const child = spawn(process.execPath, [CONNECTOR], { env, stdio: ['pipe', 'pipe', 'inherit'] });
    const out = [];
    let told = () => {};
    child.stdout.on('data', (d) => (out.push(...String(d).trim().split('\n').map((l) => JSON.parse(l))), told()));
    const until = (n) => new Promise((resolve) => (told = () => out.length >= n && resolve(), told()));
    const send = (m) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
    send(HELLO);
    await until(1);
    assert.deepEqual(heard, []);
    await open();
    send({ id: 2, method: 'tools/call', params: { name: 'a' } });
    send({ id: 3, method: 'tools/call', params: { name: 'b' } });
    await until(3);
    child.stdin.end();
    assert.deepEqual(heard.map(([method]) => method), ['initialize', 'tools/call', 'tools/call']);
    assert.deepEqual(heard.slice(1).map(([, s]) => s), ['claude-code-session', 'claude-code-session']);
  });
});

describe('agents in the desktop app', () => {
  const connector = { command: 'C:\\My Apps\\Flipbook.exe', args: ['C:\\My Apps\\flipbook-connector.mjs'], env: { ELECTRON_RUN_AS_NODE: '1' } };
  const home = path.join(TMP, 'connector-agents');
  const place = (more) => ({ platform: 'win32', env: { PATH: 'C:\\bin' }, home, connector, disk: { isFile: (f) => /^C:\\bin\\(?:claude|codex|agy)\.exe$/.test(f), folders: () => [] }, ...more });
  const one = (id) => listAgents(place()).agents.find((a) => a.id === id);

  test('the commands start the connector', () => {
    const tail = '"--" "C:\\My Apps\\Flipbook.exe" "C:\\My Apps\\flipbook-connector.mjs"';
    assert.equal(one('claude-code').command, `claude mcp add --scope user flipbook -e ELECTRON_RUN_AS_NODE=1 ${tail}`);
    assert.equal(one('codex').command, `codex mcp add flipbook --env ELECTRON_RUN_AS_NODE=1 ${tail}`);
    assert.equal(one('antigravity').command, `agy mcp add -e ELECTRON_RUN_AS_NODE=1 flipbook ${tail}`);
  });

  test('another config folder is not this Flipbook, and a name it cannot pass on changes nothing', async () => {
    const file = configFile('claude-code', { home, env: {} });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ mcpServers: { flipbook: { type: 'stdio', ...connector, env: { ...connector.env, FLIPBOOK_CONFIG_DIR: 'D:\\other' } } } }));
    assert.equal(one('claude-code').connected, false);
    await assert.rejects(connectAgent('claude-code', place({ connector: { ...connector, command: 'C:\\100%\\Flipbook.exe' }, run: async () => assert.fail('nothing should run') })), /Move Flipbook to another folder/);
  });

  for (const id of ['claude-code', 'codex']) {
    test(`${id}: the web address is replaced, and the connector counts as connected`, async () => {
      const file = configFile(id, { home, env: {} });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, id === 'codex' ? '[mcp_servers.flipbook]\nurl = "http://127.0.0.1:5199/mcp"\n' : JSON.stringify({ mcpServers: { flipbook: { type: 'http', url: 'http://127.0.0.1:5199/mcp' } } }));
      assert.equal(one(id).connected, false);
      const calls = [];
      const run = async (_file, args) => {
        calls.push(args[1]);
        if (args[1] === 'add') fs.writeFileSync(file, id === 'codex' ? `[mcp_servers.flipbook]\ncommand = ${JSON.stringify(connector.command)}\nargs = ${JSON.stringify(connector.args)}\n\n[mcp_servers.flipbook.env]\nELECTRON_RUN_AS_NODE = "1"\n` : JSON.stringify({ mcpServers: { flipbook: { type: 'stdio', ...connector } } }));
        return { ok: true, timedOut: false };
      };
      assert.equal((await connectAgent(id, place({ run }))).connected, true);
      assert.deepEqual(calls, ['remove', 'add']);
    });
  }
});

describe('several pictures on one sheet', () => {
  test('fill rows, then sheets, the widest first, and no sheet passes the edge', () => {
    const desk = { width: 864, height: 540 };
    const phone = { width: 390, height: 900 };
    const sheets = sheetsOf([desk, desk, desk, phone, phone, desk, { width: 390, height: 1400 }]);
    assert.deepEqual(sheets.map((s) => s.places.map((p) => [p.i, p.x, p.y])), [[[0, 0, 0], [1, 880, 0], [2, 0, 556], [5, 880, 556]], [[3, 0, 0], [4, 406, 0], [6, 812, 0]]]);
    assert.ok(sheets.every((s) => s.width <= EDGE && s.height <= EDGE));
    assert.ok(Math.ceil(EDGE / 28) ** 2 <= 4784, 'a full sheet fits what current Claude models see unshrunk');
    assert.deepEqual(sheetsOf([{ width: 1800, height: 840 }]).map((s) => [s.width, s.height]), [[1800, 840]]);
    assert.deepEqual(sheetsOf([]), []);
  });

  test('names every state it had no time for, and opens no window for it', async () => {
    const { sheetPages } = await import('../desktop/shoot.js');
    const shot = { path: '/x', width: 390, scale: 1 };
    const out = await sheetPages(() => assert.fail('a window opened'), 'http://x', { shots: [shot, shot], piece: 1400, until: Date.now() }, () => null);
    assert.deepEqual([out.images, out.places, out.heights], [[], [], [0, 0]]);
    assert.ok(out.errors.every((e) => /no time left/.test(e)));
  });

  test('answer in time even while an earlier picture is still being drawn', async () => {
    const { inTime } = await import('../desktop/shoot.js');
    const what = { shots: [{}, {}] };
    const late = await inTime(new Promise(() => {}), what, Date.now() - 3_000);
    assert.deepEqual([late.images, late.errors.length], [[], 2]);
    assert.equal(await inTime(Promise.resolve('done'), what, Date.now() + 1_000), 'done');
  });

  test('draw three at a time across calls, in the order they were asked for', async () => {
    const { inTurn } = await import('../desktop/shoot.js');
    const began = [];
    const ends = [];
    const asked = [0, 1, 2, 3, 4].map((n) => inTurn(() => new Promise((resolve, reject) => {
      began.push(n);
      ends[n] = { resolve, reject };
    })).catch((e) => e.message));
    const soon = () => new Promise((resolve) => setImmediate(resolve));
    await soon();
    assert.deepEqual(began, [0, 1, 2]);
    ends[1].reject(new Error('broke'));
    await soon();
    assert.deepEqual(began, [0, 1, 2, 3], 'one that fails gives its turn to the next');
    ends[0].resolve('done');
    await soon();
    assert.deepEqual(began, [0, 1, 2, 3, 4]);
    for (const n of [2, 3, 4]) ends[n].resolve(n);
    assert.deepEqual(await Promise.all(asked), ['done', 'broke', 2, 3, 4]);
    let free = 0;
    await Promise.all([0, 1, 2].map(() => inTurn(async () => (free += 1))));
    assert.equal(free, 3);
  });

  test('keep the window awake until the picture is taken, then close it', async () => {
    const { shootPage } = await import('../desktop/shoot.js');
    const calls = [];
    let closed = false;
    const image = { toBitmap: () => Buffer.from([1]), getSize: () => ({ width: 10 }), crop: () => ({ toPNG: () => Buffer.from('p') }) };
    const webContents = {
      isDestroyed: () => closed,
      mainFrame: { framesInSubtree: [] },
      debugger: { attach() {}, sendCommand: async () => {} },
      capturePage: async (area) => (calls.push(area ? 'beat' : 'look'), image),
      executeJavaScript: async (code) => {
        if (/dataset\.ready/.test(code)) await new Promise((resolve) => setTimeout(resolve, 80));
        else await new Promise((resolve) => setTimeout(resolve, 1));
        return /scrollTo/.test(code) ? 0 : /dataset\.error/.test(code) ? '' : 5;
      },
    };
    const out = await shootPage(() => ({ webContents, loadURL: async () => {}, isDestroyed: () => closed, destroy: () => (closed = true) }), 'http://x', { path: '/x', width: 10, from: 0, piece: 10, pieces: 1 });
    assert.equal(out.images.length, 1);
    assert.ok(closed);
    const first = calls.indexOf('look');
    assert.ok(first > 1, 'it beats while the design gets ready');
    assert.ok(calls.slice(first).includes('beat'), 'and while it waits for the design to stand still');
    const taken = calls.length;
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.ok(calls.length <= taken + 1, 'and stops once the window is closed');
  });

  describe('when the design cannot be drawn', () => {
    const compare = async () => {
      const { comparePages } = await import('../desktop/shoot.js');
      const windows = [];
      const open = () => {
        const seen = { at: '', closed: false };
        windows.push(seen);
        const webContents = {
          isDestroyed: () => seen.closed,
          mainFrame: { framesInSubtree: [] },
          debugger: { attach() {}, sendCommand: async () => {} },
          capturePage: async () => ({}),
          executeJavaScript: (code) => (seen.at.endsWith('/app') && /dataset\.ready/.test(code) ? new Promise(() => {}) : Promise.resolve(/dataset\.error/.test(code) ? 'Missing icon Foo' : 5)),
        };
        return { webContents, loadURL: async (url) => void (seen.at = url), isDestroyed: () => seen.closed, destroy: () => (seen.closed = true) };
      };
      const answer = await comparePages(open, 'http://x', { design: '/design', app: '/app', width: 10, from: 0, piece: 10 }, () => null);
      await new Promise((resolve) => setImmediate(resolve));
      return { answer, windows };
    };
    const fault = { error: 'Missing icon Foo', of: 'design' };

    test('say why at once, and close the window of the app', async () => {
      const { answer, windows } = await compare();
      assert.deepEqual(answer, fault);
      assert.deepEqual(windows.map((w) => [w.at, w.closed]), [['http://x/design', true], ['http://x/app', true]]);
    });

    test('open no window for the app when it is still waiting its turn', async () => {
      const { inTurn } = await import('../desktop/shoot.js');
      const ends = [];
      const busy = [0, 1].map(() => inTurn(() => new Promise((resolve) => ends.push(resolve))));
      const { answer, windows } = await compare();
      assert.deepEqual(answer, fault);
      assert.deepEqual(windows.map((w) => w.at), ['http://x/design']);
      const free = inTurn(async () => 'free');
      assert.equal(await free, 'free');
      for (const end of ends) end();
      await Promise.all(busy);
    });
  });

  test('name the side that never stops when a design is compared with the app', async (t) => {
    const { comparePages } = await import('../desktop/shoot.js');
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const image = { toBitmap: () => Buffer.from([1]), getSize: () => ({ width: 10 }), crop: () => ({ toPNG: () => Buffer.from('p'), toBitmap: () => Buffer.alloc(10 * 5 * 4) }) };
    const compared = async (endless, pairs = [['/design', '/app']]) => {
      const windows = [];
      const open = ({ apart }) => {
        const seen = { apart, at: '', closed: false };
        windows.push(seen);
        const stuck = () => windows.some((w) => w.apart === seen.apart && !w.closed && w.at.endsWith(endless));
        const webContents = {
          isDestroyed: () => seen.closed,
          mainFrame: { framesInSubtree: [] },
          debugger: { attach() {}, sendCommand: async () => {} },
          capturePage: async () => image,
          executeJavaScript: async (code) => (stuck() ? new Promise(() => {}) : /dataset\.error/.test(code) ? '' : 5),
        };
        return { webContents, loadURL: async (url) => {
          if (stuck()) return new Promise(() => {});
          seen.at = url;
        }, isDestroyed: () => seen.closed, destroy: () => (seen.closed = true) };
      };
      let answers;
      Promise.all(pairs.map(([design, app]) => comparePages(open, 'http://x', { design, app, width: 10, from: 0, piece: 10 }, () => null).then(({ error, of }) => ({ error, of }), (e) => e.message))).then((all) => (answers = all));
      for (let i = 0; i < 900 && !answers; i++) {
        t.mock.timers.tick(100);
        await new Promise((resolve) => setImmediate(resolve));
      }
      assert.ok(windows.every((w) => w.closed));
      return answers;
    };
    const error = 'It took too long to draw. Its code may never stop.';
    assert.deepEqual(await compared('/app'), [{ error, of: 'app' }]);
    assert.deepEqual(await compared('/design'), [{ error, of: 'design' }]);
    const two = await compared('/one/design', [['/one/design', '/one/app'], ['/two/design', '/two/app']]);
    assert.deepEqual(two, [{ error, of: 'design' }, { error: undefined, of: undefined }], 'another comparison is not held up');
  });

  test('draw the options of a choice in pages of their own, so one that never stops leaves the others alone', async (t) => {
    const { shootPage } = await import('../desktop/shoot.js');
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const image = { toBitmap: () => Buffer.from([1]), getSize: () => ({ width: 10 }), crop: () => ({ toPNG: () => Buffer.from('p') }) };
    const windows = [];
    const open = ({ apart }) => {
      const seen = { apart, at: '', closed: false };
      windows.push(seen);
      const stuck = () => windows.some((w) => w.apart === seen.apart && !w.closed && w.at.endsWith('/endless'));
      const webContents = {
        isDestroyed: () => seen.closed,
        mainFrame: { framesInSubtree: [] },
        debugger: { attach() {}, sendCommand: async () => {} },
        capturePage: async () => image,
        executeJavaScript: async (code) => (stuck() ? new Promise(() => {}) : /dataset\.error/.test(code) ? '' : 5),
      };
      return { webContents, loadURL: async (url) => {
        seen.at = url;
        if (stuck()) return new Promise(() => {});
      }, isDestroyed: () => seen.closed, destroy: () => (seen.closed = true) };
    };
    let ended;
    Promise.allSettled(['/endless', '/a', '/b', '/c'].map((path) => shootPage(open, 'http://x', { path, width: 10, from: 0, piece: 10, pieces: 1, separate: true }))).then((all) => (ended = all));
    for (let i = 0; i < 900 && !ended; i++) {
      t.mock.timers.tick(100);
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.deepEqual(ended.map((e) => e.status), ['rejected', 'fulfilled', 'fulfilled', 'fulfilled']);
    assert.ok(windows.every((w) => w.closed));
  });

  test('keep each picture where its place says', () => {
    const dot = (v) => ({ bits: Buffer.from([v, v, v, 255]), width: 1, height: 1 });
    const [sheet] = sheetsOf([dot(1), dot(2)], { gap: 1 });
    assert.deepEqual([...joined(sheet, [dot(1), dot(2)])], [1, 1, 1, 255, 128, 128, 128, 255, 2, 2, 2, 255]);
  });
});

describe('the screenshot tool', () => {
  test('draws several states in one call, and says which is where', async () => {
    fs.mkdirSync(S.artifactDir('component', 'Shot'), { recursive: true });
    fs.writeFileSync(path.join(S.artifactDir('component', 'Shot'), 'Shot.tsx'), 'export default () => null;\n');
    const asked = [];
    const off = setHost({ shoot: async (what) => (asked.push(what), { heights: [500, 3000, 0], errors: ['', '', 'boom'], images: ['AA'], places: [[0, 1]] }) });
    const send = (args) => callTool('flipbook_screenshot', { kind: 'component', name: 'Shot', ...args });
    const out = await send({ shots: [{ state: 'open' }, { state: 'long', theme: 'dark', width: 390 }, { state: 'bad' }] });
    const refused = [await send({ shots: [] }), await send({ shots: [{ theme: 'dark' }] }), await send({ shots: Array(10).fill({ state: 'x' }) }), await send({ shots: [{ state: 'x' }], state: 'y' })];
    const spec = path.join(S.artifactDir('component', 'Shot'), 'spec.json');
    fs.writeFileSync(spec, JSON.stringify({ examples: [{ id: 'open' }] }));
    const wrong = [await send({ shots: [{ state: 'open' }, { state: 'opne' }] }), await send({ state: 'opne' })];
    const plain = await send({ shots: [{ state: 'default' }, { state: 'open' }] });
    fs.writeFileSync(spec, JSON.stringify({ examples: {}, states: [{ id: 'busy' }] }));
    const odd = [await send({ state: 'bsuy' }), await send({ shots: [{ state: 'busy' }, { state: 'busy', theme: 'dark' }] })];
    assert.match(odd[0].content[0].text, /no example or state bsuy. It has busy/, 'a broken list does not hide a misspelled state');
    assert.notEqual(odd[1].isError, true);
    fs.writeFileSync(spec, JSON.stringify({ examples: {}, states: 3 }));
    assert.notEqual((await send({ shots: [{ state: 'default' }, { state: 'default', theme: 'dark' }] })).isError, true);
    fs.rmSync(spec);
    off();
    for (const w of wrong) assert.match(w.content[0].text, /has no example or state opne\. It has default, open\./);
    assert.notEqual(plain.isError, true);
    assert.deepEqual(asked.slice(0, 1).map((a) => a.shots.map((s) => [s.path, s.width, s.scale])), [[['/view/components/Shot?width=1180&state=open&live=0', 1180, 0.6], ['/view/components/Shot?theme=dark&width=390&state=long&live=0', 390, 1], ['/view/components/Shot?width=1180&state=bad&live=0', 1180, 0.6]]]);
    assert.deepEqual(out.content.map((c) => c.type), ['text', 'image']);
    assert.match(out.content[0].text, /Picture 1, row by row from the top left: open \(light, 1180px\); long \(dark, 390px\)\./);
    assert.match(out.content[0].text, /long \(dark, 390px\) is 3000px tall and shown to 1400px/);
    assert.match(out.content[0].text, /bad \(light, 1180px\) did not draw: boom/);
    assert.ok(refused.every((r) => r.isError));
  });

  test('is offered only where Flipbook can take pictures', () => {
    const names = () => toolList().tools.map((t) => t.name);
    assert.equal(names().includes('flipbook_screenshot'), false);
    const off = setHost({ shoot: async () => ({}) });
    assert.equal(names().includes('flipbook_screenshot'), true);
    off();
    assert.equal(names().includes('flipbook_screenshot'), false);
  });

  test('draws the approved design, and says where the rest of a tall page is', async () => {
    fs.mkdirSync(S.artifactDir('component', 'Shot'), { recursive: true });
    fs.writeFileSync(path.join(S.artifactDir('component', 'Shot'), 'Shot.tsx'), 'export default () => null;\n');
    const asked = [];
    const off = setHost({ shoot: async (what) => (asked.push(what), { height: 5000, images: ['AA', 'BB', 'CC'] }) });
    const out = await callTool('flipbook_screenshot', { kind: 'component', name: 'Shot', theme: 'dark', width: 390 });
    const none = await callTool('flipbook_screenshot', { kind: 'component', name: 'Nothing' });
    const half = await callTool('flipbook_screenshot', { kind: 'component', name: 'Shot', runId: 'x' });
    off();
    assert.equal(asked.length, 1);
    assert.equal(asked[0].path, '/view/components/Shot?theme=dark&width=390&live=0');
    assert.deepEqual(out.content.map((c) => c.type), ['text', 'image', 'image', 'image']);
    assert.match(out.content[0].text, /5000px tall.*from: 4200/);
    assert.match(none.content[0].text, /no approved design/);
    assert.match(half.content[0].text, /both runId and variant/);
  });

  test('says that the name is missing, and which design the round is about', async () => {
    const off = setHost({ shoot: async () => assert.fail('nothing to draw') });
    try {
      const ask = async (args) => {
        const out = await callTool('flipbook_screenshot', { kind: 'component', ...args });
        assert.ok(out.isError);
        return out.content[0].text;
      };
      S.createArtifact('page', 'Returns');
      const round = startRun({ kind: 'page', name: 'Returns', brief: 'A returns page', count: 1 });
      assert.match(await ask({ kind: 'scene', runId: round.id, variant: 'a' }), /^name is missing\. That round is about the scene Returns: /);
      const tokens = startRun({ kind: 'tokens', name: 'tokens', brief: 'A calmer look', count: 1 });
      assert.equal(await ask({ runId: tokens.id, variant: 'a' }), 'That round is about tokens: pass kind "tokens" with runId and variant.');
      assert.match(await ask({}), /^name is missing: the name of the component, scene or shell/);
      assert.match(await ask({ runId: 'gone', variant: 'a' }), /^name is missing: /);
      assert.match(await ask({ name: 'date picker' }), /PascalCase/, 'a wrong name still says how names are written');
    } finally {
      off();
    }
  });

  test('compares what the app draws now with the design it was built from', async () => {
    const dir = S.artifactDir('component', 'Built');
    fs.mkdirSync(dir, { recursive: true });
    const write = (code, spec) => {
      fs.writeFileSync(path.join(dir, 'Built.tsx'), code);
      S.forget(path.join(dir, 'Built.tsx'));
      S.saveSpec('component', 'Built', { status: 'approved', props: [], examples: [], states: [], transitions: [], ...spec });
      V.sync('component', 'Built');
    };
    write('export const Built = () => <b />;\n', {});
    assert.equal(V.designBehind('component', 'Built'), null);
    const refused = await compare({ name: 'Built' }, {});
    assert.match(refused.text, /no design to compare with/);

    write("export { Built } from '@app/src/Built';\n", { link: { file: 'src/Built.tsx', export: 'Built', hash: '1' } });
    write("export { Built } from '@app/src/Built';\n", { link: { file: 'src/Built.tsx', export: 'Built', hash: '2' } });
    assert.deepEqual(V.designBehind('component', 'Built'), { id: 'v1', n: 1, dir: 'versions/.view/components/Built/v1', examples: [] });
    assert.equal(V.list('component', 'Built').design, 'v1');

    const areas = [{ x: 16, y: 32, width: 64, height: 16, count: 40 }];
    const seen = await compare({ name: 'Built', width: 390, from: 1400 }, { heights: { design: 3000, app: 3010 }, images: ['AA', 'BB', 'CC'], share: 0.02, areas });
    assert.deepEqual(seen.asked, { design: '/view/components/Built?width=390&live=0&dir=versions%2F.view%2Fcomponents%2FBuilt%2Fv1', app: '/view/components/Built?width=390&live=0', width: 390, from: 1400, piece: 1400 });
    assert.equal(seen.images, 3);
    assert.match(seen.text, /version 1.*3000px tall and the app's 3010px.*2\.0% of this part differs.*16, 1432, 64, 16.*from: 2800/s);
    const same = await compare({ name: 'Built' }, { heights: { design: 90, app: 90 }, images: ['AA', 'BB', 'CC'], share: 0, areas: [] });
    assert.deepEqual([same.images, /look the same here/.test(same.text)], [2, true]);
    assert.match((await compare({ name: 'Built' }, { error: 'x is not defined', of: 'app' })).text, /What the app draws did not draw: x is not defined/);
    V.builtFrom('component', 'Built', 'v1');
    write('export const Built = () => <i />;\n', {});
    write("export { Built } from '@app/src/Built';\n", { link: { file: 'src/Built.tsx', export: 'Built', hash: '2' } });
    V.builtFrom('component', 'Built', 'v4');
    assert.equal(V.designBehind('component', 'Built').id, 'v4', 'a redesign built without a change to the linked file');
    V.restore('component', 'Built', 'v2');
    assert.equal(V.designBehind('component', 'Built').id, 'v1', 'an earlier link is compared with its own design');

    const xs = (...ids) => ids.map((id) => ({ id, label: id }));
    write('export const Built = () => <u />;\n', { examples: xs('a', 'b') });
    const from = V.list('component', 'Built').head;
    write("export { Built } from '@app/src/Built';\n", { examples: xs('b', 'c'), link: { file: 'src/Built.tsx', export: 'Built', hash: '9' } });
    V.builtFrom('component', 'Built', from);
    assert.match((await compare({ name: 'Built', state: 'c' }, {})).text, /both have can be compared: b\./);
    assert.match((await compare({ name: 'Built' }, { heights: { design: 90, app: 90 }, images: ['AA', 'BB', 'CC'], share: 0.1, areas })).text, /compare one at a time with state: b\./);
    V.removeVersion('component', 'Built', from);
    assert.equal(V.designBehind('component', 'Built'), null, 'never an older design in its place');
    assert.match((await compare({ name: 'Built', runId: 'r', variant: 'a' }, {})).text, /Leave runId and variant out/);
  });

  async function compare(args, answer) {
    let asked;
    const off = setHost({ shoot: async (what) => ((asked = what), answer) });
    const out = await callTool('flipbook_screenshot', { kind: 'component', compare: true, ...args });
    off();
    return { asked, text: out.content[0].text, images: out.content.length - 1 };
  }

  test('finds where two pictures differ, also where one of them ends', () => {
    const size = { width: 64, height: 64 };
    const white = () => Buffer.alloc(64 * 64 * 4, 255);
    const paint = (bits, x, y, to = 0) => bits.fill(to, (y * 64 + x) * 4, (y * 64 + x) * 4 + 3);
    assert.deepEqual([differ(white(), white(), size).share, differ(white(), white(), size).areas], [0, []]);
    const faint = white();
    paint(faint, 3, 3, 253);
    assert.equal(differ(white(), faint, size).share, 0);
    paint(faint, 3, 3, 245);
    assert.ok(differ(white(), faint, size).share > 0);
    const app = white();
    paint(app, 2, 2);
    paint(app, 60, 60);
    const { areas, picture } = differ(white(), app, size);
    assert.deepEqual(areas, [{ x: 0, y: 0, width: 16, height: 16, count: 1 }, { x: 48, y: 48, width: 16, height: 16, count: 1 }]);
    assert.deepEqual([...picture.subarray((2 * 64 + 2) * 4, (2 * 64 + 2) * 4 + 4)], [144, 32, 236, 255]);
    const short = differ(white().subarray(0, 64 * 32 * 4), white(), size);
    assert.deepEqual([short.share, short.areas], [0.5, [{ x: 0, y: 32, width: 64, height: 32, count: 2048 }]]);
  });
});

test('a design process is found beside frames whose process has ended', () => {
  const frame = (url, osProcessId) => ({ url, osProcessId });
  const gone = Object.defineProperty({}, 'url', { get: () => { throw new Error('Render frame was disposed before WebFrameMain could be accessed'); } });
  const page = (pid, frames) => ({ webContents: { mainFrame: { osProcessId: pid, framesInSubtree: frames } } });
  const ended = { get webContents() { throw new Error('Object has been destroyed'); } };
  const first = frame('flipbook://designs/designs', 20);
  const windows = [ended, page(10, [frame('flipbook://localhost/', 10), gone, first, frame('https://example.com/', 40)]), page(11, [gone, frame('flipbook://designs/frame', 30), frame('flipbook://designs/frame', 11), frame('flipbook://designs/frame', 0)])];
  assert.deepEqual([...designProcesses(windows, 'flipbook://designs').keys()], [20, 30]);
  assert.equal(designProcesses(windows, 'flipbook://designs').get(20), first);
});

test('zoom keys work with and without Shift, and leave every other key alone', () => {
  const press = (key, more = {}) => ({ type: 'keyDown', key, control: true, meta: false, alt: false, ...more });
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  for (const key of ['=', '+']) near(zoomAfter(ACTUAL, press(key)), -0.01);
  for (const key of ['-', '_']) near(zoomAfter(ACTUAL, press(key)), -1.01);
  assert.equal(zoomAfter(3, press('0')), ACTUAL);
  near(ACTUAL_FACTOR, 1.2 ** -0.51);
  for (const other of [press('r'), press('=', { control: false }), press('=', { alt: true }), press('=', { type: 'keyUp' }), press('constructor')]) assert.equal(zoomAfter(0, other), null);
  near(zoomAfter(ACTUAL, press('=', { control: false, meta: true }), true), -0.01);
});

test('no zoom step lands on 100%, which a window forgets when it closes', () => {
  for (const kept of [ACTUAL, -0.5, 0, 0.5, -3, 5])
    for (const way of [1, -1]) {
      let level = kept;
      for (let i = 0; i < 40; i++) {
        level = zoomBy(level, i < 20 ? way : -way);
        assert.ok(Math.abs(level) > 0.005 && level > -3.1 && level < 5.1, `${kept} went to ${level}`);
      }
    }
});

test('the menu holds File, Edit, View and Help, and says which item was chosen', () => {
  const chosen = [];
  const menus = menuTemplate({ choose: (id) => chosen.push(id), reveal: () => chosen.push('reveal'), zoom: (_win, steps) => chosen.push(steps) });
  assert.deepEqual(menus.map((m) => m.label), ['File', 'Edit', 'View', 'Help']);
  for (const item of menus.flatMap((m) => m.submenu)) item.click?.();
  assert.deepEqual(chosen, ['reveal', 'settings', 'undo', 'redo', 'back', 'forward', 1, -1, 0, 'help', 'keys']);
  assert.ok(menus.flatMap((m) => m.submenu).every((item) => !item.accelerator || item.registerAccelerator === false));
  assert.equal(JSON.stringify(menus).includes('toggleDevTools'), false);
});

test('items that lead to a screen are gray while there is no screen to go to', () => {
  const menu = { items: menuTemplate({ choose() {}, reveal() {} }).map((m) => ({ submenu: { items: m.submenu } })) };
  const gray = () => menu.items.flatMap((m) => m.submenu.items).filter((i) => i.enabled === false).map((i) => i.id);
  allowScreens(menu, false);
  assert.deepEqual(gray(), ['settings', 'back', 'forward', 'help', 'keys']);
  allowScreens(menu, true);
  assert.deepEqual(gray(), []);
});

test('the menu opens under its button at any zoom', () => {
  assert.deepEqual(menuPoint(new URLSearchParams('x=8&y=31'), 1.5), { x: 12, y: 47 });
  assert.deepEqual(menuPoint(new URLSearchParams('x=no'), 1), { x: 0, y: 0 });
});

test('a menu that closes answers with the item chosen, or with nothing', async () => {
  const menu = createMenuAnswers(1);
  assert.equal(await menu.ask((closed) => closed()), '');
  assert.equal(await menu.ask((closed) => (closed(), menu.choose('undo'))), 'undo');
  const first = menu.ask(() => {});
  const second = menu.ask((closed) => closed());
  assert.deepEqual(await Promise.all([first, second]), ['', '']);
});

test('the title bar tells the window its color', () => {
  assert.equal(hexOf('rgb(17, 17, 17)'), '#111111');
  assert.equal(hexOf('rgba(0, 0, 0, 0.5)'), '#000000');
  assert.equal(hexOf('oklch(0.5 0 0)'), '');
});

test('the button that opens a design apart says window in the desktop app and tab in a browser', () => {
  assert.equal(openApart({ protocol: 'flipbook:' }), 'Open in its own window');
  assert.equal(openApart({ protocol: 'http:' }), 'Open in new tab');
});
