import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_DIR } from './setup.js';
import { mcpMiddleware } from '../server/mcp/server.js';
import { CONNECTED_MS, agentCalls, dropAgent, getAgentStatus, noteAgentCall, noteAgentHello, resetAgentStatus, setAgentEvents } from '../server/mcp/agentState.js';

const FILE = path.join(CONFIG_DIR, 'agents.json');
const T = 1_700_000_000_000;
let sent;

beforeEach(() => {
  fs.rmSync(FILE, { force: true });
  resetAgentStatus();
  sent = [];
  setAgentEvents({ broadcast: (m) => sent.push(m), count: () => 1 });
});

const heard = () => Object.fromEntries(Object.entries(agentCalls(T)).map(([id, c]) => [id, c.heard]));
const saved = () => JSON.parse(fs.readFileSync(FILE, 'utf8')).flipbook;

test('two agents in their own sessions are counted apart', () => {
  noteAgentHello({ name: 'claude-code' }, 'session-a', T);
  noteAgentHello({ name: 'codex-mcp-client' }, 'session-b', T + 1);
  noteAgentHello({ name: 'Google-Antigravity-CLI' }, 'session-c', T + 2);
  noteAgentHello({ name: 'someone-else' }, 'session-d', T + 3);
  noteAgentCall(T + 10, 'session-a');
  noteAgentCall(T + 20, 'session-d');
  noteAgentCall(T + 30);
  assert.deepEqual(heard(), { 'claude-code': T + 10, codex: T + 1, antigravity: T + 2 });
  assert.equal(agentCalls(T + 10 + CONNECTED_MS)['claude-code'].active, true);
  assert.equal(agentCalls(T + 11 + CONNECTED_MS)['claude-code'].active, false);
});

test('open tabs are told of each agent, at most once a minute while it keeps calling', () => {
  noteAgentHello({ name: 'claude-code' }, 'session-a', T);
  noteAgentHello({ name: 'codex' }, 'session-b', T);
  assert.equal(sent.at(-1).agent.status.agents.codex.heard, T);
  for (let s = 10; s <= 60; s += 10) noteAgentCall(T + s * 1000, 'session-a');
  assert.equal(sent.length, 2);
  noteAgentCall(T + 61000, 'session-a');
  assert.equal(sent.length, 3);
});

test('the times survive a restart, written at most once a minute', () => {
  noteAgentHello({ name: 'codex' }, 'session-b', T);
  assert.deepEqual(saved(), { codex: T });
  noteAgentCall(T + 59000, 'session-b');
  assert.deepEqual(saved(), { codex: T });
  noteAgentCall(T + 60000, 'session-b');
  assert.deepEqual(saved(), { codex: T + 60000 });
  resetAgentStatus();
  assert.deepEqual(heard(), { 'claude-code': 0, codex: T + 60000, antigravity: 0 });
});

test('a Flipbook with another name keeps its own times in the same file', () => {
  noteAgentHello({ name: 'codex' }, 'session-b', T);
  process.env.FLIPBOOK_AGENT_NAME = 'flipbook-two';
  try {
    resetAgentStatus();
    assert.equal(heard().codex, 0);
    noteAgentHello({ name: 'codex' }, 'session-b', T + 5);
  } finally {
    delete process.env.FLIPBOOK_AGENT_NAME;
  }
  resetAgentStatus();
  assert.equal(heard().codex, T);
});

test('a broken file counts as never heard, and is written over', () => {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  for (const text of ['{', '[]', 'null', '{"flipbook":4}', '{"flipbook":{"codex":"x"}}', `{"flipbook":{"codex":${Date.now() + 1e9}}}`]) {
    fs.writeFileSync(FILE, text);
    resetAgentStatus();
    assert.equal(heard().codex, 0, text);
  }
  noteAgentHello({ name: 'codex' }, 'session-b', T);
  assert.deepEqual(saved(), { codex: T });
});

test('over HTTP, a session Flipbook gave out still names its agent after a restart', async () => {
  const mw = mcpMiddleware();
  const post = (method, params, session) =>
    new Promise((resolve) => {
      const headers = {};
      const req = { url: '/mcp', method: 'POST', headers: { host: '127.0.0.1:5199', ...(session ? { 'mcp-session-id': session } : {}) }, [Symbol.asyncIterator]: async function* () { yield Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })); } };
      mw(req, { statusCode: 0, setHeader: (k, v) => (headers[k] = v), end: () => resolve(headers['Mcp-Session-Id']) }, () => resolve());
    });
  const session = await post('initialize', { clientInfo: { name: 'claude-code' } });
  assert.match(session, /^[\w-]{8,80}$/);
  fs.rmSync(FILE);
  resetAgentStatus();
  assert.equal(heard()['claude-code'], 0);
  await post('ping', {}, session);
  assert.ok(agentCalls()['claude-code'].active);
  assert.equal(agentCalls().codex.heard, 0);
});

test('a disconnected agent no longer counts as reached, until a new chat of it says hello', () => {
  resetAgentStatus();
  noteAgentHello({ name: 'someone-else' }, 'session-d', T);
  noteAgentHello({ name: 'claude-code' }, 'session-a', T + 1);
  assert.deepEqual(getAgentStatus(T + 1).reached, ['other', 'claude-code']);
  dropAgent('claude-code');
  noteAgentCall(T + 2, 'session-a');
  assert.deepEqual(getAgentStatus(T + 2), { client: { name: 'someone-else', version: '' }, heard: T, connected: true, reached: ['other'] });
  noteAgentHello({ name: 'claude-code' }, 'session-e', T + 3);
  assert.deepEqual(getAgentStatus(T + 3).reached, ['other', 'claude-code']);
});
