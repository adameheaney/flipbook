import { resetRoot } from './setup.js';
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import * as H from '../server/history/history.js';
import { createFlipbook, packageVersion } from '../server/handlers.js';
import { viewOrigin } from '../server/viewAddress.js';
import { TOOLS } from '../server/mcp/tools.js';

const PRODUCT = 'A field notebook for birders.\n';

describe('createFlipbook on a plain node:http server, with no Vite', () => {
  let server;
  let flipbook;
  let base;
  let host;
  const seen = [];

  before(async () => {
    resetRoot();
    flipbook = createFlipbook();
    server = http.createServer((req, res) => flipbook.handle(req, res, () => {
      seen.push(req.url);
      res.statusCode = 404;
      res.end('passed on');
    }));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    flipbook.listening(server.address());
    host = `127.0.0.1:${server.address().port}`;
    base = `http://${host}`;
  });

  after(async () => {
    flipbook.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  });

  beforeEach(() => {
    seen.length = 0;
  });

  const send = (method, url, body, headers = {}) => fetch(`${base}${url}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  test('listening records the address the views are served at', () => {
    assert.equal(viewOrigin(), base);
  });

  test('a body that is not JSON is the sender\'s mistake', async () => {
    const res = await fetch(`${base}/api/product`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{ "product": ' });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /not valid JSON/);
  });

  test('GET /api/project answers JSON with an ETag, and a matching If-None-Match gets 304', async () => {
    const res = await send('GET', '/api/project');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/json');
    assert.equal(res.headers.get('cache-control'), 'no-cache');
    const body = await res.json();
    assert.deepEqual(Object.keys(body).sort(), ['approvedOnce', 'artifacts', 'designBrief', 'hasApp', 'product', 'standards', 'tokens']);
    const etag = res.headers.get('etag');
    assert.match(etag, /^"[^"]+"$/);
    const again = await send('GET', '/api/project', undefined, { 'If-None-Match': etag });
    assert.equal(again.status, 304);
    assert.equal(await again.text(), '');
  });

  test('GET /api/runs and /api/overview answer', async () => {
    const runs = await send('GET', '/api/runs');
    assert.equal(runs.status, 200);
    assert.ok(typeof (await runs.json()) === 'object');
    const overview = await send('GET', '/api/overview');
    assert.equal(overview.status, 200);
    assert.ok(typeof (await overview.json()) === 'object');
  });

  test('a change from Flipbook is one undoable step, and the versions follow it', async () => {
    const res = await send('PUT', '/api/product', { product: PRODUCT }, { Origin: base });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(H.history().undoLabel, 'Changed the product description');
    const project = await (await send('GET', '/api/project')).json();
    assert.equal(project.product, PRODUCT);
    const versions = await send('GET', '/api/versions?kind=product');
    assert.equal(versions.status, 200);
    assert.equal(versions.headers.get('cache-control'), 'no-cache');
    assert.ok((await versions.json()).versions.length >= 1);
  });

  test('a change sent from another site is refused on /api, /api/versions and /mcp, and changes nothing', async () => {
    const before = await (await send('GET', '/api/project')).json();
    for (const url of ['/api/product', '/api/versions/label']) {
      const res = await send(url === '/api/product' ? 'PUT' : 'POST', url, { product: 'Taken over.' }, { Origin: 'https://example.com' });
      assert.equal(res.status, 403);
      assert.equal(res.headers.get('content-type'), 'application/json');
      assert.deepEqual(await res.json(), { error: 'This request did not come from Flipbook.' });
    }
    const mcp = await send('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' }, { Origin: 'https://example.com' });
    assert.equal(mcp.status, 403);
    assert.equal((await mcp.json()).error.message, 'Flipbook answers MCP only from this machine.');
    const problem = await send('GET', '/api/load-problem?url=/x.tsx', undefined, { 'Sec-Fetch-Site': 'cross-site' });
    assert.equal(problem.status, 403);
    assert.deepEqual(await (await send('GET', '/api/project')).json(), before);
  });

  test('the events stream connects and says which workspace is open', async () => {
    const controller = new AbortController();
    const res = await fetch(`${base}/api/events`, { signal: controller.signal });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'text/event-stream');
    const reader = res.body.getReader();
    let text = '';
    while (!text.includes(': connected')) text += new TextDecoder().decode((await reader.read()).value);
    controller.abort();
    assert.match(text, /^retry: 1000\n: connected\n\n/);
  });

  test('/mcp initializes with the package version and runs a tool', async () => {
    const init = await send('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'test' } } });
    assert.equal(init.status, 200);
    assert.equal(init.headers.get('connection'), 'close');
    const { result } = await init.json();
    assert.equal(result.serverInfo.version, packageVersion());
    const list = await (await send('POST', '/mcp', { jsonrpc: '2.0', id: 2, method: 'tools/list' })).json();
    assert.equal(list.result.tools.length, TOOLS.length);
    const call = await (await send('POST', '/mcp', { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'flipbook_overview', arguments: {} } })).json();
    assert.equal(call.id, 3);
    assert.notEqual(call.result.isError, true);
    assert.ok(call.result.content.some((c) => c.type === 'text' && c.text.length > 0));
    assert.equal((await send('GET', '/mcp')).status, 405);
  });

  test('load problems come from its own compiler', async () => {
    const problem = await send('GET', '/api/load-problem?url=/x.tsx');
    assert.equal(problem.status, 400);
  });

  test('a design page is rewritten to the view page, and anything else is passed on', async () => {
    assert.equal((await send('GET', '/view/component/Chip?w=400')).status, 404);
    assert.deepEqual(seen, ['/preview/view.html?w=400']);
    assert.equal(await (await send('GET', '/src/main.tsx')).text(), 'passed on');
    assert.equal((await send('GET', '/api/nothing-here')).status, 404);
  });
});
