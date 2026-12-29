import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portableCss } from '../server/systems/portableCss.js';

const marks = { light: { classes: ['light'], attributes: {} }, dark: { classes: ['dark'], attributes: { 'data-mode': 'night' } } };
const code = 'export const Pill = ({ big }: any) => <b className={`pill ${big ? "pill-big" : ""}`}><i>x</i></b>;';
const copy = (sheet, more = {}) => portableCss([sheet], { code, marks, names: new Map(), ...more }).css.replace(/\s+/g, ' ');

test('only the rules of its own classes come along', () => {
  const css = copy('.pill { color: red } .pill-big { color: blue } .card .pill { top: 0 } .card { color: green } @media print { .card { top: 1px } }');
  assert.match(css, /\.pill \{ color: red/);
  assert.match(css, /\.pill-big/);
  assert.ok(!css.includes('green') && !css.includes('print'));
});

test('a rule for every element reaches only the component', () => {
  const css = copy('* { box-sizing: border-box } .pill { top: 0 }');
  assert.match(css, /\*:where\([^{]*\.pill/);
});

test('the marks of the app’s dark theme become Flipbook’s', () => {
  const css = copy('.dark .pill { color: white } [data-mode="night"] .pill { top: 1px } html:not(.dark) .pill { left: 2px }');
  assert.equal(css.match(/\[data-theme="dark"\] ?\)? /g)?.length >= 2, true, css);
  assert.ok(!/\.dark|night/.test(css));
});

test('values the page sets come along when a rule needs them, and app names become tokens', () => {
  const css = copy(':root { --gap: 4px; --other: 9px; --brand: red } .pill { gap: var(--gap); color: var(--brand) }', { names: new Map([['--brand', '--color-accent']]) });
  assert.match(css, /--gap: 4px/);
  assert.ok(!css.includes('--other'));
  assert.match(css, /var\(--color-accent\)/);
});

test('unused animations are left out, and used ones kept', () => {
  const css = copy('@keyframes spin { to { rotate: 1turn } } @keyframes fade { to { opacity: 0 } } .pill { animation: spin 1s }');
  assert.match(css, /@keyframes spin/);
  assert.ok(!css.includes('fade'));
});

test('a kept rule weighs what it did, so the same rule still wins', () => {
  const css = copy(':is(.pill, #menu) { color: red } .pill.pill-big { color: blue }');
  assert.match(css, /#menu/);
});
