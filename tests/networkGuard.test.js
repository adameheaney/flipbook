import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import vm from 'node:vm';
import { rolldown } from 'rolldown';
import { FLIPBOOK_DIR } from './setup.js';
import { calledByDesign } from '../src/preview/networkGuard.ts';

const line = (name, url) => `    at ${name} (${url}:10:5)`;
const guard = line('window.flipbookNetworkGuardFetch', 'http://localhost:5199/src/preview/networkGuard.ts');

test('a request whose nearest caller is a compiled design counts as the design\'s', () => {
  assert.equal(calledByDesign(['Error', guard, line('load', 'http://localhost:5199/__c/abc/pages/Orders/Orders.demo.js')].join('\n')), true);
});

test('Flipbook\'s own request is let through, even when a design\'s click started it', () => {
  assert.equal(calledByDesign(['Error', guard, line('request', 'http://localhost:5199/src/api.ts'), line('onClick', 'http://localhost:5199/__c/abc/pages/Orders/Orders.demo.js')].join('\n')), false);
});

test('a request with no caller, such as fetch handed to a timer or a promise, counts as a design\'s', () => {
  assert.equal(calledByDesign(['Error', guard].join('\n')), true);
});

test('minified, as it is released, the guard still stops a design and lets Flipbook through', async () => {
  const bundle = await rolldown({ input: path.join(FLIPBOOK_DIR, 'src/preview/networkGuard.ts'), logLevel: 'silent' });
  const { output } = await bundle.generate({ format: 'iife', name: 'Guard', minify: true });
  await bundle.close();
  const sent = [];
  class Xhr {
    open(method, url) { this.at = url; }
    send() { sent.push('xhr ' + this.at); }
  }
  class Source { constructor(url) { sent.push('source ' + url); } close() {} }
  class Socket { constructor(url) { sent.push('socket ' + url); } }
  const box = vm.createContext({ URL, Response, Promise, setTimeout, DOMException, encodeURIComponent, JSON, String, Object, XMLHttpRequest: Xhr, EventSource: Source, WebSocket: Socket, navigator: { sendBeacon: (url) => sent.push('beacon ' + url) }, fetch: (url) => (sent.push('fetch ' + url), Promise.resolve()) });
  vm.runInContext(`globalThis.window = globalThis; ${output[0].code}; Guard.guardNetwork(globalThis);`, box, { filename: 'http://localhost:5199/assets/index-abc.js' });
  const calls = "fetch('/api/x'); { const r = new XMLHttpRequest(); r.open('POST', '/api/x'); r.send(); } new EventSource('/api/x'); navigator.sendBeacon('/api/x'); try { new WebSocket('ws://x'); } catch {}";
  vm.runInContext(`(function design() { ${calls} })()`, box, { filename: 'http://localhost:5199/__c/abc/pages/Home/Home.demo.js' });
  assert.deepEqual(sent, ['source data:text/event-stream,']);
  vm.runInContext("Promise.resolve('/api/late').then(fetch)", box, { filename: 'http://localhost:5199/__c/abc/pages/Home/Home.demo.js' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sent.length, 1);
  vm.runInContext(`(function flipbook() { ${calls} })()`, box, { filename: 'http://localhost:5199/assets/index-abc.js' });
  assert.deepEqual(sent.slice(1), ['fetch /api/x', 'xhr /api/x', 'source /api/x', 'beacon /api/x', 'socket ws://x']);
});
