import './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICES, deviceWidth, nearestDevice } from '../src/devices.ts';
import { SCREENS, drawnWidth, screenOf } from '../server/screens.js';

describe('the devices on the canvas', () => {
  test('a width kept from before maps to the nearest device', () => {
    assert.equal(nearestDevice(1280), 1440);
    assert.equal(nearestDevice('1280'), 1440);
    assert.equal(nearestDevice(390), 390);
    assert.equal(nearestDevice(768), 768);
    assert.equal(nearestDevice(500), 390);
    assert.equal(nearestDevice(2560), 1920);
    assert.equal(nearestDevice(1680), 1920, 'a tie goes to the wider device');
    for (const bad of [0, -5, NaN, '', 'wide', null, undefined]) assert.equal(nearestDevice(bad), null);
  });
});

test('a shell or scene gets one screen of height for the width it is drawn at', async () => {
  const { screenHeight } = await import('../src/devices.ts');
  assert.equal(screenHeight(390), 844);
  assert.equal(screenHeight(768), 1024);
  assert.equal(screenHeight(1440), 900);
  assert.equal(screenHeight(1920), 1080);
  assert.equal(screenHeight(1280), 800, 'between devices, the nearest kind of screen sets the shape');
  assert.equal(screenHeight(0), 900, 'before layout, the default device');
});

test('the server and the app agree on the screens a design can be made for', () => {
  assert.deepEqual(SCREENS, Object.fromEntries(DEVICES.map((d) => [d.id, d.width])));
  assert.equal(deviceWidth('phone'), 390);
  assert.equal(deviceWidth('watch'), 1440);
  assert.equal(deviceWidth(undefined), 1440);
  assert.equal(screenOf({ size: 'tablet' }), 'tablet');
  for (const spec of [null, {}, { size: 'watch' }, { size: 'toString' }, { size: 390 }]) assert.equal(screenOf(spec), undefined);
  assert.equal(drawnWidth(true, 'phone'), 390);
  assert.equal(drawnWidth(true, undefined), 1440);
  assert.equal(drawnWidth(false, undefined), 1180);
});
