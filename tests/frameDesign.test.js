import test from 'node:test';
import assert from 'node:assert/strict';
import { factoryOf, runInFrame } from '../src/preview/frameDesign.ts';

const clock = (ahead) => ({ performance: { now: () => ahead }, requestAnimationFrame: (step) => step(ahead) });

test('a design tells the time by its own preview, so what it times starts when its preview does', () => {
  const code = 'let stepped; requestAnimationFrame((at) => { stepped = at; }); exports.now = performance.now(); exports.onWindow = window.performance.now(); exports.stepped = stepped;';
  for (const ahead of [12, 254_991]) {
    const { now, onWindow, stepped } = runInFrame(factoryOf(code, 'http://localhost/__c/clock.js'), clock(ahead), {});
    assert.deepEqual({ now, onWindow, stepped }, { now: ahead, onWindow: ahead, stepped: ahead });
  }
});
