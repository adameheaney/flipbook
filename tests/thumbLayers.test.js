import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstLayer, layerFails, layerWaits, layersOf, nextLayers } from '../src/flipbook/flip/layers.ts';

const at = 'components/Chip';
const drew = (l, version) => layerWaits(l, at, version, false);

test('a thumbnail keeps its last picture until the next version is drawn', () => {
  let l = drew(firstLayer(at, 'v1'), 'v1');
  assert.deepEqual(layersOf(l), ['v1']);
  l = nextLayers(l, at, 'v2');
  assert.equal(l.shown, 'v1');
  assert.deepEqual(layersOf(l), ['v1', 'v2']);
  l = drew(l, 'v2');
  assert.equal(l.shown, 'v2');
  assert.deepEqual(layersOf(l), ['v2']);
});

test('a drawing under way finishes however often the version changes, then the newest is drawn', () => {
  let l = firstLayer(at, 'v1');
  for (const v of ['v2', 'v3', 'v4']) l = nextLayers(l, at, v);
  assert.deepEqual(layersOf(l), ['v1']);
  l = drew(l, 'v1');
  assert.deepEqual(layersOf(l), ['v1', 'v4']);
  l = nextLayers(l, at, 'v5');
  assert.deepEqual(layersOf(l), ['v1', 'v4']);
  l = drew(l, 'v4');
  assert.deepEqual(layersOf(l), ['v4', 'v5']);
  assert.deepEqual(layersOf(drew(l, 'v5')), ['v5']);
});

test('a version that fails gives way to a newer one', () => {
  const l = nextLayers(firstLayer(at, 'v1'), at, 'v2');
  assert.deepEqual(layersOf(layerFails(l, at, 'v1')), ['v2']);
  const last = firstLayer(at, 'v1');
  assert.equal(layerFails(last, at, 'v1'), last);
});

test('another design or paper starts over, and late news of the old one is ignored', () => {
  const l = nextLayers(drew(firstLayer(at, 'v1'), 'v1'), 'components/Menu', 'v1');
  assert.equal(l.shown, '');
  assert.equal(layerWaits(l, at, 'v1', false), l);
  assert.equal(layerFails(l, at, 'v1'), l);
});

test('a picture that has to be drawn again shows the loading lines', () => {
  const l = drew(firstLayer(at, 'v1'), 'v1');
  assert.equal(layerWaits(l, at, 'v1', true).shown, '');
  assert.equal(nextLayers(l, at, 'v1'), l);
});
