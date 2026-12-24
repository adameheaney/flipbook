import { FLIPBOOK_DIR } from './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const html = fs.readFileSync(path.join(FLIPBOOK_DIR, 'index.html'), 'utf8');
const script = html.match(/<script id="st-recover">([\s\S]*?)<\/script>/)?.[1];

function page(answers, { drawn = 0, store = new Map() } = {}) {
  const timers = [];
  const state = { reloads: 0, fetched: [] };
  let listener = null;
  const window = {
    addEventListener: (type, fn, capture) => {
      if (type === 'error' && capture) listener = fn;
    },
    location: { reload: () => state.reloads++ },
  };
  const context = {
    window,
    fetch: (url) => {
      state.fetched.push(url);
      return answers.shift() ? Promise.resolve({ ok: true }) : Promise.reject(new TypeError('Failed to fetch'));
    },
    setTimeout: (fn) => timers.push(fn),
    document: { getElementById: (id) => (id === 'root' ? { childElementCount: drawn } : null) },
    sessionStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
  };
  vm.runInNewContext(script, context);
  const settle = () => new Promise((r) => setImmediate(r));
  return {
    state,
    fail: async (el) => {
      listener({ target: el });
      await settle();
    },
    tick: async () => {
      const due = timers.splice(0);
      for (const fn of due) fn();
      await settle();
    },
  };
}

const MAIN = { tagName: 'SCRIPT', src: 'http://127.0.0.1:5199/src/main.tsx' };

describe('the app page after a server restart', () => {
  test('index.html carries the recovery script before the app loads', () => {
    assert.ok(script, 'index.html has <script id="st-recover">');
    assert.ok(html.indexOf('st-recover') < html.indexOf('/src/flipbook/main.tsx'));
    assert.doesNotMatch(html.match(/<script id="st-recover">/)[0], /type="module"/);
  });

  test('a script that could not load because the server was down reloads the page once the server answers', async () => {
    const p = page([false, false, false, true]);
    await p.fail(MAIN);
    await p.fail({ tagName: 'SCRIPT', src: 'http://127.0.0.1:5199/@vite/client' });
    assert.equal(p.state.reloads, 0);
    await p.tick();
    assert.equal(p.state.reloads, 0);
    await p.tick();
    assert.equal(p.state.reloads, 1);
  });

  test('a script that failed while the server was down but answers by the time it is asked reloads a blank page once', async () => {
    const store = new Map();
    const p = page([true], { store });
    await p.fail(MAIN);
    assert.equal(p.state.reloads, 0);
    await p.tick();
    assert.equal(p.state.reloads, 1);
    assert.equal(p.state.fetched.length, 1);
    const again = page([true], { store });
    await again.fail(MAIN);
    await again.tick();
    assert.equal(again.state.reloads, 0, 'a page that is still broken right after that reload is left alone');
  });

  test('a page the app already drew is not reloaded', async () => {
    const p = page([true], { drawn: 1 });
    await p.fail(MAIN);
    await p.tick();
    assert.equal(p.state.reloads, 0);
  });

  test('an image or a script with no address that fails is left alone', async () => {
    const p = page([false]);
    await p.fail({ tagName: 'IMG', src: 'http://127.0.0.1:5199/a.png' });
    await p.fail({ tagName: 'SCRIPT', src: '' });
    assert.equal(p.state.fetched.length, 0);
  });
});

describe('the ResizeObserver loop message kept out of the dev console', () => {
  test('the script in index.html stops that exact message before later listeners, and nothing else', () => {
    const code = /<script id="st-quiet-ro">([\s\S]*?)<\/script>/.exec(html)[1];
    assert.ok(html.indexOf('st-quiet-ro') < html.indexOf('type="module"'));
    const win = new EventTarget();
    new Function('window', code)(win);
    const seen = [];
    win.addEventListener('error', (e) => seen.push(e.message));
    const fire = (message) => {
      const e = new Event('error', { cancelable: true });
      e.message = message;
      win.dispatchEvent(e);
      return e.defaultPrevented;
    };
    assert.equal(fire('ResizeObserver loop completed with undelivered notifications.'), true);
    assert.equal(fire('ResizeObserver loop completed with undelivered notifications'), true);
    assert.equal(fire('ResizeObserver loop limit exceeded'), false);
    assert.equal(fire('TypeError: x is undefined'), false);
    assert.deepEqual(seen, ['ResizeObserver loop limit exceeded', 'TypeError: x is undefined']);
  });
});
