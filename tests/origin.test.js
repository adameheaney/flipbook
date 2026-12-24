import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromFlipbook, refuseCrossSite, refuseForeign } from '../server/origin.js';

test('a request from another site may not change anything', () => {
  const req = (headers, method = 'POST') => ({ method, headers: { host: '127.0.0.1:5199', ...headers } });
  assert.equal(fromFlipbook(req({ origin: 'http://127.0.0.1:5199' })), true);
  assert.equal(fromFlipbook(req({ origin: 'https://example.com' })), false);
  assert.equal(fromFlipbook(req({ origin: 'null' })), false);
  assert.equal(fromFlipbook(req({ 'sec-fetch-site': 'cross-site' })), false);
  assert.equal(fromFlipbook(req({ 'sec-fetch-site': 'same-origin' })), true);
  assert.equal(fromFlipbook(req({})), true, 'a tool without a browser sends neither header');
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(t) { this.body = t; } };
  assert.equal(refuseForeign(req({ origin: 'https://example.com' }), res), true);
  assert.equal(res.statusCode, 403);
  assert.equal(refuseForeign(req({ origin: 'https://example.com' }, 'GET'), { setHeader() {}, end() {} }), false, 'reading is left to the browser');
});

test('a page on another site cannot make Flipbook compile a design by reading why it failed', () => {
  const res = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(t) { this.body = t; } });
  const req = (site) => ({ method: 'GET', headers: { host: '127.0.0.1:5199', ...(site ? { 'sec-fetch-site': site } : {}) } });
  for (const site of ['cross-site', 'same-site']) {
    const r = res();
    assert.equal(refuseCrossSite(req(site), r), true, site);
    assert.equal(r.statusCode, 403);
  }
  for (const site of ['same-origin', 'none', '']) assert.equal(refuseCrossSite(req(site), res()), false, site || 'no header');
});
