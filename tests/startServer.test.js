import { TMP, resetRoot } from './setup.js';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createFlipbook } from '../server/handlers.js';
import { importMapTag } from '../server/compile/sharedModules.js';
import { flipbookApp, withImportMap, listen, hasBuild } from '../scripts/start.mjs';

const DIST = path.join(TMP, 'dist');
const APP = '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <title>Flipbook</title>\n    <script type="module" crossorigin src="/assets/main-abc123.js"></script>\n  </head>\n  <body><div id="root"></div></body>\n</html>\n';
const VIEW = '<!doctype html>\n<html>\n  <head>\n    <script type="module" crossorigin src="/assets/view-def456.js"></script>\n  </head>\n  <body><iframe id="frame" title="Design"></iframe></body>\n</html>\n';

function fakeDist() {
  const put = (rel, text) => {
    const file = path.join(DIST, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  put('index.html', APP);
  put('preview/view.html', VIEW);
  put('assets/main-abc123.js', 'console.log("app");\n');
  put('assets/main-abc123.css', 'body{margin:0}\n');
  put('inspiration/airbnb.webp', 'webp');
}

describe('the production server', () => {
  let server;
  let flipbook;
  let base;

  before(async () => {
    resetRoot();
    fakeDist();
    flipbook = createFlipbook();
    server = http.createServer(flipbookApp({ dist: DIST, flipbook }));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    flipbook.listening(server.address());
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    flipbook.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  });

  const get = (url, init = {}) => fetch(`${base}${url}`, init);
  const raw = (url, headers) =>
    new Promise((resolve, reject) => {
      const req = http.request(`${base}${url}`, { headers }, (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode, body }));
      });
      req.on('error', reject);
      req.end();
    });

  test('the app page gets the import map before its first module script, and is never cached', async () => {
    const res = await get('/');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(res.headers.get('cache-control'), 'no-cache');
    const html = await res.text();
    const map = html.indexOf(importMapTag());
    assert.ok(map > html.indexOf('<head>'));
    assert.ok(map < html.indexOf('type="module"'));
    assert.equal(html.split('type="importmap"').length, 2);
  });

  test('an app address with no file falls back to the app page', async () => {
    for (const url of ['/foundations/tokens', '/workspace/components/Button', '/settings?tab=agent']) {
      const res = await get(url);
      assert.equal(res.status, 200, url);
      const html = await res.text();
      assert.ok(html.includes('<div id="root">'), url);
      assert.ok(html.includes(importMapTag()), url);
    }
  });

  test('a design view address serves the view page, as the dev server does', async () => {
    for (const url of ['/view/components/Button?theme=dark', '/view/pages/Home', '/preview/view.html']) {
      const res = await get(url);
      assert.equal(res.status, 200, url);
      assert.equal(res.headers.get('cache-control'), 'no-cache');
      const html = await res.text();
      assert.ok(html.includes('id="frame"'), url);
      assert.ok(html.indexOf(importMapTag()) < html.indexOf('type="module"'), url);
    }
  });

  test('hashed assets are cached for a year; other files are revalidated', async () => {
    const js = await get('/assets/main-abc123.js');
    assert.equal(js.status, 200);
    assert.equal(js.headers.get('content-type'), 'text/javascript; charset=utf-8');
    assert.equal(js.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.equal(await js.text(), 'console.log("app");\n');
    const css = await get('/assets/main-abc123.css');
    assert.equal(css.headers.get('content-type'), 'text/css; charset=utf-8');
    const pic = await get('/inspiration/airbnb.webp');
    assert.equal(pic.status, 200);
    assert.equal(pic.headers.get('content-type'), 'image/webp');
    assert.equal(pic.headers.get('cache-control'), 'no-cache');
    const head = await get('/assets/main-abc123.js', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-length'), String('console.log("app");\n'.length));
  });

  test('a file the browser already has is not sent again until it changes', async () => {
    const file = path.join(DIST, 'inspiration/kept.webp');
    fs.writeFileSync(file, 'first');
    const first = await get('/inspiration/kept.webp');
    const etag = first.headers.get('etag');
    assert.ok(etag);
    assert.equal(await first.text(), 'first');
    const again = await get('/inspiration/kept.webp', { headers: { 'If-None-Match': etag } });
    assert.equal(again.status, 304);
    assert.equal(again.headers.get('etag'), etag);
    assert.equal(await again.text(), '');
    fs.writeFileSync(file, 'other');
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
    const changed = await get('/inspiration/kept.webp', { headers: { 'If-None-Match': etag } });
    assert.equal(changed.status, 200);
    assert.equal(await changed.text(), 'other');
    assert.notEqual(changed.headers.get('etag'), etag);
  });

  test('a missing asset is a 404, not the app page', async () => {
    for (const url of ['/assets/main-gone.js', '/favicon.ico', '/inspiration/nope.webp', '/__c/nope/x.js', '/api']) {
      const res = await get(url);
      assert.equal(res.status, 404, url);
      assert.ok(!(await res.text()).includes('<div id="root">'), url);
    }
  });

  test('nothing outside the build folder is served', async () => {
    for (const url of ['/..%2fpackage.json', '/assets/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/package.json', '/assets/%5c..%5cindex.html']) {
      const res = await raw(url);
      assert.equal(res.status, 404, url);
      assert.ok(!res.body.includes('"name": "flipbook"'), url);
    }
  });

  test('the API, the shared modules and MCP reach Flipbook', async () => {
    const project = await get('/api/project');
    assert.equal(project.status, 200);
    assert.equal(project.headers.get('content-type'), 'application/json');
    assert.ok('tokens' in (await project.json()));
    const react = await get('/__shared/react.js');
    assert.equal(react.status, 200);
    assert.match(await react.text(), /window\.__flipbookShared\["react"\]/);
    const mcp = await get('/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) });
    assert.equal(mcp.status, 200);
    assert.deepEqual((await mcp.json()).result, {});
  });

  test('a request for another host, or a change sent from another page, is refused', async () => {
    for (const url of ['/', '/assets/main-abc123.js', '/api/project']) {
      const res = await raw(url, { Host: 'studio.example.com' });
      assert.equal(res.status, 403, url);
      assert.ok(!res.body.includes('<div id="root">'), url);
    }
    const foreign = await get('/api/product', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://example.com' }, body: JSON.stringify({ text: 'x' }) });
    assert.equal(foreign.status, 403);
    const crossSite = await get('/__shared/react.js', { headers: { 'Sec-Fetch-Site': 'cross-site' } });
    assert.equal(crossSite.status, 403);
  });

  test('a method other than GET or HEAD for a page is not found', async () => {
    const res = await get('/foundations', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' });
    assert.equal(res.status, 404);
  });
});

describe('starting up', () => {
  test('the import map goes right after the head tag, or first when there is none', () => {
    assert.equal(withImportMap('<html><head lang="en"><title>x</title></head></html>', '<M>'), '<html><head lang="en">\n    <M><title>x</title></head></html>');
    assert.equal(withImportMap('<p>x</p>', '<M>'), '<M>\n<p>x</p>');
    assert.ok(!withImportMap('<header></header>', '<M>').startsWith('<header>'));
  });

  test('a taken port moves to the next free one, unless the port is strict', async () => {
    const holder = http.createServer();
    await new Promise((r) => holder.listen(0, '127.0.0.1', r));
    const taken = holder.address().port;
    const moved = http.createServer();
    const busy = [];
    try {
      const port = await listen(moved, { port: taken, onBusy: (p) => busy.push(p) });
      assert.ok(port > taken);
      assert.equal(busy[0], taken);
      const strict = http.createServer();
      await assert.rejects(listen(strict, { port: taken, strict: true }), { code: 'EADDRINUSE' });
    } finally {
      await new Promise((r) => moved.close(r));
      await new Promise((r) => holder.close(r));
    }
  });

  test('a build is found only when its app page exists', () => {
    const empty = path.join(TMP, 'no-build');
    fs.mkdirSync(empty, { recursive: true });
    assert.equal(hasBuild(empty), false);
    assert.equal(hasBuild(path.join(TMP, 'dist')), true);
  });
});
