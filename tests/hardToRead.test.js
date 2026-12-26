import { FLIPBOOK_DIR, put, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import { hardToRead as said, health } from '../server/overview.js';
import { specimenContrast } from '../server/checks/tokenContrast.js';
import { worstOf } from '../server/contrastPairs.js';
import { fixFor, matchAccent } from '../src/flipbook/tokens/colors.ts';
import { darkNote, hardIn, hardRows, hardTokens, worseThan } from '../src/flipbook/tokens/contrast.ts';
import { setValue } from '../src/flipbook/tokens/edits.ts';
import { nearestOn } from '../src/contrastFix.ts';

const SAMPLE = JSON.parse(fs.readFileSync(path.join(FLIPBOOK_DIR, 'server', 'sample', 'tokens.json'), 'utf8'));
const color = (p, mode, value) => ({ path: `color.${p}`, type: 'color', mode, value });
const flatOf = (raw) => S.flattenTokens(raw);
const changed = (raw, ...drafts) => drafts.reduce(setValue, raw);
const of = (flat, p) => flat.find((t) => t.path === `color.${p}`);
const leafs = (o) => ({ color: Object.fromEntries(Object.entries(o).map(([k, v]) => {
  const [light, dark] = [v].flat();
  return [k, { $value: light, $type: 'color', ...(dark ? { $extensions: { mode: { dark } } } : {}) }];
})) });

function solves(raw, note) {
  const flat = flatOf(raw);
  const before = hardIn(flat);
  let offered = 0;
  for (const { fg, mode } of before) {
    const fix = fixFor(flat, fg, mode);
    if (!fix) continue;
    offered++;
    const after = hardIn(flatOf(changed(raw, ...fix.drafts)));
    const name = `${note}: ${fg} in ${mode}`;
    assert.deepEqual(after.filter((p) => p.fg === fg && p.mode === mode), [], name);
    for (const m of ['light', 'dark']) assert.deepEqual(worseThan(before.filter((p) => p.mode === m), after.filter((p) => p.mode === m)), [], name);
  }
  return offered;
}

const PALE = changed(SAMPLE, color('accent', 'light', '#e5e7eb'), color('on-accent', 'light', '#ffffff'));

describe('a fix for text that is hard to read', () => {
  test('a pale accent with a dark hover and pressed: no one text color is offered, one match solves it', () => {
    const flat = flatOf(PALE);
    assert.equal(hardIn(flat).find((p) => p.fg === 'color.on-accent').fix, '');
    const fix = fixFor(flat, 'color.on-accent', 'light');
    assert.equal(fix.use, undefined);
    assert.equal(fix.what, 'hover, pressed and text');
    assert.equal(fix.to, 'color.accent');
    const next = flatOf(changed(PALE, ...fix.drafts));
    assert.deepEqual(hardIn(next), []);
    assert.equal(of(next, 'accent').value, '#e5e7eb');
    for (const p of ['accent', 'accent-hover', 'accent-pressed', 'on-accent']) assert.equal(of(next, p).dark, of(flat, p).dark, `${p} in dark`);
    assert.equal(new Set(['accent', 'accent-hover', 'accent-pressed'].map((p) => of(next, p).value)).size, 3);
  });

  test('a suggested color reads on every fill it is checked on', () => {
    const raw = leafs({ 'on-accent': '#888888', accent: '#ffffff', 'accent-hover': '#dddddd', 'accent-pressed': '#bbbbbb' });
    const fix = fixFor(flatOf(raw), 'color.on-accent', 'light');
    assert.ok(fix.use);
    assert.equal(fix.drafts.length, 1);
    assert.deepEqual(hardIn(flatOf(changed(raw, ...fix.drafts))), []);
  });

  test('text on surfaces that disagree gets no offer', () => {
    const raw = leafs({ text: '#111111', bg: '#ffffff', surface: '#111111' });
    assert.equal(fixFor(flatOf(raw), 'color.text', 'light'), null);
  });

  test('a gray between black and white is found when neither of them reads', () => {
    const { value, ratio } = nearestOn([255, 255, 255], [[255, 255, 255], [0, 0, 0]]);
    assert.match(value, /^#7[0-9a-f]{5}$/);
    assert.ok(ratio >= 4.5);
  });

  test('text on a see-through fill is checked on the page and in a card, and the fix reads on both', () => {
    const raw = leafs({ bg: '#ffffff', surface: '#d8d8d8', 'success-soft': '#00a04020', 'success-text': '#4fae72' });
    const flat = flatOf(raw);
    const hard = hardIn(flat);
    assert.deepEqual(hard.map((p) => p.under).sort(), ['', 'color.surface']);
    assert.deepEqual(worstOf(hard).map((p) => p.under), ['color.surface']);
    assert.equal(worseThan([], hard).length, 1);
    assert.equal(worseThan(hard.filter((p) => !p.under), hard).length, 1, 'a new failure in the card is not hidden by the one on the page');
    const next = flatOf(changed(raw, ...fixFor(flat, 'color.success-text', 'light').drafts));
    assert.deepEqual(hardIn(next), []);
    assert.deepEqual(specimenContrast([], next).findings.filter((f) => f.fg === 'color.success-text'), []);
  });

  test('a light fix keeps dark as it is when dark would stop reading', () => {
    const raw = leafs({ 'on-accent': '#ffffff', accent: ['#e5e7eb', '#1d4ed8'] });
    const fix = fixFor(flatOf(raw), 'color.on-accent', 'light');
    const next = flatOf(changed(raw, ...fix.drafts));
    assert.deepEqual(hardIn(next), []);
    assert.equal(of(next, 'on-accent').dark, '#ffffff');
  });

  test('the delete button is matched too', () => {
    const fix = fixFor(flatOf(leafs({ 'on-danger': '#ffffff', danger: '#fee2e2', 'danger-hover': '#7f1d1d' })), 'color.on-danger', 'light');
    assert.equal(fix.what, 'hover and text');
    assert.equal(fix.to, 'color.danger');
  });

  test('no offer leaves or makes a failing pair, over many palettes, light and dark', () => {
    const accents = ['#e5e7eb', '#2563eb', '#ffcc00', '#777777', '#7a7a7a', '#000000', '#ffffff', '#00ff00', '#ff0000', '#4d4d4d', '#dcdcdc', '#f97316', '#0f172a'];
    const inks = ['#ffffff', '#111111', '#888888', '#2563eb'];
    let offered = 0;
    for (const mode of ['light', 'dark']) {
      for (const accent of accents) {
        for (const ink of inks) {
          const raw = changed(SAMPLE, color('accent', mode, accent), color('on-accent', mode, ink));
          const flat = flatOf(raw);
          if (hardIn(flat).some((p) => p.fg === 'color.on-accent')) assert.ok(fixFor(flat, 'color.on-accent', mode), `${accent} with ${ink} in ${mode}`);
          offered += solves(raw, `${accent} with ${ink} in ${mode}`);
          offered += solves(leafs({ accent, 'accent-hover': '#1d4ed8', 'accent-pressed': '#1e40af', 'on-accent': ink, link: '{color.accent-hover}', surface: '#ffffff' }), `${accent} with ${ink} alone`);
        }
        offered += solves(changed(SAMPLE, color('text', mode, accent)), `text ${accent} in ${mode}`);
        offered += solves(changed(SAMPLE, color('text-muted', mode, accent)), `muted ${accent} in ${mode}`);
        offered += solves(changed(SAMPLE, color('danger', mode, accent)), `danger ${accent} in ${mode}`);
        offered += solves(changed(SAMPLE, color('surface', mode, accent)), `surface ${accent} in ${mode}`);
      }
    }
    assert.ok(offered > 200, String(offered));
  });

  test('matching after a new accent takes pressed along, reads, and then has nothing left to do', () => {
    const was = of(flatOf(SAMPLE), 'accent');
    for (const accent of ['#e5e7eb', '#ffcc00', '#777777', '#000000', '#ffffff', '#00ff00', '#303030', '#7c3aed']) {
      const raw = changed(SAMPLE, color('accent', 'light', accent));
      const match = matchAccent(flatOf(raw), 'color.accent', was);
      assert.match(match.what, /pressed/, accent);
      const next = flatOf(changed(raw, ...match.drafts));
      assert.deepEqual(hardIn(next).filter((p) => p.fg === 'color.on-accent'), [], accent);
      assert.equal(matchAccent(next, 'color.accent', was), null, accent);
    }
  });
});

describe('where it says so', () => {
  beforeEach(() => resetRoot());

  test('the sample raises no warning', () => {
    const flat = flatOf(SAMPLE);
    assert.deepEqual(hardIn(flat), []);
    assert.deepEqual(hardRows(flat), []);
    assert.equal(hardTokens(flat).size, 0);
    put('tokens.json', SAMPLE);
    assert.equal(said().count, 0);
    assert.doesNotMatch(health([]).summary ?? '', /hard to read/);
  });

  test('the list has one row per text color, and both sides are marked', () => {
    const flat = flatOf(PALE);
    assert.deepEqual(hardRows(flat), [{ path: 'color.on-accent', title: 'On accent', note: 'In light, on Accent' }]);
    assert.deepEqual([...hardTokens(flat)].sort(), ['color.accent', 'color.on-accent']);
    const both = flatOf(changed(PALE, color('accent-hover', 'light', '#eeeeee'), color('accent', 'dark', '#111111')));
    assert.deepEqual(hardRows(both).map((r) => r.note), ['On Accent and Accent hover']);
    assert.equal(hardRows(flatOf(changed(SAMPLE, color('text', 'light', '#ffffff'))))[0].note, 'In light, on Page and 2 more');
  });

  test('the agent hears it, with the pairs, and the same ones as the app', () => {
    put('tokens.json', PALE);
    const h = health([]);
    assert.match(h.summary, /1 color pair is hard to read/);
    assert.ok(h.hardToRead.startsWith('color.on-accent on color.accent is 1.2 to 1 in light. Text needs 4.5 to 1. Not measured'), h.hardToRead);
    const raw = changed(PALE, ...['text', 'text-muted', 'link', 'danger-text'].map((p) => color(p, 'dark', '#333333')));
    put('tokens.json', raw);
    assert.equal(said().count, hardIn(flatOf(raw)).length);
    assert.match(said().line, /; and \d+ more\. Text needs/);
  });

  test('a color the server cannot read is named as not measured, never passed over', () => {
    for (const value of ['gray', 'lab(60% 0 0)', 'color(srgb 0.5 0.5 0.5)', 'color-mix(in oklab, red, blue)']) {
      put('tokens.json', leafs({ text: value, bg: '#ffffff' }));
      assert.deepEqual(said(), { count: 0, line: 'Not measured, because Flipbook cannot read a color here: color.text on color.bg.' }, value);
      assert.doesNotMatch(health([]).summary ?? '', /color pair/);
    }
    put('tokens.json', leafs({ text: '#111111', bg: '#ffffff' }));
    assert.equal(said(), null);
  });

  test('tokens that do not parse, or are not there, say nothing about reading', () => {
    put('tokens.json', '{ not json');
    assert.equal(said(), null);
    put('tokens.json', {});
    assert.equal(said(), null);
  });
});

test('choosing a theme says so when nothing has a dark value', () => {
  assert.match(darkNote(flatOf(leafs({ bg: '#fff', text: '#111' }))), /no dark colors yet/);
  assert.equal(darkNote(flatOf(leafs({ bg: ['#fff', '#111'], text: '#111' }))), '');
  assert.match(darkNote([]), /no tokens/);
});
