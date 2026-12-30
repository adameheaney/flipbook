import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { TMP } from './setup.js';
import { getAgentStatus, noteAgentHello, resetAgentStatus } from '../server/mcp/agentState.js';
import { connectAgent, disconnectAgent, disconnectAll, listAgents } from '../server/agents/index.js';
import { configFile, safeAddress, sameAddress, tomlEntry } from '../server/agents/config.js';

const HERE = 'http://127.0.0.1:5199/mcp';
const OLD = 'http://127.0.0.1:5205/mcp';
const SECRET = 'sk-very-secret';
const IDS = ['claude-code', 'codex', 'antigravity'];
let count = 0;
let home;
let calls;

const settings = (id, url) => {
  if (id === 'codex') return `api_key = "${SECRET}"\n\n[mcp_servers.other]\nurl = "http://other/${SECRET}"\n${url ? `\n[mcp_servers.flipbook]\nurl = "${url}"\n` : ''}`;
  const entry = id === 'antigravity' ? { serverUrl: url } : { type: 'http', url, headers: { Authorization: SECRET } };
  return JSON.stringify({ token: SECRET, mcpServers: { other: { url: SECRET }, ...(url ? { flipbook: entry } : {}) } });
};

const put = (id, url) => {
  const file = configFile(id, { home, env: {} });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, settings(id, url));
};

const works = (id) => async (_file, args) => {
  calls.push(args);
  put(id, args.includes('add') ? args.find((a) => a.startsWith('http://')) : null);
  return { ok: true, timedOut: false };
};

const place = (more = {}) => ({
  platform: 'linux',
  env: { PATH: '/bin' },
  home,
  origin: 'http://127.0.0.1:5199',
  disk: { isFile: (f) => ['/bin/claude', '/bin/codex', '/bin/agy'].includes(f), folders: () => [] },
  run: async () => assert.fail('nothing should run'),
  ...more,
});

const one = (id, more) => listAgents(place(more)).agents.find((a) => a.id === id);

beforeEach(() => {
  resetAgentStatus();
  home = path.join(TMP, `home-${count++}`);
  fs.mkdirSync(home, { recursive: true });
  calls = [];
});

describe('the list', () => {
  test('installed ones come first, with the commands to copy', () => {
    const { agents } = listAgents(place({ disk: { isFile: (f) => f === '/bin/codex', folders: () => [] } }));
    assert.deepEqual(agents.map((a) => [a.id, a.installed]), [['codex', true], ['claude-code', false], ['antigravity', false]]);
    assert.deepEqual(agents[0], { id: 'codex', name: 'Codex', installed: true, connected: false, heard: 0, active: false, command: `codex mcp add flipbook --url ${HERE}`, removeCommand: 'codex mcp remove flipbook' });
    assert.equal(agents[1].command, `claude mcp add --transport http --scope user flipbook ${HERE}`);
    assert.equal(agents[1].removeCommand, 'claude mcp remove --scope user flipbook');
    assert.equal(agents[2].command, `agy mcp add --type http flipbook ${HERE}`);
  });

  test('a program outside PATH is written with its full path', () => {
    const at = (file, platform, dir) => one('claude-code', { platform, home: dir, env: {}, disk: { isFile: (f) => f === file, folders: () => [] } }).removeCommand;
    assert.equal(at('C:\\Users\\me\\.local\\bin\\claude.exe', 'win32', 'C:\\Users\\me'), 'C:\\Users\\me\\.local\\bin\\claude.exe mcp remove --scope user flipbook');
    assert.equal(at("C:\\Users\\A O'B\\.local\\bin\\claude.exe", 'win32', "C:\\Users\\A O'B"), "& 'C:\\Users\\A O''B\\.local\\bin\\claude.exe' mcp remove --scope user flipbook");
    assert.equal(at('/home/a b/.local/bin/claude', 'linux', '/home/a b'), "'/home/a b/.local/bin/claude' mcp remove --scope user flipbook");
  });

  for (const id of IDS) {
    test(`${id}: connected, another address, none, and a broken file`, () => {
      put(id, HERE);
      assert.equal(one(id).connected, true);
      assert.equal('otherAddress' in one(id), false);
      put(id, OLD);
      assert.deepEqual([one(id).connected, one(id).otherAddress], [false, OLD]);
      put(id, null);
      assert.deepEqual([one(id).connected, one(id).otherAddress], [false, undefined]);
      fs.writeFileSync(configFile(id, { home, env: {} }), `{"${SECRET}`);
      assert.equal(one(id).connected, false);
      assert.ok(!JSON.stringify(listAgents(place())).includes(SECRET));
    });
  }

  test('CODEX_HOME and CLAUDE_CONFIG_DIR move the files', () => {
    assert.equal(configFile('codex', { home, env: { CODEX_HOME: TMP } }), path.join(TMP, 'config.toml'));
    assert.equal(configFile('claude-code', { home, env: { CLAUDE_CONFIG_DIR: TMP } }), path.join(TMP, '.claude.json'));
  });

  test('another name leaves the first entry alone, and a bad name is refused', () => {
    put('codex', HERE);
    const agent = one('codex', { env: { PATH: '/bin', FLIPBOOK_AGENT_NAME: 'flipbook-two' } });
    assert.equal(agent.connected, false);
    assert.equal(agent.command, `codex mcp add flipbook-two --url ${HERE}`);
    for (const bad of ['Flipbook', 'a b', '-h', 'x'.repeat(41)]) assert.throws(() => listAgents(place({ env: { FLIPBOOK_AGENT_NAME: bad } })), { status: 500 });
  });

  test('no address yet is an error, not a wrong command', () => {
    assert.throws(() => listAgents(place({ origin: '' })), { status: 503 });
  });
});

describe('the account', () => {
  const write = (id, name, data) => {
    const file = path.join(path.dirname(configFile(id, { home, env: {} })), name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  };
  const token = (claims) => `${SECRET}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${SECRET}`;
  const codex = (data) => {
    write('codex', 'auth.json', data);
    return one('codex').account;
  };
  const claude = (data) => {
    write('claude-code', '.claude.json', data);
    return one('claude-code').account;
  };

  test('Claude Code: the email, and nothing else', () => {
    assert.equal(one('claude-code').account, undefined);
    assert.deepEqual(claude({ oauthAccount: { emailAddress: 'me@example.com', accountUuid: SECRET } }), { email: 'me@example.com' });
    for (const odd of [{}, { oauthAccount: null }, { oauthAccount: { emailAddress: 5 } }, { oauthAccount: { emailAddress: SECRET } }, '{']) assert.equal(claude(odd), undefined);
  });

  test('Codex: the email in its sign-in, or an API key, never the key or a token', () => {
    assert.deepEqual(codex({ auth_mode: 'chatgpt', OPENAI_API_KEY: null, tokens: { id_token: token({ email: 'me@example.com' }), access_token: SECRET } }), { email: 'me@example.com' });
    assert.ok(!JSON.stringify(listAgents(place())).includes(SECRET));
    assert.deepEqual(codex({ auth_mode: 'apikey', OPENAI_API_KEY: SECRET, tokens: { id_token: token({ email: 'old@example.com' }) } }), { key: true });
    assert.deepEqual(codex({ OPENAI_API_KEY: SECRET }), { key: true });
    assert.ok(!JSON.stringify(listAgents(place())).includes(SECRET));
    for (const odd of [{}, 'null', { tokens: { id_token: SECRET } }, { tokens: { id_token: token({}) } }, '{']) assert.equal(codex(odd), undefined);
  });

  test('Codex: a sign-in file left behind after moving to the keyring is not believed', () => {
    const auth = { auth_mode: 'chatgpt', tokens: { id_token: token({ email: 'old@example.com' }) } };
    write('codex', 'config.toml', 'cli_auth_credentials_store = "file"\n');
    assert.deepEqual(codex(auth), { email: 'old@example.com' });
    write('codex', 'config.toml', 'model = "x"\ncli_auth_credentials_store = "keyring"\n');
    assert.equal(codex(auth), undefined);
  });

  test('a file that starts with a byte order mark is read', () => {
    assert.deepEqual(claude(`\uFEFF${JSON.stringify({ oauthAccount: { emailAddress: 'me@example.com' } })}`), { email: 'me@example.com' });
  });

  test('it follows a new sign-in, and one not on this computer has none', () => {
    claude({ oauthAccount: { emailAddress: 'one@example.com' } });
    assert.deepEqual(claude({ oauthAccount: { emailAddress: 'two@example.com' } }), { email: 'two@example.com' });
    assert.equal(one('claude-code', { disk: { isFile: () => false, folders: () => [] } }).account, undefined);
  });
});

describe('reading addresses', () => {
  test('the ways TOML can write the entry', () => {
    const url = (text) => tomlEntry(text, 'flipbook');
    assert.deepEqual(url(`[mcp_servers."flipbook"] # mine\r\nurl = '${HERE}' # here\r\n`), { url: HERE });
    assert.deepEqual(url(`[mcp_servers]\nflipbook = { url = "${HERE}", enabled = true }`), { url: HERE });
    assert.deepEqual(url(`mcp_servers.flipbook.url = "${HERE}"`), { url: HERE });
    assert.deepEqual(url(`[mcp_servers.flipbook]\ncommand = "node"\n[mcp_servers.flipbook.env]\nurl = "x"`), { url: null, command: 'node', args: [], env: { url: 'x' } });
    assert.equal(url(`[mcp_servers.flipbook-two]\nurl = "${HERE}"`), null);
    assert.equal(url(`# [mcp_servers.flipbook]\n# url = "${HERE}"`), null);
    assert.equal(url(`note = """\n[mcp_servers.flipbook]\nurl = "${HERE}"\n"""`), null);
    assert.deepEqual(url(`[mcp_servers.flipbook]\ncommand = "node"\n[[things]]\nurl = "${HERE}"`), { url: null, command: 'node', args: [], env: {} });
  });

  test('localhost is this machine; a key in an address is never shown', () => {
    assert.ok(sameAddress('http://localhost:5199/mcp/', HERE));
    assert.ok(!sameAddress('http://127.0.0.1:5199/sse', HERE));
    assert.ok(!sameAddress(`${HERE}?key=1`, HERE));
    assert.equal(safeAddress(`https://me:${SECRET}@x.test/mcp?key=${SECRET}`), 'https://x.test/mcp');
    assert.equal(safeAddress(`https://x.test/${SECRET}`), 'https://x.test');
    assert.equal(safeAddress(SECRET), null);
  });
});

describe('connect and disconnect', () => {
  for (const id of IDS) {
    test(`${id}: there and back`, async () => {
      const run = works(id);
      assert.equal((await connectAgent(id, place({ run }))).connected, true);
      assert.equal((await connectAgent(id, place())).connected, true);
      noteAgentHello({ name: id });
      assert.deepEqual(getAgentStatus().reached, [id]);
      assert.equal((await disconnectAgent(id, place({ run }))).connected, false);
      assert.deepEqual(getAgentStatus().reached, []);
      assert.equal((await disconnectAgent(id, place())).connected, false);
      assert.equal(calls.length, 2);
    });
  }

  test('an entry for another address is removed first, and disconnect leaves it alone', async () => {
    put('claude-code', OLD);
    await assert.rejects(disconnectAgent('claude-code', place()), { status: 409 });
    const agent = await connectAgent('claude-code', place({ run: works('claude-code') }));
    assert.equal(agent.connected, true);
    assert.deepEqual(calls, [['mcp', 'remove', '--scope', 'user', 'flipbook'], ['mcp', 'add', '--transport', 'http', '--scope', 'user', 'flipbook', HERE]]);
  });

  test("the person's own server with that name is only replaced when they say so", async () => {
    const write = (id, text) => fs.writeFileSync(configFile(id, { home, env: {} }), text);
    for (const id of IDS) put(id, null);
    write('claude-code', JSON.stringify({ mcpServers: { flipbook: { command: 'node', args: ['mine.js'], env: { KEY: SECRET } } } }));
    write('codex', '[mcp_servers.flipbook]\ncommand = "node"\nargs = ["mine.js"]\n');
    put('antigravity', 'https://studio.example.com/mcp');
    assert.deepEqual(IDS.map((id) => one(id).replaces), ['program', 'program', 'address']);
    for (const id of IDS) await assert.rejects(connectAgent(id, place()), (e) => e.status === 409 && !e.message.includes(SECRET));
    assert.equal((await connectAgent('codex', place({ run: works('codex') }), { replace: true })).connected, true);
  });

  test("Flipbook's own bridge entry is replaced without asking", async () => {
    for (const id of IDS) put(id, null);
    const args = ['C:/Flipbook/scripts/flipbook-mcp.mjs'];
    fs.writeFileSync(configFile('claude-code', { home, env: {} }), JSON.stringify({ mcpServers: { flipbook: { command: 'node', args } } }));
    fs.writeFileSync(configFile('codex', { home, env: {} }), `[mcp_servers.flipbook]\ncommand = "node"\nargs = [\n  "${args[0]}",\n]\n`);
    for (const id of ['claude-code', 'codex']) {
      assert.equal('replaces' in one(id), false);
      assert.equal((await connectAgent(id, place({ run: works(id) }))).connected, true);
    }
  });

  test('an entry turned off is not connected, and connecting puts it back on', async () => {
    for (const id of IDS) put(id, null);
    fs.writeFileSync(configFile('codex', { home, env: {} }), `[mcp_servers.flipbook]\nurl = "${HERE}"\nenabled = false\n`);
    fs.writeFileSync(configFile('antigravity', { home, env: {} }), JSON.stringify({ mcpServers: { flipbook: { serverUrl: HERE, disabled: true } } }));
    for (const id of ['codex', 'antigravity']) {
      assert.deepEqual([one(id).connected, one(id).turnedOff, one(id).replaces], [false, true, undefined]);
      assert.equal((await connectAgent(id, place({ run: works(id) }))).connected, true);
    }
    assert.equal(calls.length, 4);
  });

  test('an unknown agent and one that is not installed', async () => {
    for (const id of ['nope', '__proto__', undefined]) await assert.rejects(connectAgent(id, place()), { status: 400 });
    await assert.rejects(connectAgent('codex', place({ disk: { isFile: () => false, folders: () => [] } })), { status: 409 });
  });

  test('a failure or a timeout says what to run, and nothing from the settings', async () => {
    put('codex', `https://me:${SECRET}@x.test/${SECRET}`);
    const fails = (timedOut, at = 0) => {
      let n = 0;
      return async () => (n++ < at ? { ok: true, timedOut: false } : { ok: false, timedOut });
    };
    const plain = (words) => (e) => e.status === 502 && words.test(e.message) && !e.message.includes(SECRET);
    await assert.rejects(connectAgent('codex', place({ run: fails(false) }), { replace: true }), plain(/could not make the change.*codex mcp remove flipbook$/));
    await assert.rejects(connectAgent('codex', place({ run: fails(true, 1) }), { replace: true }), plain(/did not finish in time.*already removed.*codex mcp add flipbook --url/));
  });

  test('two calls never overlap, and a failed one does not block the next', async () => {
    let running = 0;
    let most = 0;
    const slow = (id, ok) => async (file, args) => {
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, 20));
      running--;
      return ok ? works(id)(file, args) : { ok: false, timedOut: false };
    };
    const [a, b, c] = await Promise.allSettled([connectAgent('codex', place({ run: slow('codex', false) })), connectAgent('claude-code', place({ run: slow('claude-code', true) })), connectAgent('claude-code', place({ run: slow('claude-code', true) }))]);
    assert.deepEqual([a.status, b.status, c.status], ['rejected', 'fulfilled', 'fulfilled']);
    assert.equal(most, 1);
    assert.equal(calls.length, 1);
  });
});

describe('uninstalling', () => {
  const app = { command: 'C:\\Apps\\Flipbook\\Flipbook.exe', args: ['C:\\Apps\\Flipbook\\resources\\app.asar\\desktop\\flipbook-connector.mjs'] };
  const start = (id, { command, args }, env = { ELECTRON_RUN_AS_NODE: '1' }) => {
    const file = configFile(id, { home, env: {} });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const q = JSON.stringify;
    fs.writeFileSync(file, id === 'codex' ? `[mcp_servers.flipbook]\ncommand = ${q(command)}\nargs = ${q(args)}\n[mcp_servers.flipbook.env]\n${Object.entries(env).map(([k, v]) => `${k} = ${q(v)}`).join('\n')}\n` : q({ mcpServers: { flipbook: { command, args, env } } }));
  };
  const all = (run) => disconnectAll(app, place({ platform: 'win32', env: { PATH: 'C:\\bin' }, disk: { isFile: (f) => /^C:\\bin\\(?:claude|codex|agy)\.exe$/i.test(f), folders: () => [] }, run }));

  test('every agent connected to this copy is disconnected, whatever config folder it uses', async () => {
    start('claude-code', app);
    start('codex', app, { ELECTRON_RUN_AS_NODE: '1', FLIPBOOK_CONFIG_DIR: 'D:\\other' });
    start('antigravity', app);
    const ran = [];
    assert.deepEqual(await all(async (_file, args) => ran.push(args.join(' ')) && { ok: true }), []);
    assert.deepEqual(ran, ['mcp remove --scope user flipbook', 'mcp remove flipbook', 'mcp remove flipbook']);
  });

  test('another copy, a server on a port and an agent with no entry are left alone', async () => {
    start('claude-code', { ...app, command: 'C:\\Other\\Flipbook\\Flipbook.exe' });
    put('codex', HERE);
    assert.deepEqual(await all(async () => assert.fail('nothing should run')), []);
  });

  test('one that fails is told, and the others are still disconnected', async () => {
    for (const id of IDS) start(id, app);
    let ran = 0;
    const failed = await all(async () => ({ ok: ++ran > 1 }));
    assert.equal(ran, 3);
    assert.equal(failed.length, 1);
    assert.match(failed[0], /^Claude Code could not make the change/);
  });
});
