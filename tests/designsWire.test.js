import test from 'node:test';
import assert from 'node:assert/strict';
import { appOrigin, designsOrigin } from '../src/designs/address.ts';
import { packOverride, plainValue, readCrash, readExtent, readFailure, readMeasured, readPointed, readTracked, unpackOverride } from '../src/designs/wire.ts';

test('designs and the app have two addresses, in a browser and in the desktop app', () => {
  for (const [from, app, designs] of [
    [{ protocol: 'http:', port: '5199' }, 'http://127.0.0.1:5199', 'http://localhost:5199'],
    [{ protocol: 'flipbook:', port: '' }, 'flipbook://localhost', 'flipbook://designs'],
  ]) {
    assert.equal(appOrigin(from), app);
    assert.equal(designsOrigin(from), designs);
  }
});

test('a prop that reports crosses as its name, and comes back with a plain value', () => {
  const packed = packOverride({ size: 'sm', onOpenChange: () => {} });
  assert.deepEqual(packed, { values: { size: 'sm' }, reports: ['onOpenChange'] });
  structuredClone(packed);
  const heard = [];
  const back = unpackOverride(packed, (name, value) => heard.push([name, value]));
  assert.equal(back.size, 'sm');
  back.onOpenChange(true, 'more');
  back.onOpenChange({ target: {}, nativeEvent: () => {} });
  assert.deepEqual(heard, [['onOpenChange', true], ['onOpenChange', {}]]);
  assert.equal(packOverride(undefined), undefined);
  assert.equal(unpackOverride(undefined, () => {}), undefined);
  assert.equal(plainValue(null), null);
});

test('what a design sends is read as plain text and sane numbers', () => {
  assert.equal(readFailure('x'), null);
  assert.deepEqual(readFailure({ headline: 'a'.repeat(900), where: {}, details: 5, lost: 'yes', more: 1 }), { headline: 'a'.repeat(500), where: '', details: '', check: '' });
  for (const raw of [null, 'x', 4]) assert.equal(readCrash(raw), null);
  assert.deepEqual(readCrash({ example: {}, said: 'a'.repeat(9000), more: 1 }), { example: '', said: 'a'.repeat(2000) });
  assert.deepEqual(readCrash({ example: 'empty', said: '' }), { example: 'empty', said: '' });
  assert.deepEqual(readExtent(null), { draw: 0, view: { w: 0, h: 0 }, down: 0, flow: null, all: null, whole: false, used: false });
  assert.deepEqual(readExtent({ draw: 2, view: { w: 300, h: '9' }, flow: { left: -1e9, top: NaN, right: '4', bottom: 12 }, whole: 1, used: true }), { draw: 2, view: { w: 300, h: 0 }, down: 0, flow: { left: -100000, top: 0, right: 0, bottom: 12 }, all: null, whole: false, used: true });
  assert.equal(readMeasured({ paper: 'rgb(1, 2, 3)' }).paper, 'rgb(1, 2, 3)');
  assert.equal(readMeasured({ paper: 'url(https://example.com)' }).paper, '');
  assert.equal(readMeasured({ w: Infinity }).w, 0);
  assert.deepEqual(readMeasured({ reacts: ['active', 'x', 'hover', 'hover'] }).reacts, ['hover', 'active']);
  assert.deepEqual(readMeasured({ reacts: 'hover' }).reacts, []);
});

test('an element someone pointed at is read as clipped text, or not at all', () => {
  const rect = { left: 1, top: 2, right: 3, bottom: 4 };
  for (const raw of [undefined, null, 'x', 4, [], {}, { spot: { path: 'p', tag: 'p' } }, { spot: null, rect }, { spot: { path: {}, tag: 'p' }, rect }, { spot: { path: 'p', tag: ['p'] }, rect }]) assert.equal(readPointed(raw), null);
  const long = 'a'.repeat(5000);
  const { spot, view } = readPointed({ spot: { path: long, tag: long, text: long, classes: long, part: long, label: long, html: long, shell: 'yes', more: long }, rect, view: { w: NaN, h: 1e12 } });
  assert.deepEqual(Object.fromEntries(Object.entries(spot).map(([k, v]) => [k, v.length ?? v])), { path: 600, tag: 40, text: 160, classes: 200, part: 80, label: 120, html: 600, shell: false });
  assert.deepEqual(view, { w: 0, h: 100000 });
  const odd = readPointed({ spot: { path: 'p', tag: 'p', text: { toString: () => 'x' }, classes: 5, html: null, shell: true }, rect: { left: -1e9, top: Infinity, right: '4', bottom: 12 } });
  assert.deepEqual(odd, { spot: { path: 'p', tag: 'p', text: '', classes: '', part: '', label: '', html: '', shell: true }, rect: { left: -100000, top: 0, right: 0, bottom: 12 }, view: { w: 0, h: 0 } });
});

test('where elements are is read as at most fifty places, one for each key', () => {
  for (const raw of [undefined, null, 'x', { places: 'x' }, { places: { length: 3 } }]) assert.deepEqual(readTracked(raw), { places: [], view: { w: 0, h: 0 } });
  const rect = { left: 0, top: 0, right: 9, bottom: NaN };
  assert.deepEqual(readTracked({ places: [null, 4, { key: 7, rect }, { key: '__proto__', rect }, { key: 'a', rect: null }, { key: 'a', rect }, { key: 'b', rect: 'x' }], view: { w: 300, h: 200 } }), {
    places: [{ key: '__proto__', rect: { left: 0, top: 0, right: 9, bottom: 0 } }, { key: 'a', rect: null }, { key: 'b', rect: null }],
    view: { w: 300, h: 200 },
  });
  assert.equal({}.rect, undefined);
  assert.equal(readTracked({ places: Array.from({ length: 900 }, (_, i) => ({ key: `k${i}`, rect })) }).places.length, 50);
});
