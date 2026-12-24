import { resetRoot } from './setup.js';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createFlipbook } from '../server/handlers.js';
import * as S from '../server/store.js';

describe('the address designs run on', () => {
  let server;
  let flipbook;
  let port;
  const ask = (host, path, { method = 'GET', headers = {}, body } = {}) =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path, method, headers: { host: `${host}:${port}`, ...headers } }, (res) => {
        let text = '';
        res.on('data', (d) => (text += d)).on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
      });
      req.on('error', reject);
      req.end(body);
    });
  const design = { 'sec-fetch-site': 'same-origin' };
  const PAGE = { 'sec-fetch-dest': 'document', accept: 'text/html' };

  before(async () => {
    resetRoot();
    flipbook = createFlipbook();
    server = http.createServer((req, res) => flipbook.handle(req, res));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = server.address().port;
  });
  after(() => {
    flipbook.close();
    server.close();
  });

  test('a design reads what it takes to draw, and nothing else', async () => {
    assert.equal((await ask('localhost', '/api/tokens.css', { headers: design })).status, 200);
    for (const path of ['/api/project', '/api/runs', '/api/folders', '/api/agents', '/api/events', '/api/board', '/api/versions', '/api/help/activity']) assert.equal((await ask('localhost', path, { headers: design })).status, 403, path);
    assert.equal((await ask('localhost', '/api/project')).status, 403, 'also when a browser says nothing about where it came from');
    assert.equal((await ask('127.0.0.1', '/api/project', { headers: design })).status, 200, 'the app still can');
  });

  test('a design changes nothing, whatever it says about itself', async () => {
    const body = JSON.stringify({ id: 'claude-code' });
    for (const path of ['/api/agents/disconnect', '/api/agents/link', '/api/workspace', '/api/checks', '/api/compiled', '/api/files']) {
      assert.equal((await ask('localhost', path, { method: 'POST', headers: { ...design, origin: `http://localhost:${port}`, 'content-type': 'application/json' }, body })).status, 403, path);
      assert.equal((await ask('localhost', path, { method: 'POST', headers: { 'content-type': 'application/json' }, body })).status, 403, path);
    }
    assert.equal((await ask('127.0.0.1', '/api/agents/disconnect', { method: 'POST', headers: { origin: `http://localhost:${port}`, 'content-type': 'application/json' }, body })).status, 403, 'nor from its address to the app\'s');
  });

  test('an agent may call either address, and a design neither', async () => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' });
    for (const host of ['localhost', '127.0.0.1']) {
      assert.equal((await ask(host, '/mcp', { method: 'POST', body })).status, 200, host);
      assert.equal((await ask(host, '/mcp', { method: 'POST', body, headers: { origin: `http://localhost:${port}` } })).status, 403, host);
    }
  });

  test('it hears which workspace is open, not where it is', async () => {
    const { text } = await ask('localhost', '/api/workspace', { headers: design });
    const { current, ...rest } = JSON.parse(text);
    assert.deepEqual(rest, {});
    assert.deepEqual(Object.keys(current).sort(), ['base', 'root']);
    assert.notEqual(current.root, S.getRoot());
  });

  test('every answer on the designs\' address keeps a design in, code, styles and refusals included', async () => {
    for (const dest of ['iframe', 'worker', 'serviceworker', 'document', 'empty']) for (const path of ['/frame', '/designs', '/api/tokens.css', '/api/project', '/nothing-here.js', '/view/components/Button', '/']) {
      const { headers } = await ask('localhost', path, { headers: { 'sec-fetch-dest': dest, 'sec-fetch-site': 'same-origin' } });
      const policy = headers['content-security-policy'] ?? '';
      assert.match(policy, /connect-src 'self' data: blob:(?:;|$)/, `${path} as ${dest}`);
      assert.match(policy, /frame-src 'self' data: blob:(?:;|$)/, `${path} as ${dest}`);
    }
  });

  test('no page may show the app in a frame', async () => {
    for (const dest of ['document', 'iframe', 'embed', 'object']) for (const path of ['/', '/view/components/Button']) {
      const { headers } = await ask('127.0.0.1', path, { headers: { 'sec-fetch-dest': dest, 'sec-fetch-site': 'cross-site', accept: 'text/html' } });
      assert.match(headers['content-security-policy'] ?? '', /frame-ancestors 'none'/, `${path} as ${dest}`);
    }
  });

  test('a path cannot climb past the list, and nothing opens an editor', async () => {
    for (const path of ['/api/fonts/../versions?kind=tokens', '/api/fonts/%2e%2e/versions?kind=tokens', '/api/fonts/..%2fversions', '/api/fonts/..%5Cversions', '/__open-in-editor?file=package.json', '/__OPEN-IN-EDITOR', '/__open%2din-editor']) assert.equal((await ask('localhost', path, { headers: design })).status, 403, path);
  });

  test('a person who opens the designs\' address gets the app, and only the app may show designs', async () => {
    const moved = await ask('localhost', '/view/components/Button?theme=dark', { headers: PAGE });
    assert.equal(moved.status, 302);
    assert.equal(moved.headers.location, `http://127.0.0.1:${port}/view/components/Button?theme=dark`);
    const frame = await ask('localhost', '/frame', { headers: { 'sec-fetch-dest': 'iframe' } });
    assert.equal(frame.status, 200);
    const policy = frame.headers['content-security-policy'];
    assert.match(policy, new RegExp(`frame-ancestors 'self' http://127\\.0\\.0\\.1:${port}`));
    assert.match(policy, /connect-src 'self' data: blob:(?:;|$)/);
    assert.match(policy, /form-action 'none'/);
    for (const path of ['/frame', '/designs', '/preview/designs.html']) assert.equal((await ask('127.0.0.1', path)).status, 404, path);
  });
});
