import { TMP } from './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

const ORIGIN = 'http://localhost:1';

async function client() {
  const bundle = await rolldown({ input: 'src/designs/client.ts' });
  const file = path.join(TMP, 'client.mjs');
  await bundle.write({ file, format: 'esm' });
  await bundle.close();
  return import(pathToFileURL(file).href);
}

test('a design that never stops holds the previews up once, however often it is shown', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const sent = [];
  let opened = 0;
  const contentWindow = { postMessage: (message) => sent.push(message) };
  const element = () => ({ style: {}, dataset: {}, isConnected: false, name: 'design-1', setAttribute() {}, addEventListener() {}, removeEventListener() {}, contentWindow, set src(_at) { opened++; } });
  const page = new EventTarget();
  Object.assign(globalThis, {
    window: page,
    location: new URL('http://127.0.0.1:1/'),
    document: { createElement: element, querySelectorAll: () => [], body: { append() {} }, hidden: false },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  });
  Object.assign(page, { location: globalThis.location, innerWidth: 100, innerHeight: 100 });
  const { mountDesign, drawEndlessAgain } = await client();
  const { designsOrigin } = await import('../src/designs/address.ts');
  const hear = (data) => page.dispatchEvent(Object.assign(new Event('message'), { source: contentWindow, origin: designsOrigin(), data }));
  const failed = [];
  const show = (dir) => mountDesign(element(), { dir, name: dir, onSize() {}, onFail: (f) => failed.push(`${dir}: ${f.check}`) });
  const mounts = () => sent.splice(0).filter((m) => m.t === 'mount').map((m) => m.opts.dir);
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  const first = show('runs/1/a');
  hear({ t: 'ready' });
  const { id } = sent.find((m) => m.t === 'mount');
  hear({ t: 'drawing', id, on: true });
  for (let i = 0; i < 4; i++) t.mock.timers.tick(5000);
  assert.deepEqual(failed.splice(0), ['runs/1/a: The design never stops working']);
  assert.equal(opened, 2, 'the previews start again');
  hear({ t: 'ready' });
  sent.length = 0;

  first.destroy();
  show('runs/1/a');
  show('runs/1/b');
  await settle();
  assert.deepEqual(mounts(), ['runs/1/b'], 'shown again, it is not drawn again');
  assert.deepEqual(failed.splice(0), ['runs/1/a: The design never stops working']);

  drawEndlessAgain('runs/1/a');
  show('runs/1/a');
  const sentId = sent.findLast((m) => m.t === 'mount').id;
  assert.deepEqual(mounts(), ['runs/1/a'], 'Try again draws it');

  hear({ t: 'drawing', id: sentId, on: true });
  for (let i = 0; i < 4; i++) t.mock.timers.tick(5000);
  hear({ t: 'ready' });
  sent.length = 0;
  const changed = (file) => page.dispatchEvent(Object.assign(new Event('studio:compiled'), { detail: [file] }));
  changed('C:/w/runs/1/b/Other.tsx');
  show('runs/1/a');
  assert.deepEqual(mounts(), [], 'a change to another design does not');
  changed('C:/w/runs/1/a/Loop.tsx');
  sent.length = 0;
  show('runs/1/a');
  assert.deepEqual(mounts(), ['runs/1/a'], 'a change to its own files does');
});
