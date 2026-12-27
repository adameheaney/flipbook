import './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { shapeOf, alike, nearDuplicates, bagSimilarity, colorBucket, NEAR_DUPLICATE } from '../server/checks/variantShape.js';
import { readPlan, readAxes } from '../server/rounds/roundPlan.js';
import { nearestPassing } from '../src/contrastFix.ts';
import { toOklch } from '../src/colorMath.ts';
import { contrastRatio, parseColor } from '../src/checks/renderMath.ts';

const INK = [23, 23, 26];
const GRAY = [110, 110, 118];
const WHITE = [255, 255, 255, 1];
const DARK = [23, 23, 26, 1];
const ORANGE = [234, 108, 30, 1];

function stackedCard({ order = ['name', 'price', 'list', 'button'], surface = WHITE, ink = INK, button = DARK } = {}) {
  const nodes = [{ d: 0, t: 'article', x: 0, y: 0, w: 280, h: 320, bg: surface, br: 12, bd: 1 }];
  let y = 20;
  for (const part of order) {
    if (part === 'name') {
      nodes.push({ d: 1, t: 'h3', x: 20, y, w: 240, h: 20, fs: 14, fw: 600, c: ink, tx: 4 });
      y += 32;
    } else if (part === 'price') {
      nodes.push({ d: 1, t: 'p', x: 20, y, w: 240, h: 40, fs: 32, fw: 700, c: ink, tx: 3, num: true });
      y += 52;
    } else if (part === 'list') {
      nodes.push({ d: 1, t: 'ul', x: 20, y, w: 240, h: 84 });
      for (let i = 0; i < 3; i++) nodes.push({ d: 2, t: 'li', x: 20, y: y + i * 28, w: 240, h: 20, fs: 14, fw: 400, c: GRAY, tx: 22 });
      y += 96;
    } else {
      nodes.push({ d: 1, t: 'button', x: 20, y, w: 240, h: 36, fs: 14, fw: 600, c: [255, 255, 255], bg: button, tx: 11, ctl: true, br: 8 });
      y += 48;
    }
  }
  return nodes;
}

function rowCard() {
  return [
    { d: 0, t: 'article', x: 0, y: 0, w: 640, h: 96, bg: WHITE, br: 0, bd: 0, sh: true },
    { d: 1, t: 'div', x: 0, y: 0, w: 200, h: 96, bg: ORANGE },
    { d: 2, t: 'p', x: 16, y: 20, w: 168, h: 56, fs: 44, fw: 800, c: [255, 255, 255], tx: 3, num: true },
    { d: 1, t: 'h3', x: 220, y: 16, w: 200, h: 20, fs: 13, fw: 600, c: INK, tx: 4 },
    { d: 1, t: 'p', x: 220, y: 44, w: 200, h: 36, fs: 13, fw: 400, c: GRAY, tx: 70 },
    { d: 1, t: 'a', x: 520, y: 30, w: 100, h: 36, fs: 13, fw: 600, c: INK, tx: 11, ctl: true, br: 18, bd: 1 },
  ];
}

describe('the signature of a variant', () => {
  test('too little to judge gives none', () => {
    assert.equal(shapeOf([]), null);
    assert.equal(shapeOf([{ d: 0, t: 'div', x: 0, y: 0, w: 10, h: 10 }]), null);
    assert.equal(shapeOf(null), null);
  });
  test('reads the layout, the parts, the lead and the strongest fill of a stacked card', () => {
    const s = shapeOf(stackedCard());
    assert.equal(s.layout.flow, 'column');
    assert.equal(s.parts.value, 1);
    assert.equal(s.parts.list, 1);
    assert.equal(s.parts['button-filled'], 1);
    assert.equal(s.emphasis.lead, 'value');
    assert.equal(s.emphasis.fill, 'control');
    assert.ok(s.type.ratio > 2, 'the price is more than twice the body size');
    assert.ok(s.colors.n4 > 0.5, 'mostly white');
  });
  test('a row with a filled band reads as a row, with the fill on a band', () => {
    const s = shapeOf(rowCard());
    assert.equal(s.layout.flow, 'row');
    assert.equal(s.emphasis.fill, 'band');
    assert.ok(Object.keys(s.colors).some((k) => k.startsWith('h')), 'a color is among its dominant ones');
  });
  test('colors fall in buckets by lightness for neutrals and by hue for colors', () => {
    assert.equal(colorBucket([255, 255, 255]), 'n4');
    assert.equal(colorBucket([20, 20, 22]), 'n0');
    assert.equal(colorBucket([234, 108, 30])[0], 'h');
    assert.notEqual(colorBucket([234, 108, 30]), colorBucket([40, 90, 220]));
  });
});

describe('how alike two variants are', () => {
  test('the same card with the price moved under the list is a near duplicate', () => {
    const a = shapeOf(stackedCard());
    const b = shapeOf(stackedCard({ order: ['name', 'list', 'price', 'button'] }));
    const m = alike(a, b);
    assert.ok(m.score >= NEAR_DUPLICATE, `score ${m.score}`);
    assert.ok(m.same.includes('the same stacked layout'));
    assert.ok(m.same.includes('the same parts'));
    assert.ok(m.open.includes('layout') && m.open.includes('emphasis'));
  });
  test('a row with a filled band is a different design from the stacked card', () => {
    const m = alike(shapeOf(stackedCard()), shapeOf(rowCard()));
    assert.ok(m.score < NEAR_DUPLICATE - 0.15, `score ${m.score}`);
    assert.ok(m.by.layout < 0.5);
  });
  test('the same skeleton in other colors alone is still close, and says the colors differ', () => {
    const a = shapeOf(stackedCard());
    const b = shapeOf(stackedCard({ surface: DARK, ink: [245, 245, 245], button: ORANGE }));
    const m = alike(a, b);
    assert.ok(m.by.color < 0.5);
    assert.ok(!m.same.includes('the same colors'));
    assert.ok(m.by.layout > 0.9 && m.by.parts > 0.9);
  });
  test('a bag compared with itself is 1, with nothing in common 0', () => {
    assert.equal(bagSimilarity({ a: 2, b: 1 }, { a: 2, b: 1 }).toFixed(3), '1.000');
    assert.equal(bagSimilarity({ a: 1 }, { b: 1 }), 0);
    assert.equal(bagSimilarity({}, {}), 1);
  });
  test('of three, the later of each alike pair is named, against the one that stays', () => {
    const a = { id: 'a', shape: shapeOf(stackedCard()) };
    const b = { id: 'b', shape: shapeOf(stackedCard({ order: ['price', 'name', 'list', 'button'] })) };
    const c = { id: 'c', shape: shapeOf(rowCard()) };
    const out = nearDuplicates([a, b, c]);
    assert.deepEqual(out.map((d) => [d.id, d.like]), [['b', 'a']]);
    assert.deepEqual(nearDuplicates([a, c]), []);
    const b2 = { id: 'c', shape: shapeOf(stackedCard({ order: ['name', 'list', 'price', 'button'] })) };
    assert.deepEqual(nearDuplicates([a, b, b2]).map((d) => [d.id, d.like]), [['b', 'a'], ['c', 'a']]);
    assert.deepEqual(nearDuplicates([a, { id: 'b', shape: null }]), []);
  });
});

describe('the plan a round opens with', () => {
  const PLAN = `Three pricing cards that differ in kind.\n\nA: Quiet ledger: the price sits in a column of its own beside the features. Leads with: layout.\nB: Loud number. The price fills the top third on an accent band. Leads with: color role, type scale.\n- **C**: Compact row: one line per plan for a comparison table. Leads with: density\n`;
  test('reads each line: letter, name, idea, and the axis it leads with', () => {
    const plan = readPlan(PLAN);
    assert.deepEqual(plan.map((p) => p.id), ['a', 'b', 'c']);
    assert.equal(plan[0].name, 'Quiet ledger');
    assert.equal(plan[0].idea, 'The price sits in a column of its own beside the features.');
    assert.deepEqual(plan[0].axes, ['layout']);
    assert.equal(plan[1].name, 'Loud number');
    assert.deepEqual(plan[1].axes, ['color role', 'type scale']);
    assert.equal(plan[2].name, 'Compact row');
    assert.deepEqual(plan[2].axes, ['density']);
  });
  test('prose that starts with a letter is not a plan line, and letters come in order', () => {
    assert.deepEqual(readPlan('A different take on the card would be loud.\nB: Something. Leads with: layout.\n\n'), []);
    assert.deepEqual(readPlan('One variant, since this is a small change.\n'), []);
  });
  test('axes are read from the words people use for them', () => {
    assert.deepEqual(readAxes('Layout and density'), ['layout', 'density']);
    assert.deepEqual(readAxes('colour role'), ['color role']);
    assert.deepEqual(readAxes('typography, then shape'), ['type scale', 'shape language']);
    assert.deepEqual(readAxes('vibes'), []);
  });
});

describe('the nearest color that passes', () => {
  test('a green at about 3.4:1 on white is darkened just far enough, keeping its hue', () => {
    const green = '#2f9e62';
    const before = contrastRatio(parseColor(green), [255, 255, 255]);
    assert.ok(before > 3 && before < 4.5, `starts at ${before}`);
    const fix = nearestPassing(green, '#ffffff');
    assert.ok(fix.ratio >= 4.5 && fix.ratio < 4.75, `lands at ${fix.ratio}, just past the line`);
    const [, , h1] = toOklch(parseColor(green));
    const [, , h2] = toOklch(parseColor(fix.value));
    assert.ok(Math.abs(h1 - h2) < 0.12, 'the same hue');
    assert.match(fix.value, /^#[0-9a-f]{6}$/);
  });
  test('on a dark background it goes lighter', () => {
    const fix = nearestPassing('#555555', '#131314');
    assert.ok(fix.ratio >= 4.5);
    assert.ok(toOklch(parseColor(fix.value))[0] > toOklch([0x55, 0x55, 0x55])[0]);
  });
  test('a color that passes already, or one that cannot be read, gives nothing', () => {
    assert.equal(nearestPassing('#111111', '#ffffff'), null);
    assert.equal(nearestPassing('var(--x)', '#ffffff'), null);
    assert.equal(nearestPassing('rgba(0, 0, 0, 0.4)', '#ffffff'), null);
  });
});

test('advice reads every way a token can write a color', () => {
  const hex = nearestPassing('#999999', '#ffffff');
  assert.ok(hex);
  assert.ok(nearestPassing('oklch(0.68 0 0)', 'hsl(0 0% 100%)').ratio >= 4.5);
});
