import './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { answer, mcpMiddleware } from '../server/mcp/server.js';
import { CONNECTED_MS, agentCalls, getAgentStatus, noteAgentCall, resetAgentStatus, setAgentEvents } from '../server/mcp/agentState.js';

describe('the server notes the agent', () => {
  let sent = [];
  beforeEach(() => {
    resetAgentStatus();
    sent = [];
    setAgentEvents({ broadcast: (m) => sent.push(m), count: () => 1 });
  });

  test('no agent until one calls', () => {
    assert.deepEqual(getAgentStatus(), { client: null, heard: 0, connected: false, reached: [] });
  });

  test('connected means heard from in the last five minutes', () => {
    noteAgentCall(1_000_000);
    assert.equal(getAgentStatus(1_000_000 + CONNECTED_MS).connected, true);
    assert.equal(getAgentStatus(1_000_001 + CONNECTED_MS).connected, false);
    resetAgentStatus();
  });

  test('initialize records who said hello, and open tabs are told', async () => {
    await answer({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-code', title: 'Claude Code', version: '2.1.3' } } });
    const s = getAgentStatus();
    assert.deepEqual(s.client, { name: 'Claude Code', version: '2.1.3' });
    assert.ok(s.heard > 0);
    assert.deepEqual(sent.at(-1), { agent: { status: { ...s, agents: agentCalls() } } });
  });

  test('a call with no hello still counts, and tabs hear of it only the first time', () => {
    noteAgentCall();
    noteAgentCall();
    assert.equal(getAgentStatus().client, null);
    assert.ok(getAgentStatus().heard > 0);
    assert.equal(sent.length, 1);
  });

  test('an agent that keeps calling is retold at most once a minute, so "last heard" stays true', () => {
    noteAgentCall(1_000_000);
    noteAgentCall(1_030_000);
    assert.equal(sent.length, 1);
    noteAgentCall(1_100_000);
    assert.equal(sent.length, 2);
    assert.equal(getAgentStatus().heard, 1_100_000);
  });

  test('a refused request or a GET is not an agent; a POST is', async () => {
    const mw = mcpMiddleware();
    const run = (method, headers) =>
      new Promise((resolve) => {
        const body = method === 'POST' ? [Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' }))] : [];
        const req = { url: '/mcp', method, headers, [Symbol.asyncIterator]: async function* () { yield* body; } };
        const res = { statusCode: 0, setHeader() {}, end: () => resolve(res.statusCode) };
        mw(req, res, () => resolve('next'));
      });
    assert.equal(await run('POST', { host: 'evil.example' }), 403);
    assert.equal(await run('POST', { host: '127.0.0.1:5199', origin: 'http://evil.example' }), 403);
    assert.equal(await run('GET', { host: '127.0.0.1:5199' }), 405);
    assert.equal(getAgentStatus().heard, 0);
    assert.equal(await run('POST', { host: '127.0.0.1:5199' }), 200);
    assert.ok(getAgentStatus().heard > 0);
  });

  test('a later hello without a name keeps the name it had', async () => {
    await answer({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { clientInfo: { name: 'codex', version: '1' } } });
    await answer({ jsonrpc: '2.0', id: 3, method: 'initialize', params: {} });
    assert.equal(getAgentStatus().client?.name, 'codex');
  });
});

