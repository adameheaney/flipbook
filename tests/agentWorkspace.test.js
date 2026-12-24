import { TMP, resetRoot } from './setup.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import * as S from '../server/store.js';
import { forgetSessions, movedUnder, openFor } from '../server/mcp/agentWorkspace.js';
import { answer, mcpMiddleware } from '../server/mcp/server.js';

const app = (name, files = { 'package.json': '{}' }) => {
  const dir = path.join(TMP, 'apps', name);
  fs.mkdirSync(dir, { recursive: true });
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  return dir;
};
const A = app('a');
const B = app('b');
const say = async (session, name, args = {}) => {
  const { result } = await answer({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { session });
  return { error: Boolean(result.isError), text: result.content.map((c) => c.text).join('\n') };
};

before(() => resetRoot());
beforeEach(() => forgetSessions());
after(() => S.setWorkspace(null));

test('an agent opens the workspace of its own app, which is made when it is missing', async () => {
  const made = await say('agent-one', 'flipbook_open_workspace', { folder: A });
  assert.equal(made.error, false, made.text);
  assert.equal(S.repoRoot(), A);
  assert.ok(fs.existsSync(path.join(A, '.flipbook', 'tokens.json')));
  assert.match(made.text, /Nothing is set up here yet/);
  assert.equal(JSON.parse((await say('agent-one', 'flipbook_open_workspace', { folder: A })).text).switched, false);
});

test('a folder that is no app, a missing one, a relative one and one inside a set-up repository are refused', async () => {
  await say('agent-one', 'flipbook_open_workspace', { folder: A });
  const plain = app('plain', { 'notes.txt': '' });
  const repo = app('repo', { '.git/HEAD': '', '.flipbook/tokens.json': '{}', 'web/package.json': '{}' });
  for (const [folder, why] of [[plain, /does not look like an app/], [path.join(TMP, 'nowhere'), /no folder/], ['apps/b', /not a full path/], ['', /Give folder/], [path.join(repo, 'web'), /already set up for/]]) {
    const out = await say('agent-one', 'flipbook_open_workspace', { folder });
    assert.equal(out.error, true, folder);
    assert.match(out.text, why);
  }
  assert.equal(S.repoRoot(), A);
  assert.ok(!fs.existsSync(path.join(plain, '.flipbook')));
});

test('an agent is not switched away from work under way, unless the person agrees', () => {
  openFor('agent-one', { folder: A });
  assert.throws(() => openFor('agent-two', { folder: B }), /Another agent used/);
  assert.equal(S.repoRoot(), A);
  assert.equal(openFor('agent-two', { folder: B, evenIfInUse: true }).switched, true);
  assert.equal(openFor('agent-two', { folder: A }, Date.now() + 6 * 60 * 1000).switched, true);
});

test('when the workspace changed under an agent its next call does nothing, until it has looked', async () => {
  await say('agent-one', 'flipbook_open_workspace', { folder: A });
  openFor('agent-two', { folder: B, evenIfInUse: true });
  const tokens = path.join(B, '.flipbook', 'tokens.json');
  const was = fs.readFileSync(tokens, 'utf8');
  const args = { patch: { set: { 'color.ink': { $value: '#111111', $type: 'color' } } } };
  const stopped = await say('agent-one', 'flipbook_set_tokens', args);
  assert.equal(stopped.error, true);
  assert.match(stopped.text, /changed since your last call/);
  assert.equal(fs.readFileSync(tokens, 'utf8'), was);
  assert.equal(movedUnder('agent-one', 'flipbook_guide'), null);
  assert.match(movedUnder('agent-one', 'flipbook_read'), /Nothing was done/);
  assert.equal((await say('agent-one', 'flipbook_overview')).error, false);
  assert.equal(movedUnder('agent-one', 'flipbook_read'), null);
  assert.equal(movedUnder(null, 'flipbook_read'), null);
});

test('a client gets a session when it connects, and keeps it', async () => {
  const handle = mcpMiddleware();
  const server = http.createServer((req, res) => handle(req, res, () => res.end()));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const post = (method, params, headers = {}) => fetch(`http://127.0.0.1:${server.address().port}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const call = (id) => post('tools/call', { name: 'flipbook_read', arguments: { kind: 'component', name: 'Nope' } }, id ? { 'Mcp-Session-Id': id } : {}).then((r) => r.text());
  try {
    openFor(null, { folder: A });
    const id = (await post('initialize', {})).headers.get('mcp-session-id');
    assert.match(id, /^[\w-]{8,}$/);
    await call(id);
    openFor(null, { folder: B, evenIfInUse: true });
    assert.match(await call(id), /changed since your last call/);
    assert.doesNotMatch(await call(null), /changed since your last call/);
    assert.equal((await post('ping', {})).headers.get('mcp-session-id'), null);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
