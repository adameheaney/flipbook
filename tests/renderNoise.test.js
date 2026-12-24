import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { backgroundTrace, textContrast, contrastRatio, inlineTarget } from '../src/checks/renderMath.ts';

const WHITE = [255, 255, 255, 1];
const CLEAR = [0, 0, 0, 0];
const ACCENT = [37, 99, 235, 1];
const layersOf = (...args) => backgroundTrace(...args)?.map((l) => l.color) ?? null;

describe('the background behind text includes a positioned pill beside it', () => {
  test('white text over a sibling pill is measured against the pill, not the list', () => {
    const ancestors = [{ color: CLEAR }, { color: CLEAR }, { color: WHITE }];
    assert.deepEqual(layersOf(ancestors), [WHITE]);
    assert.equal(Math.round(textContrast(WHITE, 1, layersOf(ancestors), [255, 255, 255]) * 10) / 10, 1);
    const layers = layersOf(ancestors, [{ color: ACCENT, depth: 2 }]);
    assert.deepEqual(layers, [ACCENT]);
    assert.ok(Math.abs(textContrast(WHITE, 1, layers, [255, 255, 255]) - contrastRatio([255, 255, 255], ACCENT)) < 0.01);
  });
  test('the pill sits below the text\'s own closer backgrounds and above the shared parent', () => {
    const half = [0, 0, 0, 0.5];
    assert.deepEqual(layersOf([{ color: half }, { color: CLEAR }, { color: WHITE }], [{ color: ACCENT, depth: 2 }]), [half, ACCENT]);
    assert.deepEqual(layersOf([{ color: WHITE }, { color: CLEAR }], [{ color: ACCENT, depth: 1 }]), [WHITE], 'an opaque own background hides the pill');
  });
  test('a pill or an ancestor with an image cannot be read', () => {
    assert.equal(layersOf([{ color: CLEAR }, { color: WHITE }], [{ color: CLEAR, image: true, depth: 1 }]), null);
    assert.equal(layersOf([{ color: CLEAR, image: true }, { color: WHITE }]), null);
  });
});

describe('inline targets are exempt from the target size', () => {
  test('a link in a sentence and a spaced crumb in a trail are exempt', () => {
    assert.equal(inlineTarget({ tag: 'a', display: 'inline', textBeside: true, inTrail: false }), true);
    assert.equal(inlineTarget({ tag: 'a', display: 'inline-flex', textBeside: true, inTrail: false }), true);
    assert.equal(inlineTarget({ tag: 'a', display: 'flex', textBeside: false, inTrail: true, spaced: true }), true);
  });
  test('a link on its own, a block link and a button are not', () => {
    assert.equal(inlineTarget({ tag: 'a', display: 'inline', textBeside: false, inTrail: false }), false);
    assert.equal(inlineTarget({ tag: 'a', display: 'block', textBeside: true, inTrail: false }), false);
    assert.equal(inlineTarget({ tag: 'button', display: 'inline-flex', textBeside: true, inTrail: true }), false);
  });
});

describe('review fixes', () => {
  test('a crumb is exempt only when it is spaced as WCAG 2.5.8 asks', async () => {
    const { spacedEnough } = await import('../src/checks/renderMath.ts');
    const crumb = { left: 0, top: 0, right: 60, bottom: 20 };
    assert.equal(spacedEnough(crumb, [{ left: 90, top: 0, right: 150, bottom: 20 }]), true);
    assert.equal(spacedEnough({ left: 0, top: 0, right: 10, bottom: 10 }, [{ left: 14, top: 0, right: 24, bottom: 10 }]), false);
    assert.equal(spacedEnough({ left: 0, top: 0, right: 10, bottom: 10 }, [{ left: 12, top: 0, right: 60, bottom: 30 }]), false, 'its circle reaches a full-size target');
    assert.equal(inlineTarget({ tag: 'a', display: 'flex', textBeside: false, inTrail: true, spaced: false }), false);
    assert.equal(inlineTarget({ tag: 'a', display: 'flex', textBeside: false, inTrail: true, spaced: true }), true);
  });
});
