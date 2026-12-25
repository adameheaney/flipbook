import { put, resetRoot, ROOT } from './setup.js';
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
import { inlineFiles, lettersIn, neededFaces } from '../server/share/inline.js';
import { createSaved } from '../desktop/saved.js';
import { packedModules } from '../src/preview/packed.ts';
import { placeIn, stepIn } from '../src/share/shareFile.ts';
import { canShare, fileAsk, fileName, lostLine, pictureAsk } from '../src/flipbook/flip/sharing.ts';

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
  const load = packedModules(file.modules, { react: React, 'react/jsx-runtime': jsxRuntime });
  const markup = renderToStaticMarkup(React.createElement(load(entry.url).default));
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
  const sharing = { kind: 'page', name: 'Home', title: 'Home', runId: 'r1', cards, at: 'c', state: 's', theme: 'light', width: 1440, varsOf: (c) => ({ of: c.id }) };
  const all = fileAsk(sharing, 'all');
  assert.deepEqual(all.designs.map((d) => [d.tag, d.runId, d.variant]), [['A', 'r1', 'a'], ['C', 'r1', 'c'], ['Now', undefined, undefined]]);
  assert.equal(all.at, 1);
  assert.deepEqual(fileAsk(sharing, 'one').designs.map((d) => d.tag), ['C']);
  assert.deepEqual(pictureAsk(sharing).design.vars, { of: 'c' });
  assert.equal(canShare(undefined), false);
});

test('a file gets a name every system takes', () => {
  assert.equal(fileName('Orders: list/2', 'html'), 'Orders list 2.html');
  assert.equal(fileName('...', 'png'), 'Design.png');
  assert.equal(lostLine([]), '');
  assert.equal(lostLine(['a.png']), 'Saved, but a.png is not in it');
  assert.equal(lostLine(['a', 'b', 'c', 'd']), 'Saved, but 4 files are not in it: a, b, c and more');
});

test('the desktop app says when a file is saved, and shows only that one', async () => {
  const shown = [];
  const saved = createSaved((file) => shown.push(file));
  const item = (at) => Object.assign(new EventEmitter(), { getSavePath: () => at });
  const heard = async (state, at) => {
    const answer = saved.answer('GET');
    const one = item(at);
    saved.follow(one);
    one.emit('done', {}, state);
    return (await (await answer).json()).saved;
  };
  assert.deepEqual(await (await saved.answer('POST')).json(), { shown: false });
  assert.equal(await heard('completed', 'C:/a.html'), true);
  assert.equal(await heard('cancelled', ''), false);
  await saved.answer('POST');
  assert.deepEqual(shown, ['C:/a.html']);
});
