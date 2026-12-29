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

test('light is wherever dark is not, and other themes stay out', () => {
  const css = copy(':root { --bg: gray } :root:not(.dark) { --bg: white } [data-theme="cupcake"] { --bg: pink } .pill { background: var(--bg) } html:not(.dark) .pill { color: black } .pill { &:not(:where(.dark, .dark *)) { top: 1px } } .light .pill { left: 1px }');
  assert.ok(!css.includes('pink') && !css.includes('data-theme="light"') && !css.includes('.dark'), css);
  assert.match(css, /:where\(:where\(html\):not\(\[data-theme="dark"\]\)\) [^{]*\{ --bg: white/);
  for (const what of ['color: black', 'top: 1px', 'left: 1px']) assert.match(css, new RegExp(`:where\\(html\\):not\\(\\[data-theme="dark"\\]\\) [^{}]*\\{ ${what}`));
});

test('a value of its own beats the page’s, in dark too', () => {
  const css = copy('.dark { --bg: black } .pill { --bg: red; background: var(--bg) }');
  assert.match(css, /:where\(\[data-theme="dark"\]\) :where\([^{]*\{ --bg: black/);
});

test('setting a name that became a token sets the token', () => {
  const css = copy('.pill { color: var(--brand) } .pill-big { --brand: blue }', { names: new Map([['--brand', '--color-accent']]) });
  assert.match(css, /--color-accent: blue/);
  assert.ok(!css.includes('--brand'));
});

test('page elements in front of a selector keep their weight', () => {
  assert.match(copy('body .pill { color: red } .pill { color: blue }'), /body \.pill \{ color: red/);
  assert.match(copy('html.dark > body .pill { color: red }'), /\[data-theme="dark"\] \.pill \{ color: red/);
});

test('a component styled by its slots brings those, and one styled by element name says so', () => {
  const slots = portableCss(['[data-slot="x"] { color: red } [data-slot="y"] { color: blue }'], { code: 'export const X = () => <b data-slot="x" />;' });
  assert.match(slots.css, /\[data-slot="x"\] \{\s*color: red/);
  assert.ok(!slots.css.includes('blue'));
  const plain = portableCss(['b { color: red }'], { code: 'export const X = () => <b />;' });
  assert.deepEqual([plain.css, plain.byName], ['', true]);
});
