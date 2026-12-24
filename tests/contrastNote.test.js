import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { backgroundTrace, backdropOf, textContrast, contrastNote, hexOf, selectorOf, ratioText, withNote, capped, sourceLabel, controlName, NOTE_MAX } from '../src/checks/renderMath.ts';
import { ratioLine } from '../src/tokenShowcase.ts';

const CLEAR = [0, 0, 0, 0];
const SURFACE = [254, 254, 254, 1];
const PILL = [27, 27, 27, 1];
const TEXT = [27, 27, 27, 1];
const MUTED = [84, 84, 84, 1];
const FAINT = [103, 103, 103, 1];
const RAISED = [255, 255, 255, 1];

const cell = (fill) => {
  const num = { color: CLEAR };
  const content = { color: CLEAR };
  const button = { color: fill };
  const grid = { color: CLEAR };
  const panel = { color: RAISED };
  return { num, content, button, ancestors: [num, content, button, grid, panel] };
};

const measured = (color, fill) => {
  const { ancestors, button } = cell(fill);
  const trace = backgroundTrace(ancestors);
  const layers = trace.map((l) => l.color);
  return { trace, button, ratio: textContrast(color, 1, layers, [255, 255, 255]), back: backdropOf(layers, [255, 255, 255]) };
};

describe('a count badge in a pressed example cell', () => {
  test('the readings the agent saw match the pressed cell, whose fill is the pill color', () => {
    assert.equal(ratioText(measured(FAINT, PILL).ratio), '3.0');
    assert.equal(ratioText(measured(MUTED, PILL).ratio), '2.2');
    assert.equal(ratioText(measured(TEXT, PILL).ratio), '1.0');
  });
  test('the same text on the plain cell fill passes', () => {
    assert.ok(measured(TEXT, SURFACE).ratio > 15);
  });
  test('the background comes from the button, the first opaque layer', () => {
    const { trace, button } = measured(TEXT, PILL);
    assert.equal(trace.length, 1);
    assert.equal(trace[0].source, button);
  });
});

const PRESSED = { 'aria-pressed': 'true' };
const CELL_CLASSES = ['ds-button', 'ds-button--dark', 'ds-button--sm', 'ds-button--full', 'ds-playground-panel__pg-cell'];
const attrOf = (attrs) => (k) => attrs[k] ?? null;

describe('the contrast finding names the colors it compared and where the background came from', () => {
  test('text in the same color as its background says so, naming the pressed button by its own classes', () => {
    const { back } = measured(TEXT, PILL);
    const where = sourceLabel({ tag: 'BUTTON', classes: CELL_CLASSES, attr: attrOf(PRESSED), control: 'the "1 Primary action" button', holdsMeasured: true });
    assert.equal(where, 'button.ds-button--dark.ds-playground-panel__pg-cell[aria-pressed="true"]');
    assert.equal(contrastNote('text', TEXT, 1, back, [where], true), `text #1b1b1b on #1b1b1b from ${where}, the same color`);
  });
  test('a control that does not hold the text keeps its name', () => {
    assert.equal(sourceLabel({ tag: 'SPAN', classes: ['pill'], attr: () => null, control: 'the "Week" tab', holdsMeasured: false }), 'the "Week" tab (span.pill)');
  });
  test('see-through text and layers say their opacity and that the page shows through', () => {
    assert.equal(contrastNote('text', [0, 0, 0, 1], 0.5, [255, 255, 255], ['div.badge'], false), 'text #000000 at 50% opacity on #ffffff from div.badge over the page');
    assert.equal(contrastNote('text', [0, 0, 0, 1], 1, [200, 200, 200], ['span.dot', 'div.row'], true), 'text #000000 on #c8c8c8 from span.dot over div.row');
    assert.equal(contrastNote('icon', [0, 0, 0, 1], 1, [255, 255, 255], [], false), 'icon #000000 on #ffffff from the page');
  });
  test('a note never runs past its length', () => {
    const long = 'div.' + 'x'.repeat(70);
    const note = contrastNote('text', [0, 0, 0, 1], 0.5, [1, 2, 3], [long, long.replace('div', 'span')], true);
    assert.ok(note.length <= NOTE_MAX);
    assert.equal(note, `text #000000 at 50% opacity on #010203 from ${long} over the page`);
    assert.equal(contrastNote('text', [0, 0, 0, 1], 1, [1, 2, 3], ['div.' + 'x'.repeat(130)], true), 'text #000000 on #010203');
  });
  test('a translucent fill is blended into the color it names', () => {
    const half = [0, 0, 0, 0.5];
    const trace = backgroundTrace([{ color: CLEAR }, { color: half }, { color: RAISED }]);
    assert.deepEqual(trace.map((l) => l.color), [half, RAISED]);
    assert.equal(hexOf(backdropOf(trace.map((l) => l.color), [255, 255, 255])), '#808080');
  });
  test('a selector keeps at most three short plain classes and simple state values', () => {
    assert.equal(selectorOf('SPAN', [], () => null), 'span');
    assert.equal(selectorOf('DIV', ['md:flex', 'w-[3px]', 'a/b', 'card', 'x'.repeat(41)], attrOf({ 'data-state': '{"open":true}' })), 'div.card');
    assert.equal(selectorOf('DIV', ['a', 'b', 'c', 'd'], attrOf({ 'data-state': 'open', 'aria-expanded': 'false' })), 'div.a.b.c[data-state="open"]');
    assert.ok(selectorOf('DIV', Array.from({ length: 5 }, (_, i) => `c${i}-${'y'.repeat(36)}`), () => null).length <= 80);
  });
  test('a control is named with spaces between its texts', () => {
    assert.equal(controlName(null, ['1', 'Primary action']), '1 Primary action');
    assert.equal(controlName('Close', ['x']), 'Close');
  });
  test('the whole finding, with its note last and the more-like-it count, fits what the server keeps', () => {
    const where = sourceLabel({ tag: 'BUTTON', classes: CELL_CLASSES, attr: attrOf(PRESSED), holdsMeasured: true });
    const note = contrastNote('text', TEXT, 1, [27, 27, 27], [where], true);
    const q = '"' + 'w'.repeat(38) + '"';
    const main = `${q} in ${q} has 1.0:1 contrast against its background (it needs 4.5:1)`;
    const lines = capped([withNote(main, note), withNote(main, note), withNote(main, note), withNote(main, note), withNote(main, note)], 3);
    assert.ok(lines[2].endsWith('the same color (and 2 more like it)'));
    assert.ok(lines.every((l) => l.length <= 300));
    const off = (quote) => `${quote} in ${quote} is a disabled control's label at 1.9:1 against its background, but it tells the person something, so it needs 3:1: show it as a label or a badge, or give it a readable look`;
    assert.equal(withNote(off('"Save"'), note, '. Measured: '), `${off('"Save"')}. Measured: text #1b1b1b on #1b1b1b, the same color`);
    assert.equal(withNote(off(q), note, '. Measured: '), off(q));
    assert.ok(capped([off(q), off(q)], 1)[0].length <= 300);
    assert.equal(withNote('x'.repeat(230), note), `${'x'.repeat(230)}: text #1b1b1b on #1b1b1b, the same color`);
  });
  test('the token showcase line carries the same note', () => {
    assert.equal(ratioLine('"Saved"', '3.1', 4.5, false, 'text #777777 on #ffffff from the page'), 'Text "Saved" is 3.1:1 on its background, needs 4.5:1: text #777777 on #ffffff from the page');
  });
});
