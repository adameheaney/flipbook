import './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { colorWord, plainFailure, plainProblem, PLAIN_RULES, underRule } from '../src/plainWords.ts';
import { plainToken, sharedChanges, whatChanged, whyLook } from '../src/flipbook/whatChanged.ts';
import { whyFailed } from '../src/flipbook/flip/failures.ts';
import { describeLoadFailure } from '../src/preview/loadProblem.ts';
import { FLIPBOOK_DIR } from './setup.js';
import { RENDER_RULES } from '../server/checks/lint.js';

const CODE = /[<>{}`$]|--|@|\bpx\b|\.tsx|\.css|import |Flipbook wrote/;

const PROBLEMS = [
  ['render-error', '"Full" could not render: items is not defined', '“Full” can’t be shown: something in its code goes wrong.'],
  ['render-error', 'It could not render in any example or state. "Full" could not render: x is not a function', 'This design can’t be shown: something in its code goes wrong.'],
  ['render-error', 'Flipbook could not draw it to check it, 3 times in a row. Open it in Flipbook to see what fails, or write it again.', 'Flipbook tried to check this design, but could not draw it.'],
  ['blank', 'Nothing is drawn in any example or state: the demo most likely leaves out the data', 'This design comes out empty: nothing shows.'],
  ['blank', '"No songs" draws nothing: give this example the data it needs', '“No songs” comes out empty: nothing shows.'],
  ['overflow', '"Full" runs 24px past its frame (it starts at div.ds-row)', '“Full” is too wide for its space, so part of it sticks out.'],
  ['overflow', 'Default runs 24px past its frame (it starts at div.ds-row)', 'This design is too wide for its space, so part of it sticks out.'],
  ['overflow', '"Full" runs 24px past a frame 390px wide (it starts at div.ds-row): it does not wrap, truncate or shrink', '“Full” is too wide for a phone, so part of it sticks out.'],
  ['overflow', 'With long text, "Full" runs 24px past a frame 300px wide (it starts at p): the text does not wrap or truncate', 'With longer text, “Full” is too wide for a narrow space, so part of it sticks out.'],
  ['overflow', 'In "Full" in a narrow frame, "Tuesday evening" is squeezed into a column 40px wide, about a word to a line: let what sits beside it', '“Tuesday evening” is squeezed so tight in “Full” in a narrow space that only about one word fits on a line.'],
  ['overlap', 'In "Default", the "Save" button is covered by the "Close" button', 'The “Close” button covers the “Save” button, so it is hard to press.'],
  ['overlap', 'In "Full", a link is covered by something that reaches out of "Empty"', 'Something else covers a link in “Full”, so it is hard to press.'],
  ['clipped', 'In "Full", the selected item "Week 9" is out of view inside a container that scrolls or clips: bring it into view', '“Week 9” is the chosen one in “Full”, but it is out of sight.'],
  ['clipped', 'In "Full", content is cut off at the edge of its container with nothing to show there is more ("Bach Magnificat" is cut or hidden): let it wrap', '“Bach Magnificat” is cut off at the edge in “Full”, and nothing shows that there is more.'],
  ['truncation', 'In "Full" in a frame 390px wide, "Community choir" is cut to "Co": fewer than three characters can be read. Give it room', '“Community choir” is cut so short in “Full” on a phone that you can’t read it.'],
  ['truncation', 'In "Full", "Monday" is cut by an ellipsis although there is room to show it whole: let it take', '“Monday” is cut short with “…” in “Full”, though there is room for all of it.'],
  ['overlap', 'The "Save" button is covered by the "Close" button (and 2 more like it)', 'The “Close” button covers the “Save” button, so it is hard to press. The same happens 2 more times.'],
  ['overlap', 'In "Full", a select is covered by a menuitem', 'A menu choice covers a list in “Full”, so it is hard to press.'],
  ['clipped', 'The selected item "Week 9" is out of view inside a container that scrolls or clips', '“Week 9” is the chosen one, but it is out of sight.'],
  ['truncation', '"Monday" is cut by an ellipsis although there is room to show it whole', '“Monday” is cut short with “…”, though there is room for all of it.'],
  ['overflow', 'It runs 24px past its frame (and 1 more like it)', 'This design is too wide for its space, so part of it sticks out. The same happens once more.'],
  ['small-target', 'The "Close" button is 16 by 16px', 'The “Close” button is so small that it is hard to press.'],
  ['render-error', "A part of the design failed, and the app's own error handling hides it or shows an error screen in its place: x", 'A part of this design can’t be shown: something in its code goes wrong.'],
  ['render-error', '"Full" could not render', '“Full” can’t be shown: something in its code goes wrong.'],
  ['contrast', 'The icon of the "Close" button is 2.0:1 on its background, needs 3:1', 'The icon of the “Close” button is hard to see: its color is too close to the color behind it.'],
  ['unknown-part', '@ds/FAQList/FAQList does not export Row, so this cannot render. It exports FAQList', 'This design can’t be shown: it uses a piece that your FAQ list does not have.'],
  ['rule:own', 'Use the big type here: font-size: 12px', 'This goes against one of your rules: Use the big type here: font-size: 12px'],
  ['contrast', 'Text "Week 9" is 2.1:1 on its background, needs 4.5:1', '“Week 9” is hard to see: its color is too close to the color behind it.'],
  ['does-not-compile', 'it does not compile: Expected ">" but found "}" (line 12)', 'This design can’t be shown: there is a mistake in its code.'],
  ['missing-package', 'the package "recharts" is not installed, so this cannot render: add it', 'This design can’t be shown: it needs “recharts”, which is not installed.'],
  ['missing-package', '"fs" is a Node.js module, which a browser does not have, so this cannot render.', 'This design can’t be shown: it uses something that does not work in a browser.'],
  ['missing-app-file', '"@app/src/x" is not a file of the connected app, so this cannot render.', 'This design can’t be shown: it uses a file that is not in your app.'],
  ['missing-app-file', '"@app/src/x" needs a connected app, and this workspace has none', 'This design can’t be shown: it uses a part of an app, and no app is connected.'],
  ['unknown-icon', 'lucide-react has no icon named MusicSheet, so this cannot render', 'This design can’t be shown: it uses an icon that does not exist, “Music Sheet”.'],
  ['unknown-part', '@ds/ChoirCard/ChoirCard does not export Stub, so this cannot render. It exports ChoirCard', 'This design can’t be shown: it uses a piece that your Choir card does not have.'],
  ['unknown-choice', 'Banner has no tone "danger", so it may not render or look as meant. Its spec.json lists: info, success', 'Your Banner is asked for “danger”, a choice it does not have, so it may look wrong.'],
  ['unknown-component', 'There is no approved component ChoirCard to import from "@ds/ChoirCard", so this cannot render', 'This design can’t be shown: it uses “Choir card”, which you have not approved.'],
  ['unknown-token', '--color-brand is not a defined token: did you mean --color-accent?', 'A color used here, “brand”, is not one of yours, so part of this may look wrong.'],
  ['hand-built-control', 'This draws its own <button> while the workspace has an approved Button. Import it with import { Button } from "@ds/Button/Button" and use it', 'A button here is drawn by hand instead of using your Button.'],
  ['hand-built-control', 'This draws its own <input> (3 times) while the workspace has an approved TextField. Import it with import', '3 fields here are drawn by hand instead of using your Text field.'],
  ['rule-pattern-slow', 'The check pattern of the rule "Nothing pale" took too long to run, so the rule was not checked.', 'Your rule “Nothing pale” could not be checked.'],
  ['rule:pale', 'Breaks the rule "Nothing pale": color: #ccc', 'This goes against your rule “Nothing pale”.'],
];

describe('one plain sentence for every problem', () => {
  for (const [rule, text, plain] of PROBLEMS) test(plain, () => assert.equal(plainProblem({ rule, text }), plain));

  test('every kind of problem in the code has one, without code in it', () => {
    const files = ['server', 'src'].flatMap((d) => fs.readdirSync(path.join(FLIPBOOK_DIR, d), { recursive: true }).map((f) => path.join(FLIPBOOK_DIR, d, String(f)))).filter((f) => /\.(js|ts|tsx)$/.test(f) && !/directions|plainWords/.test(f));
    const ids = new Set(files.flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/\b(?:rule: |plain\()'([a-z]+(?:-[a-z]+)+|contrast)'/g)].map((m) => m[1])));
    for (const id of RENDER_RULES) ids.add(id);
    assert.ok(ids.size > 20, `only ${ids.size}`);
    assert.deepEqual([...ids].filter((id) => !PLAIN_RULES.includes(id)), []);
    for (const rule of PLAIN_RULES) assert.doesNotMatch(plainProblem({ rule, text: 'something nobody has seen <b> --x' }), CODE, rule);
  });

  test('a problem of a kind it does not know keeps its own words', () => assert.equal(plainProblem({ rule: 'new', text: 'As it is' }), 'As it is'));

  test('why a design cannot be drawn', () => {
    const say = (message, more = {}) => plainFailure(whyFailed(describeLoadFailure('Home', message, { message, ...more })));
    assert.equal(say('x', { missing: ['ChoirCard'] }), 'It uses Choir Card, which you have not approved yet.');
    assert.equal(say('The package "recharts" of x is not installed.'), 'It needs “recharts”, which is not installed.');
    assert.equal(say('Failed to resolve import "./x" from "y"'), 'It uses a file that is not there.');
    assert.equal(say('Unexpected }'), 'There is a mistake in its code.');
    assert.equal(plainFailure(whyFailed(describeLoadFailure('Home', 'items is not defined', null))), 'Something in its code goes wrong.');
  });

  test('tokens that do not work', () => {
    assert.equal(plainToken({ code: 'alias-missing', severity: 'warn', path: 'color.bg', mode: 'dark', text: '' }), '“Page” follows a token that is not there in dark mode, so it has no value.');
    assert.equal(plainToken({ code: 'shape', severity: 'error', text: '' }), 'Flipbook can’t read your tokens file.');
  });
});

describe('problems under one of your rules', () => {
  test('each says what is wrong, a missing state too, and only a pattern of the rule gets the general line', () => {
    const cutShort = (name) => ({ rule: 'truncation', text: `In "Full" in a frame 390px wide, "${name}" is cut to "Co": fewer than three characters can be read. Give it room` });
    const states = { rule: 'page-states', text: 'It shows no loading, empty, error state' };
    const pattern = (text) => ({ rule: 'rule:own', text: `Breaks the rule "Own": ${text}` });
    assert.deepEqual(underRule([cutShort('Alto'), cutShort('Bass'), states]).map((x) => x.say), [
      '“Alto” is cut so short in “Full” on a phone that you can’t read it.',
      '“Bass” is cut so short in “Full” on a phone that you can’t read it.',
      'No example shows how this looks while it loads, when it is empty or when something goes wrong.',
    ]);
    assert.equal(underRule([{ ...states, text: 'It shows no empty state' }])[0].say, 'No example shows how this looks when it is empty.');
    assert.deepEqual(underRule([pattern('200ms'), pattern('300ms')]).map((x) => x.say), ['This design goes against it in more than one way.']);
    assert.deepEqual(underRule([pattern('200ms')]).map((x) => x.say), ['This design goes against it.']);
  });
});

describe('what changed under an approved design', () => {
  const token = (id, was, now, more = {}) => ({ type: 'token', id, was, now, text: `Token --${id} changed`, ...more });
  const green = [token('color-accent', '#b3160c', '#14551b'), token('color-accent-hover', '#8f1009', '#0e4013'), token('color-focus', '#b3160c', '#14551b')];
  const lines = (stale) => whatChanged(stale).map((c) => c.line);

  test('a color, by its job and in words, once for what follows it', () => {
    assert.deepEqual(lines(green), ['The main color changed from red to dark green.']);
    const [one] = whatChanged(green);
    assert.deepEqual([one.was, one.now, one.exact.length], ['#b3160c', '#14551b', 3]);
    assert.deepEqual(lines([token('color-text', '#111111', '#222222')]), ['The text color changed from black to dark gray.']);
    assert.deepEqual(lines([token('color-accent', '#b3160c', '#c01a10')]), ['The main color changed to another red.']);
    assert.deepEqual(lines([token('color-accent', 'oklch(0.5 0.1 20)', '#c01a10')]), ['The main color changed.']);
    assert.deepEqual(lines([token('color-accent', '#ffffff', '#b3160c', { dark: true })]), ['The main color changed in dark mode from white to red.']);
    assert.deepEqual(lines([token('color-accent', undefined, '#b3160c', { dark: true })]), ['The main color is different in dark mode now.']);
    assert.deepEqual(lines([{ type: 'token', id: 'color-brand', text: 'Token --color-brand was removed' }]), ['The brand color is gone, and this still uses it.']);
  });

  test('folds only what is the same change', () => {
    assert.deepEqual(lines([token('color-text', '#111111', '#222222'), token('color-text-muted', '#777777', '#cc0000')]), ['The text color changed from black to dark gray.', 'The “text muted” color changed from gray to red.']);
    assert.deepEqual(lines([green[0], token('color-accent', '#ffc0cb', '#2563eb', { dark: true })]), ['The main color changed from red to dark green.', 'The main color changed in dark mode from pink to blue.']);
    const extra = { stale: [green[0], token('color-accent-text', '#b3160c', '#ffd84a')] };
    const shared = sharedChanges([{ stale: green }, extra]);
    assert.equal(whyLook(extra.stale, shared), 'The color of highlighted text changed from red to yellow');
    const others = [{ stale: [green[0]] }, { stale: [token('color-accent', '#c01a10', '#14551b')] }];
    assert.deepEqual(sharedChanges(others), []);
    const pair = (id) => ({ stale: [token(id, '#111111', '#222222')] });
    assert.deepEqual(sharedChanges([pair('color-text'), pair('color-border')]), []);
    assert.deepEqual(lines([green[0], token('color-accent-hover', '#8f1009', '#0e4013', { dark: true })]).length, 2);
    assert.equal(sharedChanges([pair('color-text'), pair('color-text'), { stale: [green[0]] }])[0].line, 'The text color changed from black to dark gray. That is 2 of these 3.');
    const framed = { stale: [{ type: 'shell', id: 'SiteShell', text: 'Now drawn in app shell SiteShell, not OldShell' }] };
    assert.equal(sharedChanges([framed, framed])[0].line, 'These have Site shell around them now, not Old shell.');
    const copied = (id) => ({ type: 'app', id, text: `The app's own ${id} changed, so the stand-in used here may look out of date` });
    assert.deepEqual(sharedChanges([{ stale: [copied('a'), copied('b')] }, { stale: [green[0]] }]), []);
  });

  test('a size, a component, a frame and the app', () => {
    assert.deepEqual(lines([token('control-radius', '4px', '12px')]), ['“Corner of controls” changed from 4px to 12px.']);
    assert.deepEqual(lines([token('font-family-sans', "'Inter', sans-serif", "'Anton', sans-serif")]), ['The main typeface changed.']);
    const part = (text) => ({ type: 'component', id: 'ChoirCard', text });
    assert.deepEqual(lines([part('Component ChoirCard changed, and this scene uses it')]), ['Your Choir card changed, and this looks different now.']);
    assert.deepEqual(lines([part('Component ChoirCard changed, and this scene may look different')]), ['Your Choir card changed, so this may look different.']);
    assert.deepEqual(lines([part('Component ChoirCard is gone, and this scene uses it')]), ['Your Choir card is gone, and this still uses it.']);
    assert.deepEqual(lines([{ type: 'shell', id: 'SiteShell', text: 'App shell SiteShell changed' }]), ['Site shell, the frame around this, changed.']);
    assert.deepEqual(lines([{ type: 'shell', id: 'SiteShell', text: 'No longer drawn in app shell SiteShell' }]), ['This no longer has Site shell around it.']);
    assert.deepEqual(lines([{ type: 'shell', id: 'SiteShell', text: 'Now drawn in app shell SiteShell, not OldShell' }]), ['This has Site shell around it now, not Old shell.']);
    assert.deepEqual(lines([{ type: 'app', id: 'src/x.tsx', text: "The app's own src/x.tsx changed since" }]), ['This part changed in your app since you approved this design.']);
  });

  test('is said once for all the designs it touches', () => {
    const items = [{ stale: green }, { stale: green.slice(0, 1) }, { stale: [...green, token('control-radius', '4px', '12px')] }];
    const shared = sharedChanges(items);
    assert.deepEqual(shared.map((c) => [c.line, c.count]), [['The main color changed from red to dark green.', 3]]);
    assert.deepEqual(items.map((i) => whyLook(i.stale, shared)), ['', '', '“Corner of controls” changed from 4px to 12px']);
    assert.equal(whyLook(items[2].stale), 'The main color changed from red to dark green, and 1 more change');
    assert.deepEqual(sharedChanges(items.slice(0, 1)), []);
  });

  test('colors in words', () => {
    const words = { '#fff': 'white', '#000000': 'black', '#808080': 'gray', '#ffd84a': 'yellow', '#2563eb': 'blue', '#7c3aed': 'purple', '#7a4a1e': 'brown', '#14551b': 'dark green', '#fde2e2': 'pink', '#d2b48c': 'light brown', '#00000080': '', 'rgb(20, 160, 60)': 'green', '#0d9488': 'teal', 'var(--x)': '' };
    for (const [value, word] of Object.entries(words)) assert.equal(colorWord(value), word, value);
  });

  test('the common grays, blues, browns and oranges are called what people call them', () => {
    const words = {
      gray: ['#6b7280', '#4b5563', '#64748b', '#475569', '#9ca3af', '#94a3b8', '#71717a', '#78716c'],
      'dark gray': ['#374151', '#1f2937', '#111827', '#334155', '#1e293b', '#0f172a'],
      'light gray': ['#d1d5db', '#cbd5e1', '#e5e7eb', '#e2e8f0'],
      blue: ['#3b82f6', '#1d4ed8', '#5f7a99', '#1e3a8a'],
      'light blue': ['#dbeafe', '#e0f2fe'],
      'dark blue': ['#0a1a3f', '#172554'],
      orange: ['#c2410c', '#ea580c', '#f97316', '#fdba74'],
      brown: ['#8b4513', '#a0522d', '#92400e'],
      'dark brown': ['#3b2a1a'],
      'dark green': ['#14321f'],
    };
    for (const [word, values] of Object.entries(words)) for (const value of values) assert.equal(colorWord(value), word, value);
  });

  test('unrelated tokens that change between the same two colors are each counted', () => {
    const same = (id) => token(id, '#b3160c', '#14551b');
    assert.equal(whyLook([same('color-danger'), same('color-link')]), 'The danger color changed from red to dark green, and 1 more change');
    assert.equal(whyLook([same('color-accent'), same('color-focus'), same('color-accent-text')]), 'The main color changed from red to dark green');
    assert.equal(whatChanged([same('color-accent'), same('color-link')]).length, 2);
    assert.equal(whatChanged([same('color-accent'), same('button-bg')]).length, 2);
  });

  test('what follows the main color stays in its line: a brown shade of orange, and its dark values', () => {
    assert.deepEqual(lines([token('color-accent', '#2563eb', '#c2410c'), token('color-accent-hover', '#1d4ed8', '#9a3412')]), ['The main color changed from blue to orange.']);
    const both = ['color-accent', 'color-focus'].flatMap((id) => [token(id, '#b3160c', '#14551b'), token(id, '#f04438', '#3fbf5f', { dark: true })]);
    assert.deepEqual(lines(both), ['The main color changed from red to dark green.']);
    assert.equal(whatChanged([...both, token('color-link', '#f04438', '#3fbf5f', { dark: true })]).length, 2);
  });
});
