import { TMP } from './setup.js';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIRST, windowPlace } from '../desktop/windowPlace.js';
import { allowScreens, createMenuAnswers, menuPoint, menuTemplate } from '../desktop/appMenu.js';
import { zoomAfter } from '../desktop/zoom.js';
import { hexOf, openApart } from '../src/flipbook/shell/desktop.ts';
import { pipePath, runsFromDownload, sampleWorkspace, screenOf, whyItStopped, withScreen } from '../desktop/place.js';
import { setHost } from '../server/host.js';
import { listAgents, connectAgent } from '../server/agents/index.js';
import { configFile } from '../server/agents/config.js';
import { hello, toolList } from '../server/mcp/server.js';
import { callTool } from '../server/mcp/tools.js';
import * as S from '../server/store.js';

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
  const seen = new Set(['main.js', 'server.js', 'start.html']);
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
  const home = path.join(TMP, 'connector-home');
  const env = { ...process.env, FLIPBOOK_CONFIG_DIR: home };
  let server;
  const heard = [];
  const talk = (messages) => new Promise((resolve) => {
    const child = spawn(process.execPath, [CONNECTOR], { env, stdio: ['pipe', 'pipe', 'inherit'] });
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
    await new Promise((resolve) => server.listen(pipePath(env), resolve));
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
    await new Promise((resolve) => server.listen(pipePath(env), resolve));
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

describe('the screenshot tool', () => {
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
});

test('zoom keys work with and without Shift, and leave every other key alone', () => {
  const press = (key, more = {}) => ({ type: 'keyDown', key, control: true, meta: false, alt: false, ...more });
  for (const key of ['=', '+']) assert.equal(zoomAfter(0, press(key)), 0.5);
  for (const key of ['-', '_']) assert.equal(zoomAfter(0, press(key)), -0.5);
  assert.equal(zoomAfter(3, press('0')), 0);
  assert.equal(zoomAfter(5, press('=')), 5);
  assert.equal(zoomAfter(-3, press('-')), -3);
  for (const other of [press('r'), press('=', { control: false }), press('=', { alt: true }), press('=', { type: 'keyUp' }), press('constructor')]) assert.equal(zoomAfter(0, other), null);
  assert.equal(zoomAfter(0, press('=', { control: false, meta: true }), true), 0.5);
});

test('the menu holds File, Edit, View and Help, and says which item was chosen', () => {
  const chosen = [];
  const menus = menuTemplate({ choose: (id) => chosen.push(id), reveal: () => chosen.push('reveal') });
  assert.deepEqual(menus.map((m) => m.label), ['File', 'Edit', 'View', 'Help']);
  for (const item of menus.flatMap((m) => m.submenu)) item.click?.();
  assert.deepEqual(chosen, ['reveal', 'settings', 'undo', 'redo', 'back', 'forward', 'help', 'keys']);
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
