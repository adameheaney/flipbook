import { ROOT, put, resetRoot } from './setup.js';
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import { createFlipbook } from '../server/handlers.js';
import { openWorkspace } from '../server/workspace.js';
import { checkFolderApart } from '../server/scan/checkFolderApart.js';
import { overview } from '../server/mcp/overview.js';

const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

describe('the routes for kept options, agents and workspaces', () => {
  let server;
  let flipbook;
  let base;
  const parents = [];

  before(async () => {
    resetRoot();
    flipbook = createFlipbook();
    server = http.createServer((req, res) => flipbook.handle(req, res));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    flipbook.listening(server.address());
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    openWorkspace(null);
    flipbook.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    for (const dir of parents) fs.rmSync(dir, { recursive: true, force: true });
  });

  beforeEach(() => {
    openWorkspace(null);
    resetRoot();
  });

  async function send(method, url, body, headers = {}) {
    const res = await fetch(`${base}${url}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  }

  async function ok(...args) {
    const { status, body } = await send(...args);
    assert.equal(status, 200, JSON.stringify(body));
    return body;
  }

  function round(id = 'round-1') {
    S.createArtifact('component', 'Chip');
    const run = { id, kind: 'component', name: 'Chip', brief: 'b', engine: 'agent', picks: [], createdAt: '2026-01-01T00:00:01Z', planned: 2, variants: [] };
    for (const v of ['a', 'b']) {
      put(`runs/${id}/${v}/Chip.tsx`, `import './Chip.css';\nexport const Chip = () => <b className="ds-chip">${v}</b>;\n`);
      put(`runs/${id}/${v}/Chip.css`, '.ds-chip { color: var(--color-bg); }\n');
      put(`runs/${id}/${v}/spec.json`, { description: `Look ${v}`, states: [{ id: 'default' }], transitions: [] });
      run.variants.push({ id: v, status: 'ready', finishedAt: 2, codeHash: S.codeHash(S.readCode(S.variantDir(id, v))) });
    }
    S.saveStoredRun(run);
    return id;
  }

  const past = async () => (await ok('GET', '/api/runs/past')).rounds.flatMap((r) => r.variants.map((v) => `${v.id} ${v.left}`));

  test('a dismissed option is listed, comes back, and can be deleted with Undo', async () => {
    const runId = round();
    await ok('POST', '/api/dismiss', { runId, variant: 'b' });
    assert.deepEqual(await past(), ['b dismissed']);
    await ok('POST', '/api/dismiss/restore', { runId, variant: 'b' });
    assert.deepEqual(await past(), []);
    assert.deepEqual(S.getRun(runId).variants.map((v) => v.id), ['a', 'b']);
    assert.equal((await send('POST', '/api/rounds/delete', { runId, variant: 'b' })).status, 409);
    await ok('POST', '/api/dismiss', { runId, variant: 'b' });
    await ok('POST', '/api/rounds/delete', { runId, variant: 'b' });
    assert.equal(exists(`runs/${runId}/b`), false);
    assert.match(JSON.stringify(H.history()), /Deleted variant B of Chip/);
    await H.undo();
    assert.equal(exists(`runs/${runId}/b/Chip.tsx`), true);
    assert.deepEqual(await past(), ['b dismissed']);
  });

  test('a deleted round comes back whole with Undo', async () => {
    const runId = round();
    await ok('POST', '/api/rounds/delete', { runId });
    assert.equal(exists(`runs/${runId}`), false);
    await H.undo();
    assert.deepEqual(S.getRun(runId).variants.map((v) => v.id), ['a', 'b']);
    assert.equal(exists(`runs/${runId}/a/Chip.css`), true);
  });

  test('another option can be used instead of the approved one, and Undo goes back', async () => {
    const runId = round();
    await ok('POST', '/api/approve', { runId, variant: 'a' });
    assert.deepEqual(await past(), ['b unpicked']);
    await ok('POST', '/api/approve/again', { runId, variant: 'b' });
    assert.match(S.readText(path.join(ROOT, 'components/Chip/Chip.tsx')), />b</);
    assert.deepEqual(await past(), ['a unpicked']);
    await H.undo();
    assert.match(S.readText(path.join(ROOT, 'components/Chip/Chip.tsx')), />a</);
    assert.deepEqual(await past(), ['b unpicked']);
  });

  test('an example the person saves is marked as theirs', async () => {
    S.createArtifact('component', 'Chip');
    await ok('PUT', '/api/spec', { kind: 'component', name: 'Chip', spec: { examples: [{ id: 'long', label: 'Long', props: {} }] } });
    assert.equal(S.getArtifact('component', 'Chip').spec.examples[0].by, 'person');
  });

  test('the agents are listed, and an unknown one is refused', async () => {
    const { agents } = await ok('GET', '/api/agents');
    assert.deepEqual(agents.map((a) => a.id).sort(), ['antigravity', 'claude-code', 'codex']);
    assert.equal((await send('POST', '/api/agents/connect', { id: 'other' })).status, 400);
    assert.equal((await send('POST', '/api/agents/disconnect', {})).status, 400);
  });

  test('a new product is made and opened, and a check of its folder knows it', async () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'flipbook-new-'));
    parents.push(parent);
    const made = await ok('POST', '/api/workspace/create', { parent, name: 'Night Market' });
    assert.equal(made.current.name, 'Night Market');
    assert.equal((await ok('GET', '/api/workspace')).newIn, parent);
    const seen = await ok('GET', `/api/workspace/check?path=${encodeURIComponent(path.join(parent, 'night-market'))}`);
    assert.deepEqual([seen.isFlipbook, seen.name], [true, 'Night Market']);
    const said = overview();
    assert.equal(said.product.written, false);
    assert.ok(said.foundations.unset.includes('the product description is not written'));
    assert.equal((await send('POST', '/api/workspace/create', { parent, name: 'Night Market' })).status, 409);
    assert.equal((await send('GET', '/api/workspace/check?path=app')).status, 400);
    await assert.rejects(checkFolderApart(parent, { limit: 1 }), { status: 504 });
  });

  test('another site cannot reach any of them', async () => {
    for (const at of ['/api/workspace/check?path=x', '/api/folders?path=x']) assert.equal((await send('GET', at, undefined, { 'Sec-Fetch-Site': 'cross-site' })).status, 403, at);
    const headers = { Origin: 'https://example.com' };
    for (const url of ['/api/agents/connect', '/api/agents/disconnect', '/api/workspace/create', '/api/workspace/reveal', '/api/rounds/delete', '/api/approve/again', '/api/dismiss/restore']) {
      assert.equal((await send('POST', url, {}, headers)).status, 403, url);
    }
  });
});
