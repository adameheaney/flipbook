import { put, resetRoot, ROOT } from './setup.js';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import * as S from '../server/store.js';
import { createFlipbook } from '../server/handlers.js';
import { moduleBase } from '../server/workspace.js';
import { importMap, shimOf } from '../server/compile/sharedModules.js';
import { activeCompiler, SHARED } from '../server/compile/compiler.js';
import { compileFinding } from '../server/rounds/generate.js';
import { iconsReady } from '../server/checks/lint.js';
import { sampleFiles } from './fixtures/sample.js';
import { putFolder } from './fixtures/folder.js';

const BUTTON = "import './Button.css';\nexport function Button({ label }: { label: string }) {\n  return <button className=\"ds-button\">{label}</button>;\n}\n";
const DEMO = "import { Button } from './Button';\nexport default function Demo() { return <Button label=\"Go\" />; }\n";
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

function folder(runId, variant, name, change = (files) => files) {
  const made = sampleFiles(name, 0, false);
  putFolder(runId, variant, change({ ...made.files }), made.spec);
  return { runId, variant, notes: 'A plain take for the test.' };
}

describe('compiled designs on a plain node:http server', () => {
  let server;
  let flipbook;
  let base;

  before(async () => {
    resetRoot();
    await iconsReady;
    put('tokens.ts', 'export const motionTokens = {};\n');
    put('components/Button/Button.tsx', BUTTON);
    put('components/Button/Button.css', '.ds-button { background: url(./logo.png); }\n');
    put('components/Button/Button.demo.tsx', DEMO);
    fs.writeFileSync(path.join(ROOT, 'components/Button/logo.png'), PNG);
    flipbook = createFlipbook({ version: 't' });
    server = http.createServer((req, res) => flipbook.handle(req, res));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    flipbook.listening(server.address());
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    flipbook.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  });

  const get = (url, headers = {}) => fetch(`${base}${url}`, { headers });
  const compiled = async (entry, headers) => {
    const res = await get(`/api/compiled?entry=${encodeURIComponent(entry)}`, headers);
    return { status: res.status, body: await res.json() };
  };

  test('createFlipbook makes its compiler the one tools write through, and lets it go on close', () => {
    assert.equal(activeCompiler(), flipbook.compiler);
  });

  test('every shared module has a shim, and the import map points at each', async () => {
    assert.deepEqual(importMap(), {
      imports: {
        react: '/__shared/react.js',
        'react/jsx-runtime': '/__shared/react-jsx-runtime.js',
        'react-dom': '/__shared/react-dom.js',
        'react-dom/client': '/__shared/react-dom-client.js',
        'motion/react': '/__shared/motion-react.js',
        '@flipbook/lucide-core': '/__shared/lucide-core.js',
        '@flow': '/__shared/-flow.js',
      },
    });
    for (const spec of SHARED) {
      const res = await get(importMap().imports[spec]);
      assert.equal(res.status, 200, spec);
      assert.equal(res.headers.get('content-type'), 'text/javascript');
      const body = await res.text();
      assert.ok(body.startsWith(`const __flipbookModule = window.__flipbookShared[${JSON.stringify(spec)}];`), spec);
    }
    const react = await (await get('/__shared/react.js')).text();
    assert.match(react, /^export default __flipbookModule\.default \?\? __flipbookModule;$/m);
    assert.match(react, /export const \{[^}]*\buseState\b[^}]*\} = __flipbookModule;/);
    assert.doesNotMatch(react, /module\.exports/);
    const jsx = await (await get('/__shared/react-jsx-runtime.js')).text();
    assert.match(jsx, /export const \{ Fragment, jsx, jsxs \} = __flipbookModule;/);
    const motion = await (await get('/__shared/motion-react.js')).text();
    assert.doesNotMatch(motion, /export default/);
    assert.match(motion, /\bAnimatePresence\b/);
    assert.equal((await (await get('/__shared/lucide-core.js')).text()).split('\n')[1], 'export const { createLucideIcon } = __flipbookModule;');
    assert.equal((await (await get('/__shared/-flow.js')).text()).split('\n')[1], 'export const { useFlow, useGo } = __flipbookModule;');
    assert.equal((await get('/__shared/nothing.js')).status, 404);
    assert.equal(shimOf('x', { names: [], hasDefault: false }), 'const __flipbookModule = window.__flipbookShared["x"];\n');
  });

  test('/api/compiled compiles a workspace path or a base address, and /__c serves the module for good', async () => {
    const { status, body } = await compiled('components/Button/Button.demo.tsx');
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body).sort(), ['css', 'problems', 'styles', 'url']);
    assert.deepEqual(body.problems, []);
    assert.match(body.url, /^\/__c\/[\w-]+\/components\/Button\/Button\.demo\.js$/);
    assert.deepEqual(body.css, [path.join(ROOT, 'components/Button/Button.css').replace(/\\/g, '/')]);
    assert.equal(body.styles.length, 1);
    assert.equal(body.styles[0].id, body.css[0]);
    assert.match(body.styles[0].url, /^\/__c\/[\w-]+\/components\/Button\/Button\.css$/);
    const sheet = await get(body.styles[0].url);
    assert.equal(sheet.status, 200);
    assert.equal(sheet.headers.get('content-type'), 'text/css');
    assert.equal(sheet.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    const sheetCode = await sheet.text();
    assert.ok(sheetCode.includes('.ds-button'));
    const byAddress = await compiled(`${moduleBase()}/components/Button/Button.demo.tsx`);
    assert.equal(byAddress.body.url, body.url);
    const mod = await get(body.url);
    assert.equal(mod.status, 200);
    assert.equal(mod.headers.get('content-type'), 'text/javascript');
    assert.equal(mod.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    const code = await mod.text();
    assert.match(code, /from "react\/jsx-runtime"/);
    const button = [...code.matchAll(/from "(\/__c\/[^"]+)"/g)].map((m) => m[1]);
    assert.equal(button.length, 1);
    assert.ok(button[0].endsWith('/components/Button/Button.js'));
    assert.ok(sheetCode.includes(`${moduleBase()}/components/Button/logo.png`), 'CSS urls point at the served workspace file');
    const unknown = await get('/__c/aaaaaaaaaaaa/components/Nope/Nope.js');
    assert.equal(unknown.status, 404);
    assert.equal(unknown.headers.get('cache-control'), 'no-store');
  });

  test('/api/compiled says what is wrong with a design, and refuses what is not a workspace design', async () => {
    put('components/Bad/Bad.tsx', 'export function Bad() { return <div>; }\n');
    const bad = await compiled('components/Bad/Bad.tsx');
    assert.equal(bad.status, 200);
    assert.equal(bad.body.url, null);
    assert.equal(bad.body.problems[0].file, 'components/Bad/Bad.tsx');
    assert.equal(bad.body.problems[0].line, 1);
    assert.equal((await compiled('components/Gone/Gone.tsx')).status, 404);
    assert.equal((await compiled('/src/main.tsx')).status, 400);
    assert.equal((await compiled('../outside.tsx')).status, 400);
    const cross = await compiled('components/Button/Button.demo.tsx', { 'Sec-Fetch-Site': 'cross-site' });
    assert.equal(cross.status, 403);
    assert.deepEqual(cross.body, { error: 'This request did not come from Flipbook.' });
    for (const url of ['/__shared/react.js', '/__c/aaaaaaaaaaaa/x.js', `${moduleBase()}/components/Button/logo.png`]) {
      assert.equal((await get(url, { 'Sec-Fetch-Site': 'cross-site' })).status, 403, url);
    }
    const rebound = await new Promise((resolve) => {
      http.get({ host: '127.0.0.1', port: server.address().port, path: '/__shared/react.js', headers: { Host: 'evil.example:80' } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
    });
    assert.equal(rebound, 403);
  });

  test('load problems answer from the compiler', async () => {
    const at = `${moduleBase()}/components/Button/Button.demo.tsx`;
    assert.deepEqual(await (await get(`/api/load-problem?url=${encodeURIComponent(at)}`)).json(), { problem: null });
    const broken = await (await get(`/api/load-problem?url=${encodeURIComponent(`${moduleBase()}/components/Bad/Bad.tsx`)}`)).json();
    assert.equal(broken.problem.file, 'components/Bad/Bad.tsx');
    assert.deepEqual(await (await get(`/api/load-problem?url=${encodeURIComponent(`${moduleBase()}/components/Gone/Gone.tsx`)}`)).json(), { problem: null });
    assert.equal((await get('/api/load-problem?url=/src/main.tsx')).status, 400);
  });

  test('workspace images and fonts are served from the base address, and nothing else is', async () => {
    const png = await get(`${moduleBase()}/components/Button/logo.png`);
    assert.equal(png.status, 200);
    assert.equal(png.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await png.arrayBuffer()), PNG);
    assert.equal((await get(`${moduleBase()}/components/Button/Button.tsx`)).status, 404);
    assert.equal((await get(`${moduleBase()}/components/Button/missing.png`)).status, 404);
    assert.equal((await get(`${moduleBase()}/components/../../outside.png`)).status, 404);
    assert.equal((await get(`${moduleBase()}/components/%2e%2e/%2e%2e/outside.png`)).status, 404);
  });

  test('a file change tells the open tabs which compiled designs to reload', async () => {
    await compiled('components/Button/Button.demo.tsx');
    const controller = new AbortController();
    const res = await fetch(`${base}/api/events`, { signal: controller.signal });
    const reader = res.body.getReader();
    let text = '';
    while (!text.includes(': connected')) text += new TextDecoder().decode((await reader.read()).value);
    put('components/Button/Button.tsx', BUTTON.replace('ds-button', 'ds-button ds-button--new'));
    const told = () => text.split('\n\n').slice(0, -1).filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6))).find((d) => d.compiled?.files.includes('components/Button/Button.demo.tsx'));
    const deadline = Date.now() + 8000;
    while (!told() && Date.now() < deadline) {
      const chunk = await Promise.race([reader.read(), new Promise((r) => setTimeout(() => r(null), 500))]);
      if (chunk?.value) text += new TextDecoder().decode(chunk.value);
    }
    controller.abort();
    assert.deepEqual(Object.keys(told() || {}), ['compiled'], text);
    assert.deepEqual(Object.keys(told().compiled), ['files']);
  });

  describe('flipbook_write_variant', () => {
    let nextId = 1;
    const tool = async (name, args) => {
      const res = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method: 'tools/call', params: { name, arguments: args } }) });
      const { result } = await res.json();
      return JSON.parse(result.content.find((c) => c.type === 'text').text);
    };
    let runId;

    before(async () => {
      runId = (await tool('flipbook_start_round', { kind: 'component', name: 'Ticket', brief: 'A support ticket card.', count: 2, description: 'One support ticket.' })).runId;
    });

    test('a variant that compiles gets no compile finding', async () => {
      const out = await tool('flipbook_write_variant', folder(runId, 'a', 'Ticket'));
      assert.equal(out.status, 'ready');
      assert.equal(out.lint.filter((w) => w.rule === 'does-not-compile').length, 0, JSON.stringify(out.lint));
      assert.doesNotMatch(out.next, /does not compile/);
    });

    test('a variant that does not compile says so in the same call, and keeps the finding', async () => {
      const out = await tool('flipbook_write_variant', folder(runId, 'b', 'Ticket', (files) => ({ ...files, 'Ticket.tsx': `import { Extra } from './Extra';\nexport const extra = Extra;\n${files['Ticket.tsx']}` })));
      assert.equal(out.status, 'ready');
      const found = out.lint.filter((w) => w.rule === 'does-not-compile');
      assert.equal(found.length, 1, JSON.stringify(out.lint));
      assert.equal(found[0].file, 'Ticket.tsx');
      assert.match(found[0].text, /^it does not compile: Failed to resolve import "\.\/Extra" from "runs\/[^"]+\/b\/Ticket\.tsx"\. Does the file exist\? \(line 1\)$/);
      assert.match(out.next, /^It does not compile, so it cannot be drawn/);
      const stored = S.getRun(runId).variants.find((v) => v.id === 'b').warnings.filter((w) => w.rule === 'does-not-compile');
      assert.deepEqual(stored, [{ file: 'Ticket.tsx', rule: 'does-not-compile', text: found[0].text }]);
      const fixed = await tool('flipbook_write_variant', folder(runId, 'b', 'Ticket'));
      assert.equal(fixed.lint.filter((w) => w.rule === 'does-not-compile').length, 0, 'writing it again starts from a clean slate');
    });

    test('a component it uses that does not compile is named, and the variant gets no finding it cannot fix', async () => {
      put('components/Broken/Broken.tsx', 'export function Broken() { return <div>; }\n');
      const out = await tool('flipbook_write_variant', folder(runId, 'b', 'Ticket', (files) => ({ ...files, 'Ticket.tsx': `import { Broken } from '@ds/Broken/Broken';\nexport const broken = Broken;\n${files['Ticket.tsx']}` })));
      assert.equal(out.lint.filter((w) => w.rule === 'does-not-compile').length, 0, JSON.stringify(out.lint));
      assert.match(out.next, /^It cannot be drawn yet: Broken does not compile \(components\/Broken\/Broken\.tsx\)\. That is outside this variant, so writing it again does not fix it/);
      fs.rmSync(path.join(ROOT, 'components/Broken'), { recursive: true, force: true });
    });

    test('components that do not exist are left to the unknown-component finding, every one of them', async () => {
      const out = await tool('flipbook_write_variant', folder(runId, 'b', 'Ticket', (files) => ({ ...files, 'Ticket.tsx': `import { One } from '@ds/NopeOne/NopeOne';\nimport { Two } from '@ds/NopeTwo/NopeTwo';\nexport const both = [One, Two];\n${files['Ticket.tsx']}` })));
      assert.equal(out.lint.filter((w) => w.rule === 'does-not-compile').length, 0, JSON.stringify(out.lint));
      assert.doesNotMatch(out.next, /compile/);
    });
  });
});

describe('the compile finding', () => {
  test('is short, names the line, and keeps a file outside the variant whole', () => {
    assert.deepEqual(compileFinding({ file: 'runs/r1/a/A.tsx', line: 3, message: 'Transform failed with 1 error:\n[PARSE_ERROR] Unexpected token\n  frame' }, 'runs/r1/a'), { file: 'A.tsx', rule: 'does-not-compile', text: 'it does not compile: Unexpected token (line 3)' });
    assert.deepEqual(compileFinding({ file: 'components/Card/Card.tsx', message: 'x'.repeat(400) }, 'runs/r1/a'), { file: 'components/Card/Card.tsx', rule: 'does-not-compile', text: `it does not compile: ${'x'.repeat(200)}` });
    assert.equal(compileFinding({ message: '' }, 'runs/r1/a').text, 'it does not compile: the code could not be compiled');
  });
});
