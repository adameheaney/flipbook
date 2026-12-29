import { put, resetRoot, ROOT, TMP } from './setup.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { createFlipbook } from '../server/handlers.js';
import { setHost } from '../server/host.js';
import { shareDesigns } from '../server/share/share.js';
import { sharePicture } from '../server/share/picture.js';
import { importedBy, usesMotion } from '../server/share/imports.js';
import { buildViewer, builtViewer, STILL_VIEWER_FILE, VIEWER_FILE } from '../server/share/viewer.js';
import { inlineFiles, lettersIn, neededFaces } from '../server/share/inline.js';
import { createSaved } from '../desktop/saved.js';
import { packedModules } from '../src/preview/packed.ts';
import { placeIn, shownState, stepIn, stepOf } from '../src/share/shareFile.ts';
import { nowCard } from '../src/flipbook/flip/cards.ts';
import { createCompiler, SHARED } from '../server/compile/compiler.js';
import { boardOf, linesOf, EDGE, WIDTH } from '../src/flipbook/flip/whichOne.ts';
import { canShare, choiceAsks, drawnChoices, fileAsk, fileName, lostLine, pictureAsk } from '../src/flipbook/flip/sharing.ts';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const DATA = `data:image/png;base64,${PNG.toString('base64')}`;
const PRIVATE = 'a private note to my agent';
let flipbook;

before(() => {
  resetRoot();
  put('tokens.ts', 'export const motionTokens = {};\n');
  put('components/Button/Button.tsx', "import './Button.css';\nimport logo from './logo.png';\nexport function Button({ label }: { label: string }) {\n  return <button className=\"ds-button\"><img src={logo} />{label}</button>;\n}\n");
  put('components/Button/Button.css', '.ds-button { background: url(./logo.png); }\n');
  put('components/Button/Button.demo.tsx', "import { Button } from './Button';\nexport default function Demo({ label = 'Go </script>' }) { return <Button label={label} />; }\n");
  put('components/Button/spec.json', { kind: 'component', name: 'Button', status: 'approved', description: PRIVATE, states: [{ id: 'default', label: 'Default' }] });
  fs.writeFileSync(path.join(ROOT, 'components/Button/logo.png'), PNG);
  put('pages/Home/Home.tsx', "import { Button } from '@ds/Button/Button';\nexport const Home = () => <main><Button label=\"Home\" /><img src=\"/gone.png\" /></main>;\n");
  put('pages/Home/Home.demo.tsx', "import { Home } from './Home';\nexport default Home;\n");
  put('pages/Home/spec.json', { kind: 'page', name: 'Home', status: 'approved', states: [{ id: 'default', label: 'Default' }] });
  flipbook = createFlipbook({ version: 't' });
});
after(() => flipbook.close());

const dataIn = (html) => JSON.parse(/<script type="application\/json" id="designs">(.*?)<\/script>/s.exec(html)[1]);
const drawn = (file, at) => renderToStaticMarkup(React.createElement(packedModules(file.modules, { react: React, 'react/jsx-runtime': jsxRuntime })(file.entries[`/${at}.demo.tsx`].url).default));
const put1 = (name, code, more = {}) => {
  put(`components/${name}/${name}.tsx`, code);
  put(`components/${name}/${name}.demo.tsx`, `import { ${name} } from './${name}';\nexport default () => <${name} />;\n`);
  put(`components/${name}/spec.json`, { kind: 'component', name, ...more });
  return { kind: 'component', name, tag: name };
};
const button = { kind: 'component', name: 'Button', tag: 'Now', label: 'What you have now' };

test('a shared file holds the whole design and says nothing about this computer', async () => {
  const { html, missing } = await shareDesigns({ title: 'Button </script><b>', designs: [button], theme: 'dark', width: 390 });
  const file = dataIn(html);
  assert.deepEqual(missing, []);
  assert.equal(html.match(/<\/script>/g).length, 2);
  assert.match(html, /connect-src 'none'/);
  assert.equal(file.title, 'Button </script><b>');
  assert.equal(file.theme, 'dark');
  assert.equal(file.width, 390);
  assert.ok(!html.includes(PRIVATE));
  for (const at of [ROOT, ROOT.replaceAll('\\', '/'), path.basename(path.dirname(ROOT))]) assert.ok(!JSON.stringify(file).includes(at), at);
  const entry = file.entries['/components/Button/Button.demo.tsx'];
  assert.ok(entry.styles[0].text.includes(DATA));
  const markup = drawn(file, 'components/Button/Button');
  assert.ok(markup.includes(`src="${DATA}"`));
  assert.match(markup, /Go &lt;\/script&gt;/);
});

test('designs in one file share their parts, and a picture that is not found is named', async () => {
  const { html, missing } = await shareDesigns({ title: 'Home', at: 9, designs: [{ kind: 'page', name: 'Home' }, button] });
  const file = dataIn(html);
  assert.deepEqual(missing, ['gone.png']);
  assert.equal(file.at, 1);
  assert.deepEqual(file.designs.map((d) => [d.dir, d.wide]), [['pages/Home', true], ['components/Button', false]]);
  assert.equal(Object.values(file.modules).filter((code) => code.includes('ds-button')).length, 1);
});

test('a design that is not there, or none at all, is refused', async () => {
  await assert.rejects(shareDesigns({ designs: [] }), { status: 400 });
  await assert.rejects(shareDesigns({ designs: [{ kind: 'component', name: '../secrets' }] }));
  await assert.rejects(shareDesigns({ designs: [{ kind: 'component', name: 'Nope' }] }), { status: 404 });
});

test('a broken design is not shared, and says why', async () => {
  put('components/Broken/Broken.demo.tsx', "import { Gone } from './Gone';\nexport default Gone;\n");
  put('components/Broken/spec.json', { kind: 'component', name: 'Broken' });
  await assert.rejects(shareDesigns({ designs: [{ kind: 'component', name: 'Broken' }] }), /Broken cannot be drawn/);
});

test('addresses in code, styles and picture sets become data, and other text is left alone', () => {
  const file = path.join(ROOT, 'components/Button/logo.png');
  const missing = new Set();
  const find = (at) => (at === '/a.png' ? file : null);
  assert.equal(inlineFiles('"/a.png" url(/a.png) "/a.png 1x, /a.png?v=2 2x" "/b.png" "https://x.y/a.png" "//x.y/a.png"', missing, find), `"${DATA}" url(${DATA}) "${DATA} 1x, ${DATA} 2x" "/b.png" "https://x.y/a.png" "//x.y/a.png"`);
  assert.deepEqual([...missing], ['b.png']);
  missing.clear();
  const text = '"Drop it at /a.png, then go" "/workspace/members" "/i.svg#home"';
  assert.equal(inlineFiles(text, missing, find), text);
  assert.deepEqual([...missing], ['i.svg']);
});

test('only the font files whose letters are used go in', () => {
  const face = (range) => `@font-face { font-family: F; src: url(f.woff2); unicode-range: ${range}; }`;
  const css = [face('U+0000-00FF'), face('U+0400-04FF'), face('U+37?'), '@font-face { font-family: G; }'].join('\n');
  const latin = neededFaces(css, lettersIn(['plain']));
  assert.ok(latin.includes('U+0000-00FF') && latin.includes('font-family: G') && !latin.includes('U+0400') && !latin.includes('U+37?'));
  assert.ok(neededFaces(css, lettersIn(['Привет'])).includes('U+0400'));
  assert.ok(neededFaces(css, lettersIn(['"\\u0416"'])).includes('U+0400'));
});

test('packed modules that need each other load once', () => {
  const load = packedModules({ a: "exports.name = 'a'; exports.b = require('b');", b: "exports.a = require('a'); exports.said = () => exports.a.name;" }, {});
  assert.equal(load('a').b.said(), 'a');
  assert.throws(() => load('c'), /not in this file/);
});

test('a design wider than the window is made smaller, and its height still fills it', () => {
  assert.deepEqual(placeIn({ w: 720, h: 400 }, 1440), { w: 1440, h: 800, scale: 0.5 });
  assert.deepEqual(placeIn({ w: 720, h: 400 }, 390), { w: 390, h: 400, scale: 1 });
  assert.deepEqual(placeIn({ w: 720, h: 400 }, 0), { w: 720, h: 400, scale: 1 });
  assert.equal(stepIn(0, -1, 3), 2);
});

test('a picture comes from the desktop app, with the look on screen', async () => {
  const ask = { design: { kind: 'component', name: 'Button', vars: { '--knob-gap': '4px' } }, theme: 'dark', state: 'default', width: 0 };
  await assert.rejects(sharePicture(ask), /Only the desktop app/);
  const asked = [];
  const letGo = setHost({ shoot: async (what) => (asked.push(what), { images: ['x'], height: 20_000 }) });
  try {
    assert.deepEqual(await sharePicture(ask), { images: ['x'], cut: true });
  } finally {
    letGo();
  }
  assert.equal(asked[0].path, '/view/components/Button?theme=dark&width=1180&state=default&live=0&tune=gap%3A4px');
});

const card = (id, more = {}) => ({ id, tag: id.toUpperCase(), name: `Option ${id}`, idea: '', state: 'ready', dir: '', mark: '', away: '', error: '', ...more });

test('sharing a round sends every finished option, and opens on the one on screen', () => {
  const cards = [card('a'), card('b', { state: 'drawing' }), card('c'), card('d', { away: 'dismissed' }), card('now', { tag: 'Now' })];
  const sharing = { kind: 'page', name: 'Home', title: 'Home', runId: 'r1', cards, choices: cards, at: 'c', state: 's', theme: 'light', width: 1440, varsOf: (c) => ({ of: c.id }) };
  const all = fileAsk(sharing, 'all', true);
  assert.deepEqual(all.designs.map((d) => [d.tag, d.runId, d.variant]), [['A', 'r1', 'a'], ['C', 'r1', 'c'], ['Now', undefined, undefined]]);
  assert.equal(all.at, 1);
  assert.deepEqual(fileAsk(sharing, 'one', true).designs.map((d) => d.tag), ['C']);
  assert.deepEqual(pictureAsk(sharing).design.vars, { of: 'c' });
  assert.equal(canShare(undefined), false);
  assert.equal(fileAsk(sharing, 'all', false).credit, false);
  const asks = choiceAsks(sharing);
  assert.deepEqual(asks.map((a) => [a.tag, a.ask.design.vars.of, a.ask.screen]), [['A', 'a', 900], ['C', 'c', 900], ['Now', 'now', 900]]);
  assert.equal(choiceAsks({ ...sharing, kind: 'component', width: 0 })[0].ask.width, 640);
  assert.deepEqual(choiceAsks({ ...sharing, choices: cards.slice(0, 1) }).map((a) => a.tag), ['A'], 'only the question on screen');
});

test('a picture for choosing takes only the first screen of each option', async () => {
  const asked = [];
  const letGo = setHost({ shoot: async (what) => (asked.push(what), { images: ['x'], height: 5000 }) });
  try {
    await sharePicture({ design: { kind: 'page', name: 'Home' }, theme: 'light', width: 390, screen: 844 });
  } finally {
    letGo();
  }
  assert.deepEqual([asked[0].piece, asked[0].pieces, asked[0].separate], [844, 1, true]);
});

test('an option that does not draw is left out of the choice, unless too few are left', () => {
  const ok = (value) => ({ status: 'fulfilled', value });
  const bad = { status: 'rejected', reason: new Error('it broke') };
  assert.deepEqual(drawnChoices([ok('a'), bad, ok('c')], ['A', 'B', 'C']), { drawn: ['a', 'c'], left: ['B'] });
  assert.throws(() => drawnChoices([bad, ok('b')], ['A', 'B']), /Only B could be drawn/);
  assert.throws(() => drawnChoices([bad, bad], ['A', 'B']), /it broke/);
});

test('the choices never overlap or leave the picture, and phone screens stand side by side', () => {
  const laptop = { width: 1440, height: 900 };
  const phone = { width: 390, height: 844 };
  for (const pictures of [[laptop, laptop], [laptop, laptop, laptop, laptop], [phone, phone, phone], Array(6).fill(phone), Array(12).fill(phone), Array(25).fill(phone), [phone, laptop], [{ width: 1180, height: 60 }, { width: 1180, height: 60 }]]) {
    const { height, spots } = boardOf(pictures);
    const boxes = spots.map((s) => s.picture);
    assert.ok(spots.every((s) => s.words || s.picture.width > 200), 'room for the letter and a name');
    boxes.forEach((b, i) => {
      assert.ok(b.x >= EDGE - 0.01 && b.x + b.width <= WIDTH - EDGE + 0.01 && b.y + b.height <= height);
      assert.ok(Math.abs(b.width / b.height - pictures[i].width / pictures[i].height) < 0.001);
      for (const o of boxes.slice(i + 1)) assert.ok(b.x + b.width <= o.x || o.x + o.width <= b.x || b.y + b.height <= o.y || o.y + o.height <= b.y);
    });
  }
  assert.equal(new Set(boardOf([phone, phone, phone]).spots.map((s) => s.picture.y)).size, 1);
  assert.equal(new Set(boardOf([laptop, laptop]).spots.map((s) => s.picture.x)).size, 1);
});

test('a long name is cut to the room it has', () => {
  const widthOf = (text) => text.length;
  assert.deepEqual(linesOf('The windowsill', 20, 2, widthOf), ['The windowsill']);
  assert.deepEqual(linesOf('A wall of plant portraits', 10, 2, widthOf), ['A wall of', 'plant...']);
  assert.deepEqual(linesOf('Extraordinarily', 8, 1, widthOf), ['Extra...']);
  assert.deepEqual(linesOf('', 8, 1, widthOf), []);
  assert.deepEqual(linesOf('No room', -30, 1, widthOf), []);
});

test('a shared file carries the credit unless it is turned off', async () => {
  assert.equal(dataIn((await shareDesigns({ designs: [button] })).html).credit, true);
  assert.equal(dataIn((await shareDesigns({ designs: [button], credit: false })).html).credit, false);
});

test('a shared flow holds its pages and values, checked, and points past a page that cannot be drawn', async () => {
  put1('Cracked', 'export const Cracked = () => <p>{;');
  const home = { kind: 'page', name: 'Home', tag: 'Home' };
  const flow = {
    remembers: { name: 'Jo', 'not a key!': 1, list: [1] },
    pages: [
      { path: '/', label: 'Cracked', design: 0, next: [{ to: '/home', when: PRIVATE }] },
      { path: '/home/', label: 'Home', state: 'default', design: 1 },
      { path: '/none', design: 9 },
    ],
  };
  const { html, left } = await shareDesigns({ title: 'Start', designs: [{ kind: 'component', name: 'Cracked', tag: 'Cracked' }, home], flow });
  const file = dataIn(html);
  assert.deepEqual(left, ['Cracked']);
  assert.deepEqual(file.flow, { remembers: { name: 'Jo' }, pages: [{ path: '/', label: 'Cracked', state: '', design: -1 }, { path: '/home', label: 'Home', state: 'default', design: 0 }, { path: '/none', label: '/none', state: '', design: -1 }] });
  assert.ok(!html.includes(PRIVATE));
  assert.equal(dataIn((await shareDesigns({ designs: [home] })).html).flow, undefined);
  for (const pages of [[], [{ path: 'https://example.com' }], Array(25).fill({ path: '/' })]) await assert.rejects(shareDesigns({ designs: [home], flow: { pages } }), { status: 400 });
});

test('a file gets a name every system takes', () => {
  assert.equal(fileName('Orders: list/2', 'html'), 'Orders list 2.html');
  assert.equal(fileName('...', 'png'), 'Design.png');
  assert.equal(lostLine({ missing: [], left: [] }), '');
  assert.equal(lostLine({ missing: ['a.png'], left: ['B'] }), 'Saved, but B cannot be drawn, and a.png is not in it');
  assert.equal(lostLine({ missing: ['a', 'b', 'c', 'd'], left: [] }), 'Saved, but 4 files are not in it: a, b, c and more');
});

test('the desktop app answers each save by itself, and shows only its own file', async () => {
  const shown = [];
  const saved = createSaved((file) => shown.push(file), 20);
  const start = (of, at) => {
    const item = Object.assign(new EventEmitter(), { getSavePath: () => at, getURL: () => of });
    saved.follow(item);
    return (state) => item.emit('done', {}, state);
  };
  const how = async (answer) => (await (await answer).json()).saved;
  const [first, second] = [saved.answer('GET', 'blob:1'), saved.answer('GET', 'blob:2')];
  const [endFirst, endSecond] = [start('blob:1', 'C:/a.html'), start('blob:2', 'C:/b.html')];
  start('https://x.y/other.zip', 'C:/other.zip')('completed');
  endSecond('cancelled');
  assert.equal(await how(second), 'cancelled');
  endFirst('completed');
  assert.equal(await how(first), 'completed');
  await saved.answer('POST', 'blob:2');
  await saved.answer('POST', 'blob:1');
  assert.deepEqual(shown, ['C:/a.html']);
  assert.equal(await how(saved.answer('GET', 'blob:never')), 'interrupted');
  assert.equal((await saved.answer('POST', 'C:/a.html')).status, 404);
});

test('what the agent wrote for you stays out of the file', async () => {
  const spec = { description: PRIVATE, examples: [{ id: 'long', label: 'Long', props: { n: 1 }, when: PRIVATE, note: PRIVATE }], states: [{ id: 'default', label: 'Default', note: PRIVATE }], advice: PRIVATE };
  put1('Told', 'export const Told = () => <i>told</i>;\n', spec);
  const now = nowCard({ hasCode: true, spec, dir: 'components/Told' });
  const { html } = await shareDesigns(fileAsk({ kind: 'component', name: 'Told', title: 'Told', runId: '', cards: [now], at: 'now', state: 'long', theme: 'light', width: 0, varsOf: () => ({}) }, 'one'));
  assert.ok(!html.includes(PRIVATE));
  assert.deepEqual(dataIn(html).sources['components/Told'].spec.examples, [{ id: 'long', label: 'Long', props: { n: 1 }, via: {} }]);
});

test('parts that import each other, load late or ask for their address work in the file', async () => {
  put('components/CycA/CycA.tsx', "import CycB from '@ds/CycB/CycB';\nexport default function CycA({ deep = 0 }) { return deep ? <b>A</b> : <CycB />; }\n");
  put('components/CycB/CycB.tsx', "import CycA from '@ds/CycA/CycA';\nexport default function CycB() { return <i><CycA deep={1} /></i>; }\n");
  const file = dataIn((await shareDesigns({ designs: [put1('Late', "import CycA from '@ds/CycA/CycA';\nexport const later = () => import('@ds/Button/Button');\nexport const at = import.meta.url;\nexport const Late = () => <CycA />;\nObject.assign(Late, { later, at });\n"), button] })).html);
  assert.equal(drawn(file, 'components/Late/Late'), '<i><b>A</b></i>');
  const code = Object.values(file.modules).join('\n');
  assert.ok(!/\bimport\(|__c\//.test(code));
  assert.match(code, /design\.invalid/);
});

test('an option that cannot be drawn is left out and named', async () => {
  const waits = put1('Waits', 'await Promise.resolve();\nexport const Waits = () => <i />;\n');
  const { html, left } = await shareDesigns({ at: 1, designs: [{ ...waits, tag: 'A' }, { ...button, tag: 'B' }] });
  assert.deepEqual(left, ['A']);
  assert.deepEqual([dataIn(html).at, dataIn(html).designs.map((d) => d.tag)], [0, ['B']]);
  await assert.rejects(shareDesigns({ designs: [waits] }), { status: 409, message: /Waits cannot be drawn.*while it loads/ });
});

test('a picture with an unusual name goes in', async () => {
  fs.copyFileSync(path.join(ROOT, 'components/Button/logo.png'), path.join(ROOT, "components/Button/it's (1), new.png"));
  const { html, missing } = await shareDesigns({ designs: [put1('Pic', 'import a from "../Button/it\'s (1), new.png";\nexport const Pic = () => <img src={a} />;\n')] });
  assert.deepEqual(missing, []);
  assert.equal(drawn(dataIn(html), 'components/Pic/Pic'), `<img src="${DATA}"/>`);
});

test('a design with parts of the app holds only the settings it reads, and no folder names', async () => {
  const app = path.join(TMP, 'someone', 'myapp');
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(app, rel)), { recursive: true });
    fs.writeFileSync(path.join(app, rel), text);
  };
  write('package.json', '{"name":"myapp"}');
  write('.env', 'VITE_USED=yes-used\nVITE_KEY="secret-key"\nVITE_API=https://staging.internal\n');
  write('src/Card.tsx', "import './card.css';\nexport const Card = () => <p>{import.meta.env.MODE}{import.meta.env.VITE_USED}{import.meta.env.VITE_UNSET}</p>;\n");
  write('src/card.css', 'p { color: red; }');
  put('app/preview.tsx', 'export default function Preview({ children }) { return children; }\n');
  const compiler = createCompiler({ root: ROOT, app });
  try {
    const { html } = await shareDesigns({ designs: [put1('Linked', "import { Card } from '@app/src/Card';\nexport const Linked = () => <Card />;\n")] }, { compiler, app });
    assert.match(html, /yes-used/);
    for (const hidden of ['secret-key', 'staging.internal', 'someone', 'myapp']) assert.ok(!html.includes(hidden), hidden);
    assert.ok(dataIn(html).entries['/components/Linked/Linked.demo.tsx'].framed);
  } finally {
    fs.rmSync(path.join(ROOT, 'app'), { recursive: true });
    await compiler.close?.();
  }
});

test('the arrow keys move between options, but not away from what uses them', () => {
  const key = (name, more = {}) => ({ key: name, target: { closest: () => null }, ...more });
  assert.equal(stepOf(key('ArrowRight')), 1);
  assert.equal(stepOf(key('ArrowLeft')), -1);
  assert.equal(stepOf(key('ArrowRight', { target: { closest: () => ({}) } })), 0);
  assert.equal(stepOf(key('ArrowRight', { defaultPrevented: true })), 0);
  assert.equal(shownState(['a', 'b'], 'b'), 'b');
  assert.equal(shownState(['a', 'b'], 'gone'), 'a');
});

const MOVES = "import { motion } from 'motion/react';\nexport const Moves = () => <motion.b animate={{ opacity: 1 }}>Moves</motion.b>;\n";
const HAS_MOTION = /AnimatePresence/;

test('a shared file holds Motion only when a design in it asks for it, itself or through a component', async () => {
  const still = (await shareDesigns({ designs: [button] })).html;
  assert.ok(!HAS_MOTION.test(still));
  const moves = put1('Moves', MOVES);
  const around = put1('Around', "import { Moves } from '@ds/Moves/Moves';\nexport const Around = () => <p><Moves /></p>;\n");
  const late = put1('LateMove', "export const later = () => import('motion/react');\nexport const LateMove = () => <i title={String(later)} />;\n");
  for (const designs of [[moves], [around], [late], [button, around]]) assert.match((await shareDesigns({ designs })).html, HAS_MOTION, designs.map((d) => d.name).join());
  assert.ok(!/importmap/.test(still));
  const asked = Object.values(dataIn(still).modules).flatMap((code) => [...importedBy(code)]).filter((name) => !name.startsWith('./'));
  assert.ok(asked.length);
  for (const name of asked) assert.ok(SHARED.includes(name) && name !== 'motion/react' && still.includes(name), name);
});

test('a design of a workspace with its own preview gets Motion the same way', async () => {
  put('app/preview.tsx', 'export default function Preview({ children }) { return children; }\n');
  const compiler = createCompiler({ root: ROOT });
  try {
    for (const [design, moves] of [[button, false], [put1('Around', "import { Moves } from '@ds/Moves/Moves';\nexport const Around = () => <p><Moves /></p>;\n"), true]]) {
      const { html } = await shareDesigns({ designs: [design] }, { compiler });
      assert.equal(HAS_MOTION.test(html), moves, design.name);
    }
  } finally {
    fs.rmSync(path.join(ROOT, 'app'), { recursive: true });
    await compiler.close?.();
  }
});

test('Motion under its other names and through a package is in the file one way or the other', async () => {
  put('node_modules/slides/package.json', { name: 'slides', version: '1.0.0', main: 'index.js' });
  put('node_modules/slides/index.js', "const { motion } = require('motion/react');\nexports.Slide = motion.b;\n");
  put('app/preview.tsx', 'export default function Preview({ children }) { return children; }\n');
  const slides = put1('Slides', "import { Slide } from 'slides';\nexport const Slides = () => <Slide>Slides</Slide>;\n");
  const framed = createCompiler({ root: ROOT });
  try {
    assert.match((await shareDesigns({ designs: [slides] }, { compiler: framed })).html, HAS_MOTION);
  } finally {
    fs.rmSync(path.join(ROOT, 'app'), { recursive: true });
    await framed.close?.();
  }
  assert.match((await shareDesigns({ designs: [slides] })).html, HAS_MOTION);
  const file = dataIn((await shareDesigns({ designs: [put1('Named', "import { animate } from 'motion';\nexport const Named = () => <i title={typeof animate} />;\n")] })).html);
  assert.equal(usesMotion(file.modules), false, 'a copy of its own needs nothing from the viewer');
  assert.equal(drawn(file, 'components/Named/Named'), '<i title="function"></i>');
});

test('code whose imports cannot all be read gets the viewer that has everything', () => {
  assert.deepEqual([...importedBy('const a = require("react"), b = require(`./part-1.js`); a.b("motion/react");')].sort(), ['./part-1.js', 'react']);
  assert.equal(usesMotion({ a: 'require("react"); "motion/react"' }), false);
  assert.equal(usesMotion({ a: 'require("react")', b: 'require("motion/react")' }), true);
  for (const code of ['const r = require; r("motion/react")', 'require(name)', 'require("mot" + "ion/react")', 'import("react")', 'eval("1")', 'const {']) assert.equal(usesMotion({ a: code }), true, code);
  assert.equal(usesMotion({ a: `x${'.a().b()'.repeat(4000)};` }), false, 'long chains are read to the end');
});

test('a build without the smaller viewer shares with the full one', async () => {
  const dist = fs.mkdtempSync(path.join(TMP, 'dist-'));
  fs.writeFileSync(path.join(dist, VIEWER_FILE), 'full');
  assert.equal(await builtViewer(dist, false), 'full');
  fs.writeFileSync(path.join(dist, STILL_VIEWER_FILE), 'still');
  assert.deepEqual([await builtViewer(dist, false), await builtViewer(dist, true)], ['still', 'full']);
});

test('the smaller viewer leaves out Motion and nothing else a design can ask for', async () => {
  const [full, still] = await Promise.all([buildViewer(), buildViewer({ motion: false })]);
  assert.ok(still.length < full.length * 0.6);
  for (const name of SHARED) assert.ok(full.includes(name), name);
  for (const name of SHARED.filter((s) => s !== 'motion/react')) assert.ok(still.includes(name), name);
  for (const part of ['createLucideIcon', 'useSyncExternalStore', 'hydrateRoot', 'createPortal']) assert.ok(still.includes(part), part);
});
