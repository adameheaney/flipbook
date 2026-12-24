import { ROOT, TMP, put, resetRoot } from './setup.js';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { transform } from 'lightningcss';
import { createCompiler, entryPathOf, COMPILED_PREFIX } from '../server/compile/compiler.js';
import { designCss, cssText } from '../server/compile/css.js';
import { lru } from '../server/compile/lru.js';
import { sccs } from '../server/compile/graph.js';
import { watchWorkspace } from '../server/watch.js';
import { describeLoadFailure } from '../src/preview/loadProblem.ts';

const BASE = '/ws';
const abs = (rel) => path.join(ROOT, rel).replace(/\\/g, '/');
const unitUrl = (body) => [...body.matchAll(/from\s*"(\/__c\/[^"]+)"/g)].map((m) => m[1]);

const BUTTON = `import './Button.css';
export type ButtonProps = { label: string };
export function Button({ label }: ButtonProps) {
  return <button className="ds-button">{label}</button>;
}
`;
const CARD = `import { Button } from '@ds/Button/Button';
import { Star } from 'lucide-react';
import './Card.css';
export function Card({ title }: { title: string }) {
  return <div className="ds-card"><Star size={12} />{title}<Button label="Open" /></div>;
}
`;

function workspace() {
  resetRoot();
  put('tokens.ts', 'export const motionTokens = { durationFast: "120ms" };\n');
  put('components/Button/Button.tsx', BUTTON);
  put('components/Button/Button.css', '.ds-button { color: var(--color-accent); }\n');
  put('components/Button/Button.demo.tsx', "import { Button } from './Button';\nexport default function Demo(props: any) { return <Button label=\"Go\" {...props} />; }\n");
  put('components/Card/Card.tsx', CARD);
  put('components/Card/Card.css', '.ds-card { padding: var(--space-2); }\n');
  put('components/Card/Card.demo.tsx', "import { Card } from './Card';\nexport default function Demo(props: any) { return <Card title=\"Hi\" {...props} />; }\n");
}

let compiler;
const fresh = (opts = {}) => {
  compiler?.close();
  compiler = createCompiler({ root: ROOT, base: BASE, ...opts });
  return compiler;
};

before(workspace);
after(() => compiler?.close());

describe('compiling designs', () => {
  test('a component compiles to a content-addressed module with its shared imports left bare', async () => {
    const c = fresh();
    const out = await c.compile('components/Button/Button.demo.tsx');
    assert.deepEqual(out.problems, []);
    assert.ok(out.url.startsWith(COMPILED_PREFIX) && out.url.endsWith('/components/Button/Button.demo.js'));
    const demo = await c.serve(out.url);
    assert.equal(demo.type, 'text/javascript');
    assert.match(demo.body, /from "react\/jsx-runtime"/);
    const [button] = unitUrl(demo.body);
    assert.ok(button.endsWith('/components/Button/Button.js'), 'the component is its own module, shared by every design');
    const own = await c.serve(button);
    assert.match(own.body, /className: "ds-button"/);
    assert.doesNotMatch(own.body, /flipbook-style:/);
    assert.deepEqual(out.css, [abs('components/Button/Button.css')]);
    assert.equal(out.styles.length, 1);
    const sheet = out.styles[0].url;
    assert.ok(sheet.endsWith('/components/Button/Button.css'), 'each stylesheet is served as plain CSS');
    const style = await c.serve(sheet);
    assert.equal(style.type, 'text/css');
    assert.ok(style.body.includes('.ds-button { color: var(--color-accent); }'));
    assert.deepEqual(out.styles, [{ id: abs('components/Button/Button.css'), url: sheet }]);
    assert.ok(out.deps.includes('components/Button/Button.css'));
  });

  test('a component using another through @ds imports that one module, and its icons one by one', async () => {
    const c = fresh();
    const out = await c.compile('components/Card/Card.demo.tsx');
    assert.deepEqual(out.problems, []);
    const card = await c.serve(unitUrl((await c.serve(out.url)).body)[0]);
    const urls = unitUrl(card.body);
    assert.ok(urls.some((u) => u.endsWith('/components/Button/Button.js')));
    assert.match(card.body, /from "@flipbook\/lucide-core"/);
    assert.doesNotMatch(card.body, /from "lucide-react"/);
    assert.deepEqual(out.css, [abs('components/Button/Button.css'), abs('components/Card/Card.css')], 'the CSS a design uses, in the order it applies');
    assert.deepEqual(out.styles.map((s) => s.id), out.css);
    assert.ok(out.styles.every((s) => s.url.startsWith(COMPILED_PREFIX) && s.url.endsWith('.css')));
  });

  test('a variant in runs bundles its own files and imports approved components and tokens', async () => {
    put('runs/r1/a/Tile.tsx', "import { Button } from '@ds/Button/Button';\nimport { motionTokens } from '@tokens';\nimport { helper } from './helper';\nimport './Tile.css';\nexport function Tile() { return <div className=\"ds-tile\" style={{ transitionDuration: motionTokens.durationFast }}>{helper()}<Button label=\"x\" /></div>; }\n");
    put('runs/r1/a/helper.ts', "export const helper = () => 'run-local-helper';\n");
    put('runs/r1/a/Tile.css', '.ds-tile { margin: 0; }\n');
    put('runs/r1/a/Tile.demo.tsx', "import { Tile } from './Tile';\nexport default function Demo() { return <Tile />; }\n");
    const c = fresh();
    const out = await c.compile('runs/r1/a/Tile.demo.tsx');
    assert.deepEqual(out.problems, []);
    const body = (await c.serve(out.url)).body;
    assert.match(body, /run-local-helper/, 'run files are bundled into the design');
    const urls = unitUrl(body);
    assert.ok(urls.some((u) => u.endsWith('/components/Button/Button.js')));
    assert.ok(urls.some((u) => u.endsWith('/tokens.js')));
    assert.deepEqual(out.css, [abs('components/Button/Button.css'), abs('runs/r1/a/Tile.css')]);
  });

  test('an address under the workspace base compiles like its path, and nothing outside the workspace does', async () => {
    const c = fresh();
    const a = await c.compile(`${BASE}/components/Button/Button.demo.tsx`);
    const b = await c.compile('components/Button/Button.demo.tsx');
    assert.equal(a.url, b.url);
    await assert.rejects(c.compile('../outside.tsx'), (err) => err.status === 400);
    await assert.rejects(c.compile('/somewhere/else.tsx'), (err) => err.status === 400);
    await assert.rejects(c.compile('components/Nope/Nope.demo.tsx'), (err) => err.status === 404);
    assert.deepEqual(await c.problemOf('components/Nope/Nope.demo.tsx'), { problem: null });
  });
});

describe('design CSS', () => {
  test('url() points at the served file, local @import is inlined in place and other @import moves to the top', () => {
    put('components/Pic/base.css', '.ds-pic-base { background: url(./tex.png); }\n');
    put('components/Pic/Pic.css', ".ds-pic { color: red; }\n@import './base.css';\n@import url(\"/api/fonts/package/x/index.css\");\n.ds-pic-bg { background: url('img/bg.svg?v=1#a'), url(data:image/png;base64,AA), url(/abs.png), url(https://x.test/y.png); }\n@import './base.css' screen;\n@import './Pic.css';\n");
    const out = cssText(designCss(path.join(ROOT, 'components/Pic/Pic.css'), { root: ROOT, base: BASE }));
    assert.ok(out.startsWith('@import url("/api/fonts/package/x/index.css");'));
    assert.match(out, /url\("\/ws\/components\/Pic\/tex\.png"\)/);
    assert.match(out, /url\('\/ws\/components\/Pic\/img\/bg\.svg\?v=1#a'\)/);
    assert.match(out, /url\(data:image\/png;base64,AA\)/);
    assert.match(out, /url\(\/abs\.png\)/);
    assert.match(out, /url\(https:\/\/x\.test\/y\.png\)/);
    assert.ok(out.indexOf('.ds-pic {') < out.indexOf('.ds-pic-base'), 'inlined CSS keeps its place');
    assert.equal(out.match(/\.ds-pic-base/g).length, 1, 'a file already in the sheet is not inlined again, and a cycle ends');
  });

  test('a design whose CSS changes gets a new address, and the style id stays the file', async () => {
    const c = fresh();
    const before = await c.compile('components/Button/Button.demo.tsx');
    put('components/Button/Button.css', '.ds-button { color: var(--color-bg); }\n');
    c.invalidate(['components/Button/Button.css']);
    const after = await c.compile('components/Button/Button.demo.tsx');
    assert.notEqual(after.url, before.url);
    assert.deepEqual(after.css, before.css);
    put('components/Button/Button.css', '.ds-button { color: var(--color-accent); }\n');
    c.invalidate(['components/Button/Button.css']);
    const back = await c.compile('components/Button/Button.demo.tsx');
    assert.equal(back.url, before.url, 'the same output keeps the same address');
    assert.notEqual(after.styles[0].url, before.styles[0].url);
    assert.deepEqual(back.styles, before.styles, 'a revert returns to the earlier stylesheet address');
    const textOf = async (url) => {
      const { body, type } = await c.serve(url);
      assert.equal(type, 'text/css');
      return body;
    };
    assert.equal(await textOf(back.styles[0].url), '.ds-button { color: var(--color-accent); }\n', 'it is the text of the file as it is now');
    assert.equal(await textOf(after.styles[0].url), '.ds-button { color: var(--color-bg); }\n');
    const evicted = fresh();
    assert.ok(await evicted.serve(back.styles[0].url), 'a stylesheet is made again when asked for by a compiler that never built it');
    assert.equal(await evicted.serve(after.styles[0].url), null, 'an address whose text the file no longer has is not served');
  });
});

describe('problems', () => {
  test('a syntax error gives the file, line and column, worded as Flipbook words it', async () => {
    put('runs/r2/a/Bad.tsx', "export function Bad() {\n  const x = (;\n  return <div />;\n}\n");
    put('runs/r2/a/Bad.demo.tsx', "import { Bad } from './Bad';\nexport default function Demo() { return <Bad />; }\n");
    const c = fresh();
    const { problems, url } = await c.compile('runs/r2/a/Bad.demo.tsx');
    assert.equal(url, null);
    const [p] = problems;
    assert.equal(p.file, 'runs/r2/a/Bad.tsx');
    assert.equal(p.line, 2);
    assert.equal(typeof p.column, 'number');
    assert.ok(p.frame);
    const f = describeLoadFailure('Bad', 'x', p, 'runs/r2/a');
    assert.equal(f.headline, "Bad can't be drawn: its code does not compile: Unexpected token.");
    assert.equal(f.where, 'Bad.tsx, line 2');
  });

  test('a missing @ds component names the component, with the line that imports it', async () => {
    put('runs/r3/a/App.tsx', "import { Button } from '@ds/Button/Button';\nimport { Foundations } from '@ds/Foundations/Foundations';\nimport { Standards } from '@ds/Standards/Standards';\nexport function App() { return <div><Button label=\"a\" /><Foundations /><Standards /></div>; }\n");
    put('runs/r3/a/App.demo.tsx', "import { App } from './App';\nexport default function Demo() { return <App />; }\n");
    const c = fresh();
    const { problem } = await c.problemOf('runs/r3/a/App.demo.tsx');
    assert.equal(problem.message, 'Failed to resolve import "@ds/Foundations/Foundations" from "runs/r3/a/App.tsx". Does the file exist?');
    assert.equal(problem.file, 'runs/r3/a/App.tsx');
    assert.equal(problem.line, 2);
    assert.deepEqual(problem.missing, ['Foundations', 'Standards']);
    assert.equal(describeLoadFailure('App', 'x', problem, 'runs/r3/a').headline, "App can't be drawn: it uses Foundations and Standards, which are not in the design system yet.");
  });

  test('an unknown import gives its specifier, and a missing relative file too', async () => {
    put('runs/r4/a/Pkg.tsx', "import { format } from 'no-such-package-here';\nexport function Pkg() { return <div>{format()}</div>; }\n");
    put('runs/r4/a/Pkg.demo.tsx', "import { Pkg } from './Pkg';\nexport default function Demo() { return <Pkg />; }\n");
    put('runs/r4/b/Rel.demo.tsx', "import { Rel } from './Rel';\nexport default function Demo() { return <Rel />; }\n");
    const c = fresh();
    const { problem } = await c.problemOf('runs/r4/a/Pkg.demo.tsx');
    assert.equal(problem.message, 'The package "no-such-package-here", imported by "runs/r4/a/Pkg.tsx", is not installed. Add it to the workspace\'s package.json and run npm install in the workspace folder.');
    assert.equal(problem.line, 1);
    assert.equal(problem.missing, undefined);
    assert.equal(describeLoadFailure('Pkg', 'x', problem, 'runs/r4/a').headline, 'Pkg can\'t be drawn: it imports the package "no-such-package-here", which is not installed in the workspace.');
    const rel = (await c.problemOf('runs/r4/b/Rel.demo.tsx')).problem;
    assert.equal(rel.message, 'Failed to resolve import "./Rel" from "runs/r4/b/Rel.demo.tsx". Does the file exist?');
  });

  test('a name an approved component does not export is a problem, not a blank preview', async () => {
    put('runs/r5/a/Typo.demo.tsx', "import { Buton } from '@ds/Button/Button';\nexport default function Demo() { return <Buton label=\"a\" />; }\n");
    const c = fresh();
    const { problem } = await c.problemOf('runs/r5/a/Typo.demo.tsx');
    assert.equal(problem.message, '"Buton" is not exported by "components/Button/Button.tsx".');
    assert.equal(problem.file, 'runs/r5/a/Typo.demo.tsx');
    assert.equal(problem.line, 1);
  });

  test('a component deleted or renamed makes its users name it as missing, and coming back fixes them', async () => {
    put('components/Gone/Gone.tsx', 'export function Gone() { return <i />; }\n');
    put('runs/r6/a/Uses.demo.tsx', "import { Gone } from '@ds/Gone/Gone';\nexport default function Demo() { return <Gone />; }\n");
    const c = fresh();
    assert.deepEqual((await c.compile('runs/r6/a/Uses.demo.tsx')).problems, []);
    fs.renameSync(path.join(ROOT, 'components/Gone'), path.join(ROOT, 'components/Went'));
    const gone = await c.problemOf('runs/r6/a/Uses.demo.tsx');
    assert.deepEqual(gone.problem.missing, ['Gone']);
    fs.renameSync(path.join(ROOT, 'components/Went'), path.join(ROOT, 'components/Gone'));
    assert.equal((await c.problemOf('runs/r6/a/Uses.demo.tsx')).problem, null);
  });

  test('compileNow compiles what the agent just wrote and returns its problems', async () => {
    const c = fresh();
    put('runs/r7/a/New.demo.tsx', 'export default function Demo() { return <p>one</p>; }\n');
    const [first] = await c.compileNow(['runs/r7/a/New.demo.tsx']);
    assert.deepEqual(first.problems, []);
    put('runs/r7/a/New.demo.tsx', 'export default function Demo() { return <p>one</p> }}\n');
    const [second] = await c.compileNow('runs/r7/a/New.demo.tsx');
    assert.equal(second.url, null);
    assert.equal(second.problems[0].file, 'runs/r7/a/New.demo.tsx');
  });
});

describe('the workspace boundary', () => {
  const SECRET = 'outside-secret-7731';
  const outside = (name, text) => {
    const file = path.join(TMP, name);
    fs.writeFileSync(file, text);
    return file;
  };
  const leaks = (value) => JSON.stringify(value).includes(SECRET);

  test('a relative import that climbs out of the workspace is an unresolved import, and nothing of the file shows', async () => {
    outside('steal.ts', `export const secret = '${SECRET}';\n`);
    put('runs/x1/a/Climb.demo.tsx', "import { secret } from '../../../../steal';\nexport default function Demo() { return <p>{secret}</p>; }\n");
    const c = fresh();
    const out = await c.compile('runs/x1/a/Climb.demo.tsx');
    assert.equal(out.url, null);
    assert.equal(out.problems[0].message, 'Failed to resolve import "../../../../steal" from "runs/x1/a/Climb.demo.tsx". Does the file exist?');
    assert.equal(leaks(out), false);
  });

  test('an absolute import is refused the same way', async () => {
    const file = outside('abs.ts', `export const secret = '${SECRET}';\n`).replace(/\\/g, '/');
    put('runs/x2/a/Abs.demo.tsx', `import { secret } from '${file}';\nexport default function Demo() { return <p>{secret}</p>; }\n`);
    put('runs/x2/b/Abs.demo.tsx', "import { secret } from '/etc/passwd';\nexport default function Demo() { return <p>{secret}</p>; }\n");
    const c = fresh();
    for (const entry of ['runs/x2/a/Abs.demo.tsx', 'runs/x2/b/Abs.demo.tsx']) {
      const out = await c.compile(entry);
      assert.equal(out.url, null);
      assert.match(out.problems[0].message, /^Failed to resolve import "/);
      assert.equal(leaks(out), false);
    }
  });

  test('a CSS @import that climbs out of the workspace is dropped', async () => {
    outside('steal.css', `.${SECRET} { color: red; }\n`);
    put('components/Leak/Leak.css', "@import '../../../steal.css';\n.ds-leak { color: blue; }\n");
    put('components/Leak/Leak.demo.tsx', "import './Leak.css';\nexport default function Demo() { return <p className=\"ds-leak\" />; }\n");
    assert.equal(cssText(designCss(path.join(ROOT, 'components/Leak/Leak.css'), { root: ROOT, base: BASE })).includes(SECRET), false);
    const c = fresh();
    const out = await c.compile('components/Leak/Leak.demo.tsx');
    assert.deepEqual(out.problems, []);
    const body = (await c.serve(out.url)).body;
    assert.match(body, /ds-leak/);
    assert.equal(body.includes(SECRET), false);
    assert.equal(body.includes('steal.css'), false);
  });

  test('serve and compile refuse addresses that climb out or do not decode', async () => {
    outside('outside.tsx', `export default '${SECRET}';\n`);
    const c = fresh();
    for (const url of [`${COMPILED_PREFIX}x/../../outside.js`, `${COMPILED_PREFIX}x/%2e%2e/%2e%2e/outside.js`, `${COMPILED_PREFIX}x/${path.join(TMP, 'outside').replace(/\\/g, '/')}.js`, path.join(TMP, 'outside.tsx'), `${COMPILED_PREFIX}x/%E0%A4%A`]) {
      assert.equal(await c.serve(url), null, url);
    }
    await assert.rejects(c.compile(`${BASE}/%E0%A4%A.tsx`), (err) => err.status === 400);
    await assert.rejects(c.compile(path.join(TMP, 'outside.tsx')), (err) => err.status === 400);
  });
});

describe('keeping compiled designs current', () => {
  test('tokens.ts changing recompiles every design that uses it, and nothing else changes address', async () => {
    const c = fresh();
    const tile = await c.compile('runs/r1/a/Tile.demo.tsx');
    const button = await c.compile('components/Button/Button.demo.tsx');
    put('tokens.ts', 'export const motionTokens = { durationFast: "90ms" };\n');
    const affected = c.invalidate(['tokens.ts']);
    assert.ok(affected.includes('runs/r1/a/Tile.demo.tsx'));
    assert.ok(!affected.includes('components/Button/Button.demo.tsx'));
    assert.notEqual((await c.compile('runs/r1/a/Tile.demo.tsx')).url, tile.url);
    assert.equal((await c.compile('components/Button/Button.demo.tsx')).url, button.url);
    put('tokens.ts', 'export const motionTokens = { durationFast: "120ms" };\n');
    c.invalidate(['tokens.ts']);
    assert.equal((await c.compile('runs/r1/a/Tile.demo.tsx')).url, tile.url);
  });

  test('a component edit changes the address of every design above it and tells who to reload', async () => {
    const told = [];
    const c = fresh({ onInvalidate: (e) => told.push(e) });
    const card = await c.compile('components/Card/Card.demo.tsx');
    const again = await c.compile('components/Card/Card.demo.tsx');
    assert.equal(again.url, card.url, 'compiling again changes nothing');
    put('components/Button/Button.tsx', BUTTON.replace('ds-button', 'ds-button ds-button-x'));
    c.invalidate(['components/Button/Button.tsx'], 'change');
    const next = await c.compile('components/Card/Card.demo.tsx');
    assert.notEqual(next.url, card.url);
    await new Promise((r) => setTimeout(r, 80));
    assert.deepEqual(told.at(-1), { files: ['components/Card/Card.demo.tsx'] });
    put('components/Button/Button.tsx', BUTTON);
    c.invalidate(['components/Button/Button.tsx'], 'change');
    assert.equal((await c.compile('components/Card/Card.demo.tsx')).url, card.url);
  });

  test('components that import each other compile, each pointing at the other', async () => {
    put('components/Ping/Ping.tsx', "import { Pong } from '@ds/Pong/Pong';\nexport function Ping({ n = 0 }: { n?: number }): any { return n > 1 ? null : <Pong n={n + 1} />; }\n");
    put('components/Pong/Pong.tsx', "import { Ping } from '@ds/Ping/Ping';\nexport function Pong({ n = 0 }: { n?: number }): any { return <Ping n={n + 1} />; }\n");
    put('components/Ping/Ping.demo.tsx', "import { Ping } from './Ping';\nexport default function Demo() { return <Ping />; }\n");
    const c = fresh();
    const out = await c.compile('components/Ping/Ping.demo.tsx');
    assert.deepEqual(out.problems, []);
    const ping = unitUrl((await c.serve(out.url)).body)[0];
    const pong = unitUrl((await c.serve(ping)).body)[0];
    assert.ok(pong.endsWith('/components/Pong/Pong.js'));
    assert.equal(unitUrl((await c.serve(pong)).body)[0], ping);
    assert.equal(ping.split('/')[2], pong.split('/')[2], 'a cycle shares one hash');
    assert.equal((await c.compile('components/Ping/Ping.demo.tsx')).url, out.url);
  });

  test('a module evicted from memory is compiled again when asked for', async () => {
    const c = fresh();
    const out = await c.compile('components/Button/Button.demo.tsx');
    c.close();
    const d = fresh();
    assert.ok(await d.serve(out.url), 'an address is enough to rebuild the same output');
    assert.equal(await d.serve(`${COMPILED_PREFIX}zzz/components/Button/Button.demo.js`), null);
    assert.equal(await d.serve('/elsewhere.js'), null);
  });

  test('the workspace watcher feeds invalidation, with no watcher of its own', async () => {
    const told = [];
    const c = fresh({ root: () => ROOT, follow: true, onInvalidate: (e) => told.push(e) });
    await c.compile('components/Card/Card.demo.tsx');
    let emit = null;
    const fake = (_root, _opts, cb) => {
      emit = cb;
      return { on() {}, close() {} };
    };
    const stop = watchWorkspace(() => {}, { watch: fake });
    try {
      emit('change', path.join('components', 'Card', 'Card.css'));
      await new Promise((r) => setTimeout(r, 80));
      assert.deepEqual(told.at(-1), { files: ['components/Card/Card.demo.tsx'] });
      const n = told.length;
      emit('rename', path.join('runs', '.blobs', 'abc'));
      await new Promise((r) => setTimeout(r, 80));
      assert.equal(told.length, n);
    } finally {
      stop();
    }
  });

  test('memory is bounded', () => {
    const cache = lru(3, (v) => v.length, 10);
    for (const k of ['a', 'b', 'c', 'd']) cache.set(k, 'xx');
    assert.equal(cache.size, 3);
    assert.equal(cache.has('a'), false);
    cache.get('b');
    cache.set('e', 'xxxxxx');
    assert.ok(cache.bytes <= 10);
    assert.equal(cache.has('b'), true, 'the most recently used stays');
    assert.deepEqual(sccs(['a', 'b', 'c'], (v) => ({ a: ['b'], b: ['a'], c: ['a'] })[v]).map((g) => g.sort().join('')), ['ab', 'c']);
    const c = fresh();
    assert.ok(Object.values(c.sizes()).every((n) => Number.isFinite(n)));
  });

  test('compile time', async (t) => {
    const c = fresh();
    const runs = 12;
    for (let i = 0; i < runs; i++) {
      put(`runs/t${i}/a/V.tsx`, `import { Card } from '@ds/Card/Card';\nimport { Heart, Bell } from 'lucide-react';\nimport './V.css';\nexport function V() { return <section className="ds-v"><Heart /><Bell />${i}<Card title="t" /></section>; }\n`);
      put(`runs/t${i}/a/V.css`, '.ds-v { gap: var(--space-2); }\n');
      put(`runs/t${i}/a/V.demo.tsx`, "import { V } from './V';\nexport default function Demo() { return <V />; }\n");
    }
    const ms = [];
    for (let i = 0; i < runs; i++) {
      const out = await c.compile(`runs/t${i}/a/V.demo.tsx`);
      assert.deepEqual(out.problems, []);
      ms.push(out.ms);
    }
    ms.sort((a, b) => a - b);
    t.diagnostic(`median compile of a new variant: ${ms[Math.floor(ms.length / 2)].toFixed(1)} ms, median build: ${c.medianMs().toFixed(1)} ms, builds ${c.stats.builds}, cache hits ${c.stats.hits}`);
  });
});

describe('which file an entry names', () => {
  test('an absolute path inside the workspace is a file on Linux and macOS, not an address', () => {
    const root = '/home/u/ws';
    const base = '/@fs/home/u/ws';
    const p = path.posix;
    assert.equal(entryPathOf('/home/u/ws/runs/r1/a/A.demo.tsx', { root, base, p }), '/home/u/ws/runs/r1/a/A.demo.tsx');
    assert.equal(entryPathOf('/@fs/home/u/ws/components/B/B.tsx?import', { root, base, p }), '/home/u/ws/components/B/B.tsx');
    assert.equal(entryPathOf('components/B/B.tsx', { root, base, p }), '/home/u/ws/components/B/B.tsx');
    assert.equal(entryPathOf('/workspace/components/B/B.tsx', { root: '/srv/flipbook/workspace', base: '/workspace', p }), '/srv/flipbook/workspace/components/B/B.tsx');
    for (const bad of ['/home/u/other/A.tsx', '/home/u/ws', '/@fs/home/u/ws/../x.tsx', '../x.tsx', '/src/main.tsx', '']) {
      assert.throws(() => entryPathOf(bad, { root, base, p }), (err) => err.status === 400, bad);
    }
  });

  test('on Windows, a drive path in any case is a file and an address still works', () => {
    const root = 'C:\\Users\\u\\ws';
    const base = '/@fs/C:/Users/u/ws';
    const p = path.win32;
    assert.equal(entryPathOf('C:\\Users\\u\\ws\\runs\\r1\\a\\A.demo.tsx', { root, base, p }), 'C:\\Users\\u\\ws\\runs\\r1\\a\\A.demo.tsx');
    assert.equal(entryPathOf('c:/users/u/WS/components/B/B.tsx', { root, base, p }), 'c:\\users\\u\\WS\\components\\B\\B.tsx');
    assert.equal(entryPathOf('/@fs/C:/Users/u/ws/components/B/B.tsx', { root, base, p }), 'C:\\Users\\u\\ws\\components\\B\\B.tsx');
    for (const bad of ['C:\\Users\\u\\other\\A.tsx', 'D:\\Users\\u\\ws\\A.tsx', '/src/main.tsx']) {
      assert.throws(() => entryPathOf(bad, { root, base, p }), (err) => err.status === 400, bad);
    }
  });

  test('compileNow takes the absolute path of the file it compiles', async () => {
    const c = fresh();
    const [out] = await c.compileNow([path.join(ROOT, 'components/Button/Button.demo.tsx')]);
    assert.deepEqual(out.problems, []);
    assert.ok(out.url.endsWith('/components/Button/Button.demo.js'));
  });
});

describe('each missing component is its own problem', () => {
  test('every unresolved @ds import names what it misses, whatever comes first', async () => {
    put('runs/m1/a/M.tsx', "import { One } from '@ds/NopeOne/NopeOne';\nimport { Two } from '@ds/NopeTwo/NopeTwo';\nimport { Gone } from './Gone';\nexport function M() { return <div><One /><Two /><Gone /></div>; }\n");
    put('runs/m1/a/M.demo.tsx', "import { M } from './M';\nexport default function Demo() { return <M />; }\n");
    const { problems } = await fresh().compile('runs/m1/a/M.demo.tsx');
    const ds = problems.filter((p) => /"@ds\//.test(p.message));
    assert.equal(ds.length, 2);
    assert.ok(ds.every((p) => p.missing?.length), JSON.stringify(problems));
    assert.ok(ds.some((p) => p.missing.includes('NopeTwo')));
    assert.equal(problems.find((p) => /"\.\/Gone"/.test(p.message)).missing, undefined);
  });
});

describe('what a change tells the open tabs', () => {
  test('a design that failed is told again only when its own files or what it misses change, and is forgotten once deleted', async () => {
    put('runs/f1/a/F.tsx', "import { Later } from './Later';\nexport function F() { return <Later />; }\n");
    put('runs/f1/a/F.demo.tsx', "import { F } from './F';\nexport default function Demo() { return <F />; }\n");
    const c = fresh();
    assert.ok((await c.compile('runs/f1/a/F.demo.tsx')).problems.length);
    assert.ok(!c.invalidate(['components/Card/Card.css'], 'change').includes('runs/f1/a/F.demo.tsx'), 'an unrelated edit does not wake it');
    assert.ok(!c.invalidate(['tokens.ts'], 'change').includes('runs/f1/a/F.demo.tsx'));
    put('runs/f1/a/Later.tsx', 'export function Later() { return null; }\n');
    assert.ok(c.invalidate(['runs/f1/a/Later.tsx'], 'rename').includes('runs/f1/a/F.demo.tsx'), 'the file it missed arriving wakes it');
    assert.deepEqual((await c.compile('runs/f1/a/F.demo.tsx')).problems, []);
    fs.rmSync(path.join(ROOT, 'runs/f1'), { recursive: true, force: true });
    assert.ok(c.invalidate(['runs/f1/a/F.demo.tsx'], 'rename').includes('runs/f1/a/F.demo.tsx'), 'its deletion is told once');
    assert.ok(!c.invalidate(['runs/f1/a/F.demo.tsx'], 'rename').includes('runs/f1/a/F.demo.tsx'), 'and then it is forgotten');
  });

  test('a design is told when a module it uses changes even after that module left memory', async () => {
    const c = fresh();
    await c.compile('components/Card/Card.demo.tsx');
    assert.ok(c.invalidate(['components/Button/Button.tsx'], 'change').includes('components/Card/Card.demo.tsx'));
    assert.ok(c.invalidate(['components/Button/Button.tsx'], 'change').includes('components/Card/Card.demo.tsx'), 'the Button module is gone from memory, and the design is still told');
  });
});

describe('bare imports in an installed package', () => {
  const HOME = path.join(TMP, 'installed');
  const PROJECT = path.join(HOME, 'node_modules', 'flipbook');
  const pkg = (dir, manifest, code) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version: '1.0.0', main: 'index.js', ...manifest }));
    if (code) fs.writeFileSync(path.join(dir, 'index.js'), code);
  };

  before(() => {
    pkg(PROJECT, { name: 'flipbook', dependencies: { motion: '1.0.0' } });
    pkg(path.join(HOME, 'node_modules', 'motion'), { name: 'motion', dependencies: { inner: '1.0.0' } }, "export { inner as hoisted } from 'inner';\n");
    pkg(path.join(HOME, 'node_modules', 'inner'), { name: 'inner' }, "export const inner = 'from a Flipbook dependency';\n");
    pkg(path.join(HOME, 'node_modules', 'neighbor'), { name: 'neighbor' }, "export const neighbor = 'not Flipbook';\n");
    put('runs/pkg1/a/Hoisted.demo.tsx', "import { hoisted } from 'motion';\nexport default function Demo() { return <p>{hoisted}</p>; }\n");
    put('runs/pkg1/b/Neighbor.demo.tsx', "import { neighbor } from 'neighbor';\nexport default function Demo() { return <p>{neighbor}</p>; }\n");
  });

  test('a package Flipbook ships, with a dependency npm hoisted above it, still resolves', async () => {
    const c = fresh({ projectRoot: PROJECT });
    const out = await c.compile('runs/pkg1/a/Hoisted.demo.tsx');
    assert.deepEqual(out.problems, []);
    assert.match((await c.serve(out.url)).body, /from a Flipbook dependency/);
  });

  test('a package next to Flipbook that neither Flipbook nor the workspace has is not installed', async () => {
    const c = fresh({ projectRoot: PROJECT });
    const out = await c.compile('runs/pkg1/b/Neighbor.demo.tsx');
    assert.equal(out.url, null);
    assert.match(out.problems[0].message, /The package "neighbor".* is not installed/);
  });
});

describe('packages the workspace installs', () => {
  const pkg = (dir, manifest, code) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version: '1.0.0', main: 'index.js', ...manifest }));
    if (code) fs.writeFileSync(path.join(dir, 'index.js'), code);
  };

  test('a design imports any package installed in the workspace, sharing React with the app', async () => {
    pkg(path.join(ROOT, 'node_modules', 'icons-anywhere'), { name: 'icons-anywhere' }, "import { createElement } from 'react';\nexport const Acorn = () => createElement('svg', { 'data-icon': 'acorn-from-the-workspace' });\n");
    put('runs/ws1/a/Uses.demo.tsx', "import { Acorn } from 'icons-anywhere';\nexport default function Demo() { return <Acorn />; }\n");
    const c = fresh();
    const out = await c.compile('runs/ws1/a/Uses.demo.tsx');
    assert.deepEqual(out.problems, []);
    const body = (await c.serve(out.url)).body;
    assert.match(body, /acorn-from-the-workspace/);
    assert.doesNotMatch(body, /function createElement/);
    assert.ok(!out.deps.some((d) => d.includes('node_modules') || d === 'package.json'), 'package files are not listed as the design\'s own files');
  });

  test('a package stylesheet, imported by the design or by the package itself, becomes a style of the design', async () => {
    pkg(path.join(ROOT, 'node_modules', 'styled-pick'), { name: 'styled-pick' }, "import './own.css';\nexport const Pick = () => null;\n");
    fs.writeFileSync(path.join(ROOT, 'node_modules', 'styled-pick', 'own.css'), '.pick-own { color: red; }\n');
    fs.writeFileSync(path.join(ROOT, 'node_modules', 'styled-pick', 'theme.css'), '.pick-theme { color: blue; }\n');
    put('runs/ws4/a/Styled.demo.tsx', "import { Pick } from 'styled-pick';\nimport 'styled-pick/theme.css';\nexport default function Demo() { return <Pick />; }\n");
    const out = await fresh().compile('runs/ws4/a/Styled.demo.tsx');
    assert.deepEqual(out.problems, []);
    const text = out.styles.map((s) => s.url).join('\n');
    assert.match(text, /styled-pick\/own\.css/);
    assert.match(text, /styled-pick\/theme\.css/);
  });

  test('a linked package (a workspace package or npm link) compiles from where it really is', async () => {
    const real = path.join(TMP, 'linked-src', 'ui');
    fs.mkdirSync(real, { recursive: true });
    fs.writeFileSync(path.join(real, 'package.json'), JSON.stringify({ name: '@acme/linked-ui', version: '1.0.0', main: 'index.js' }));
    fs.writeFileSync(path.join(real, 'index.js'), "export const linked = 'from a linked package';\n");
    fs.mkdirSync(path.join(ROOT, 'node_modules', '@acme'), { recursive: true });
    fs.symlinkSync(real, path.join(ROOT, 'node_modules', '@acme', 'linked-ui'), 'junction');
    put('runs/ws5/a/Linked.demo.tsx', "import { linked } from '@acme/linked-ui';\nexport default function Demo() { return <p>{linked}</p>; }\n");
    const c = fresh();
    const out = await c.compile('runs/ws5/a/Linked.demo.tsx');
    assert.deepEqual(out.problems, []);
    assert.match((await c.serve(out.url)).body, /from a linked package/);
  });

  test('a name the package does not export is a compile problem', async () => {
    pkg(path.join(ROOT, 'node_modules', 'few-icons'), { name: 'few-icons' }, "export const Acorn = () => null;\n");
    put('runs/ws3/a/Typo.demo.tsx', "import { Acron } from 'few-icons';\nexport default function Demo() { return <Acron />; }\n");
    const out = await fresh().compile('runs/ws3/a/Typo.demo.tsx');
    assert.equal(out.url, null);
    assert.match(out.problems[0].message, /Acron/);
  });

  test('installing a missing package makes the design draw again', async () => {
    put('runs/ws2/a/Late.demo.tsx', "import { late } from 'installed-later';\nexport default function Demo() { return <p>{late}</p>; }\n");
    const c = fresh();
    const before = await c.compile('runs/ws2/a/Late.demo.tsx');
    assert.equal(before.url, null);
    pkg(path.join(ROOT, 'node_modules', 'installed-later'), { name: 'installed-later' }, "export const late = 'now installed';\n");
    fs.writeFileSync(path.join(ROOT, 'node_modules', '.package-lock.json'), JSON.stringify({ stamp: Date.now() }));
    const after = await c.compile('runs/ws2/a/Late.demo.tsx');
    assert.deepEqual(after.problems, []);
    assert.match((await c.serve(after.url)).body, /now installed/);
  });
});

describe('packages in every shape a real one comes in', () => {
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof text === 'string' ? text : JSON.stringify(text));
  };
  const pkg = (base, name, manifest, files) => {
    const dir = path.join(base, 'node_modules', ...name.split('/'));
    write(path.join(dir, 'package.json'), { name, version: '1.0.0', main: 'index.js', ...manifest });
    for (const [f, text] of Object.entries(files)) write(path.join(dir, f), text);
    return dir;
  };

  test('a CommonJS package that requires React gets the shared React, not a require that throws', async () => {
    pkg(ROOT, 'cjs-hook', {}, { 'index.js': "const React = require('react');\nconst { jsx } = require('react/jsx-runtime');\nexports.useCount = () => React.useState(0);\nexports.Box = () => jsx('div', { children: 'cjs box' });\n" });
    put('runs/sh1/a/Cjs.demo.tsx', "import { useCount, Box } from 'cjs-hook';\nexport default function Demo() { const [n] = useCount(); return <><Box />{n}</>; }\n");
    const c = fresh();
    const out = await c.compile('runs/sh1/a/Cjs.demo.tsx');
    assert.deepEqual(out.problems, []);
    const body = (await c.serve(out.url)).body;
    assert.doesNotMatch(body, /__require\("react/);
    assert.match(body, /from ["']react["']/);
    assert.match(body, /from ["']react\/jsx-runtime["']/);
  });

  test('a package import nothing can resolve is a problem, not a module that fails to load; an optional require is left alone', async () => {
    pkg(ROOT, 'needs-gone', {}, { 'index.js': "export { gone } from 'gone-dependency';\n" });
    pkg(ROOT, 'optional-req', {}, { 'index.js': "let x = null;\ntry { x = require('optional-native'); } catch {}\nexports.ok = 'optional ok';\n" });
    put('runs/sh2/a/Gone.demo.tsx', "import { gone } from 'needs-gone';\nexport default function Demo() { return <p>{gone}</p>; }\n");
    put('runs/sh2/b/Opt.demo.tsx', "import { ok } from 'optional-req';\nexport default function Demo() { return <p>{ok}</p>; }\n");
    const c = fresh();
    const gone = await c.compile('runs/sh2/a/Gone.demo.tsx');
    assert.equal(gone.url, null);
    assert.match(gone.problems[0].message, /The package "gone-dependency", imported by ".*needs-gone.*", is not installed/);
    const opt = await c.compile('runs/sh2/b/Opt.demo.tsx');
    assert.deepEqual(opt.problems, []);
  });

  test('each way an import can be wrong says what is wrong', async () => {
    pkg(ROOT, 'has-exports', { exports: { '.': './index.js' } }, { 'index.js': 'export const a = 1;\n', 'private.js': 'export const p = 1;\n' });
    const cases = {
      Sub: ["has-exports/private.js", /is not a file the installed package "has-exports" offers/],
      Case: ["Has-Exports", /Package names are case-sensitive: did you mean "has-exports"/],
      Builtin: ['fs', /is a Node.js module, which a browser does not have/],
      Node: ['node:path', /is a Node.js module/],
      Url: ['https://esm.sh/clsx', /is a web address/],
      Climb: ['has-exports/../../tokens.ts', /Failed to resolve import/],
    };
    const c = fresh();
    for (const [name, [spec, message]] of Object.entries(cases)) {
      put(`runs/sh3/${name}/${name}.demo.tsx`, `import x from '${spec}';\nexport default function Demo() { return <p>{String(x)}</p>; }\n`);
      const out = await c.compile(`runs/sh3/${name}/${name}.demo.tsx`);
      assert.equal(out.url, null, name);
      assert.match(out.problems[0].message, message, name);
    }
  });

  test('a package\'s own assets and process.env reads work in a browser', async () => {
    pkg(ROOT, 'with-logo', {}, { 'index.js': "import logo from './logo.svg';\nexport const src = logo;\nexport const debug = process.env.DEBUG ? 'debug' : 'quiet';\nexport const g = typeof global;\n", 'logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>' });
    put('runs/sh4/a/Logo.demo.tsx', "import { src, debug } from 'with-logo';\nexport default function Demo() { return <img src={src} alt={debug} />; }\n");
    const c = fresh();
    const out = await c.compile('runs/sh4/a/Logo.demo.tsx');
    assert.deepEqual(out.problems, []);
    const body = (await c.serve(out.url)).body;
    assert.match(body, /"\/ws\/node_modules\/with-logo\/logo\.svg"/);
    assert.doesNotMatch(body, /process\.env/);
    assert.doesNotMatch(body, /typeof global\b/);
  });

  describe('a workspace inside the app repository, with node_modules above it', () => {
    const REPO = path.join(TMP, 'app-repo');
    const WS = path.join(REPO, '.flipbook');
    const above = () => fresh({ root: WS, base: '/ws' });

    before(() => {
      pkg(REPO, 'css-above', {}, { 'index.js': "import './own.css';\nexport const tag = 'css-above';\n", 'own.css': "@import './more.css';\n@import 'css-base/base.css';\n.own { background: url('./dot.png'); }\n", 'more.css': '.more { color: red; }\n', 'dot.png': 'png-bytes' });
      pkg(REPO, 'css-base', {}, { 'base.css': '.base { color: blue; }\n' });
      write(path.join(WS, 'runs', 'up1', 'a', 'Above.demo.tsx'), "import { tag } from 'css-above';\nexport default function Demo() { return <p className=\"own\">{tag}</p>; }\n");
    });

    test('its stylesheets are served, with their @imports and images', async () => {
      const c = above();
      const out = await c.compile('runs/up1/a/Above.demo.tsx');
      assert.deepEqual(out.problems, []);
      assert.ok(out.styles.length > 0);
      for (const s of out.styles) {
        assert.doesNotMatch(s.url, /\.\./);
        const served = await c.serve(s.url);
        assert.ok(served, s.url);
        assert.match(served.body, /\.more \{ color: red; \}/);
        assert.match(served.body, /\.base \{ color: blue; \}/);
        assert.match(served.body, /data:image\/png;base64,/);
      }
      assert.ok(await c.serve(out.url));
    });

    test('upgrading a package above the workspace draws the new version', async () => {
      pkg(REPO, 'grows', {}, { 'index.js': "export const v = 'V1';\n" });
      write(path.join(WS, 'runs', 'up2', 'a', 'Grows.demo.tsx'), "import { v } from 'grows';\nexport default function Demo() { return <p>{v}</p>; }\n");
      const c = above();
      const first = await c.compile('runs/up2/a/Grows.demo.tsx');
      assert.match((await c.serve(first.url)).body, /V1/);
      await new Promise((go) => setTimeout(go, 20));
      pkg(REPO, 'grows', { version: '2.0.0' }, { 'index.js': "export const v = 'V2';\n" });
      const second = await c.compile('runs/up2/a/Grows.demo.tsx');
      assert.notEqual(second.url, first.url);
      assert.match((await c.serve(second.url)).body, /V2/);
    });
  });

  test('editing a linked package draws the edit', async () => {
    const real = path.join(TMP, 'linked-edit');
    write(path.join(real, 'package.json'), { name: 'linked-edit', version: '1.0.0', main: 'index.js' });
    write(path.join(real, 'index.js'), "export const v = 'LIB-V1';\n");
    fs.mkdirSync(path.join(ROOT, 'node_modules'), { recursive: true });
    fs.symlinkSync(real, path.join(ROOT, 'node_modules', 'linked-edit'), 'junction');
    put('runs/sh5/a/Linked.demo.tsx', "import { v } from 'linked-edit';\nexport default function Demo() { return <p>{v}</p>; }\n");
    const c = fresh();
    const first = await c.compile('runs/sh5/a/Linked.demo.tsx');
    assert.match((await c.serve(first.url)).body, /LIB-V1/);
    await new Promise((go) => setTimeout(go, 20));
    write(path.join(real, 'index.js'), "export const v = 'LIB-V2';\n");
    const second = await c.compile('runs/sh5/a/Linked.demo.tsx');
    assert.match((await c.serve(second.url)).body, /LIB-V2/);
  });
});

test('a workspace whose whole node_modules folder is a link still bundles packages and their dependencies', async () => {
  const REPO = path.join(TMP, 'linked-modules');
  const real = path.join(TMP, 'linked-modules-store', 'node_modules');
  const add = (name, files) => {
    const dir = path.join(real, ...name.split('/'));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0', main: 'index.js' }));
    for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), text);
  };
  add('picker', { 'index.js': "import { tz } from '@zone/tz';\nimport './style.css';\nexport const label = 'picker ' + tz;\n", 'style.css': '.picker { color: green; }\n' });
  add('@zone/tz', { 'index.js': "export const tz = 'UTC';\n" });
  fs.mkdirSync(path.join(REPO, '.flipbook', 'runs', 'lm', 'a'), { recursive: true });
  fs.symlinkSync(real, path.join(REPO, 'node_modules'), 'junction');
  fs.writeFileSync(path.join(REPO, '.flipbook', 'runs', 'lm', 'a', 'Pick.demo.tsx'), "import { label } from 'picker';\nexport default function Demo() { return <p>{label}</p>; }\n");
  const c = fresh({ root: path.join(REPO, '.flipbook') });
  const out = await c.compile('runs/lm/a/Pick.demo.tsx');
  assert.deepEqual(out.problems, []);
  assert.match((await c.serve(out.url)).body, /UTC/);
  assert.match((await c.serve(out.styles[0].url)).body, /\.picker \{ color: green; \}/);
});

describe('review follow-ups', () => {
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof text === 'string' ? text : JSON.stringify(text));
  };

  test('a monorepo package that depends on another linked package compiles from both folders', async () => {
    const MONO = path.join(TMP, 'mono');
    write(path.join(MONO, 'libs', 'utils', 'package.json'), { name: '@acme/utils', version: '1.0.0', main: 'index.js' });
    write(path.join(MONO, 'libs', 'utils', 'index.js'), "export const shout = (s) => s.toUpperCase();\n");
    write(path.join(MONO, 'libs', 'ui', 'package.json'), { name: '@acme/ui', version: '1.0.0', main: 'index.js' });
    write(path.join(MONO, 'libs', 'ui', 'index.js'), "import { shout } from '@acme/utils';\nexport const title = shout('from the monorepo');\n");
    fs.mkdirSync(path.join(MONO, 'libs', 'ui', 'node_modules', '@acme'), { recursive: true });
    fs.symlinkSync(path.join(MONO, 'libs', 'utils'), path.join(MONO, 'libs', 'ui', 'node_modules', '@acme', 'utils'), 'junction');
    fs.mkdirSync(path.join(MONO, 'app', 'node_modules', '@acme'), { recursive: true });
    fs.symlinkSync(path.join(MONO, 'libs', 'ui'), path.join(MONO, 'app', 'node_modules', '@acme', 'ui'), 'junction');
    write(path.join(MONO, 'app', '.flipbook', 'runs', 'mo', 'a', 'Mono.demo.tsx'), "import { title } from '@acme/ui';\nexport default function Demo() { return <p>{title}</p>; }\n");
    const c = fresh({ root: path.join(MONO, 'app', '.flipbook') });
    const out = await c.compile('runs/mo/a/Mono.demo.tsx');
    assert.deepEqual(out.problems, []);
    assert.match((await c.serve(out.url)).body, /toUpperCase/);
  });

  test('installing a package Flipbook also ships makes the design use the workspace copy', async () => {
    put('runs/rv1/a/Mo.demo.tsx', "import * as m from 'motion';\nexport default function Demo() { return <p>{String(Object.keys(m).length)}</p>; }\n");
    const c = fresh();
    const first = await c.compile('runs/rv1/a/Mo.demo.tsx');
    assert.deepEqual(first.problems, []);
    assert.doesNotMatch((await c.serve(first.url)).body, /WORKSPACE-MOTION/);
    await new Promise((go) => setTimeout(go, 20));
    write(path.join(ROOT, 'node_modules', 'motion', 'package.json'), { name: 'motion', version: '99.0.0', main: 'index.js' });
    write(path.join(ROOT, 'node_modules', 'motion', 'index.js'), "export const marker = 'WORKSPACE-MOTION';\n");
    const second = await c.compile('runs/rv1/a/Mo.demo.tsx');
    assert.match((await c.serve(second.url)).body, /WORKSPACE-MOTION/);
    fs.rmSync(path.join(ROOT, 'node_modules', 'motion'), { recursive: true, force: true });
  });
});

test('an @import keeps its layer, supports and media, and one in a comment stays there', () => {
  put('components/Lay/base.css', '.ds-lay-base { color: red; }\n');
  put('components/Lay/grid.css', '.ds-lay-grid { display: grid; }\n');
  put('components/Lay/Lay.css', '/* @import url("https://fonts.example/a.css"); */\n@import "./base.css" layer(base);\n@import "./grid.css" layer supports(display: grid) screen and (min-width: 40rem);\n.ds-lay { color: blue; }\n');
  const out = cssText(designCss(path.join(ROOT, 'components/Lay/Lay.css'), { root: ROOT, base: BASE }));
  assert.match(out, /@layer base \{\n\.ds-lay-base/);
  assert.match(out, /@media screen and \(min-width: 40rem\) \{\n@supports \(display: grid\) \{\n@layer \{\n\.ds-lay-grid/);
  assert.match(out, /^\/\* @import url\("https:\/\/fonts\.example\/a\.css"\); \*\//);
  transform({ filename: 'Lay.css', code: Buffer.from(out) });
});
