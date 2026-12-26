import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePicture, parseTokenSet, picturePath, viewPath, parseViewAddress, viewDir, unpackVars } from '../src/viewAddress.ts';
import { packVars } from '../server/viewAddress.js';

const cases = [
  { kind: 'component', name: 'Button' },
  { kind: 'page', name: 'Checkout', theme: 'dark', width: 390, height: 844 },
  { kind: 'shell', name: 'AppFrame', shell: false },
  { kind: 'component', name: 'Button', runId: 'r-12', variant: 'B', state: 'Loading state' },
];

test('a view address reads back as what built it', () => {
  for (const c of cases) {
    const url = new URL(viewPath(c), 'http://x');
    const back = parseViewAddress(url.pathname, url.search);
    assert.equal(back.kind, c.kind);
    assert.equal(back.name, c.name);
    assert.equal(back.runId, c.runId);
    if (c.runId) assert.equal(back.variant, c.variant.toLowerCase());
    assert.equal(back.width, c.width);
    assert.equal(back.height, c.height);
    assert.equal(back.state, c.state);
    assert.equal(back.theme, c.theme || 'light');
    assert.equal(back.shell, c.shell === false ? false : undefined);
  }
});

test('a variant of a tokens round has an address that reads back, and is no item', () => {
  const url = new URL(viewPath({ kind: 'tokens', runId: 'r-12', variant: 'B', theme: 'dark', width: 1180, state: 'sample', live: false }), 'http://x');
  assert.equal(url.pathname, '/view/tokens/round/r-12/b');
  assert.deepEqual(parseTokenSet(url.pathname, url.search), { runId: 'r-12', variant: 'b', theme: 'dark', width: 1180, part: 'sample', live: false });
  assert.equal(parseViewAddress(url.pathname, url.search), null);
  for (const other of ['/view/tokens', '/view/tokens/round/r-12', '/view/tokens/round/r-12/b/c', '/view/components/Button/round/r-12/b']) assert.equal(parseTokenSet(other), null, other);
});

test('scenes live under /view/scenes and files under pages', () => {
  assert.equal(viewPath({ kind: 'page', name: 'Checkout' }), '/view/scenes/Checkout');
  assert.equal(viewDir(parseViewAddress('/view/scenes/Checkout')), 'pages/Checkout');
  assert.equal(viewDir(parseViewAddress('/view/components/Button/round/r1/c')), 'runs/r1/c');
});

test('a width is kept within bounds and nonsense is refused', () => {
  assert.equal(parseViewAddress('/view/components/Button', '?width=50').width, 200);
  assert.equal(parseViewAddress('/view/components/Button', '?width=abc').width, undefined);
  assert.equal(parseViewAddress('/view/widgets/Button'), null);
  assert.equal(parseViewAddress('/view/components/'), null);
  assert.equal(parseViewAddress('/view/components/Button/versions/3'), null);
});

test('a screen height is kept within bounds and nonsense is refused', () => {
  assert.equal(parseViewAddress('/view/scenes/Checkout', '?height=900').height, 900);
  assert.equal(parseViewAddress('/view/scenes/Checkout', '?height=20').height, 200);
  assert.equal(parseViewAddress('/view/scenes/Checkout', '?height=99999').height, 4000);
  assert.equal(parseViewAddress('/view/scenes/Checkout', '?height=tall').height, undefined);
});

test('tuning rides along as knob properties only, checked on the way out and in', () => {
  const vars = { '--knob-radius': '12px', '--knob-pulse-speed': '1600ms', '--knob-shape': 'var(--radius-full)' };
  const c = { kind: 'component', name: 'Button', runId: 'r1', variant: 'b', width: 1920, vars };
  const url = new URL(viewPath(c), 'http://x');
  assert.equal(url.searchParams.get('tune'), 'pulse-speed:1600ms;radius:12px;shape:var(--radius-full)');
  assert.equal(url.searchParams.get('width'), '1920');
  assert.deepEqual(parseViewAddress(url.pathname, url.search).vars, vars);
  assert.equal(packVars({ '--accent': 'red', '--knob-x': 'a;b', '--knob-y': '1px}', '--knob-ok': '2' }), 'ok:2');
  assert.equal(packVars({}), '');
  assert.equal(viewPath({ kind: 'component', name: 'Button', vars: { '--accent': 'red' } }), '/view/components/Button');
  assert.deepEqual(unpackVars('a:1;bad id:2;b:;:3;c:x{y};a:9'), { '--knob-a': '1' });
  assert.equal(unpackVars(''), undefined);
  const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`--knob-k${String(i).padStart(2, '0')}`, String(i)]));
  assert.equal(Object.keys(unpackVars(packVars(many))).length, 24);
  assert.equal(parseViewAddress('/view/components/Button', `?tune=${'x'.repeat(70)}:1`).vars, undefined);
});

test('a tuned value with a CSS comment or a quote is dropped on the way out and in', () => {
  const bad = { '--knob-a': '1px /* x', '--knob-b': 'x */ y', '--knob-c': "'Inter'", '--knob-d': '"Inter"', '--knob-e': 'a`b', '--knob-ok': '4px' };
  assert.equal(packVars(bad), 'ok:4px');
  assert.equal(new URL(viewPath({ kind: 'component', name: 'Button', vars: bad }), 'http://x').searchParams.get('tune'), 'ok:4px');
  assert.deepEqual(unpackVars('a:1px /* x;b:x */ y;c:\'Inter\';d:"Inter";e:a`b;ok:4px'), { '--knob-ok': '4px' });
  assert.deepEqual(unpackVars('a:calc(2px * 3) / 2'), { '--knob-a': 'calc(2px * 3) / 2' });
});

test('the origin Flipbook answers on is shared once it is serving', async () => {
  const { setViewOrigin, viewOrigin } = await import('../server/viewAddress.js');
  setViewOrigin('http://127.0.0.1:5199/');
  assert.equal(viewOrigin(), 'http://127.0.0.1:5199');
  setViewOrigin('');
  assert.equal(viewOrigin(), '');
});

test('the address of a mood board picture says its file and title, and is no design', () => {
  const read = (path) => { const url = new URL(path, 'http://x'); return parsePicture(url.pathname, url.search); };
  assert.deepEqual(read(picturePath('warm paper.png', ' Paper & ink ')), { file: 'warm paper.png', title: 'Paper & ink' });
  assert.deepEqual(read(picturePath('a.png', '')), { file: 'a.png', title: 'a.png' });
  assert.equal(read('/view/picture/..%2Fsecret.png'), null);
  assert.equal(read('/view/components/Button'), null);
  assert.equal(parseViewAddress('/view/picture/a.png', ''), null);
});
