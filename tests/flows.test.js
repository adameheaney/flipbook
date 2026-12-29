import { ROOT, resetRoot, put, read } from './setup.js';
import { test, describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import * as S from '../server/store.js';
import * as F from '../server/flows.js';
import { flowPath, pageAt } from '../server/flowPath.js';
import { apiHandlers } from '../server/api.js';
import { flowTool, flowsSummary } from '../server/mcp/flows.js';
import { topicOf, snapshot, TOPICS } from '../server/watch.js';

const START = { name: 'Getting started', size: 'phone', pages: [{ scene: 'Welcome', path: '/', next: [{ to: '/home', when: 'Ready' }] }, { scene: 'Home', path: '/home/' }], sample: { name: 'Maya' } };
const save = (id, flow) => {
  put(`flows/${id}.json`, flow);
  S.forget();
};
const scene = (name) => {
  put(`pages/${name}/${name}.tsx`, `export function ${name}() { return <p>${name}</p>; }\n`);
  put(`pages/${name}/${name}.demo.tsx`, `import { ${name} } from './${name}';\nexport default () => <${name} />;\n`);
  put(`pages/${name}/spec.json`, { status: 'approved', states: [], transitions: [] });
};
const round = (id, name, variants = ['a'], more = {}) => {
  put(`runs/${id}/run.json`, { id, kind: 'page', name, brief: 'New', picks: [], createdAt: '2026-12-01T00:00:00.000Z', variants: variants.map((v) => ({ id: v, status: 'ready' })), ...more });
  for (const v of variants) {
    put(`runs/${id}/${v}/${name}.tsx`, `export function ${name}() { return <p>New ${name}</p>; }\n`);
    put(`runs/${id}/${v}/${name}.demo.tsx`, `import { ${name} } from './${name}';\nexport default () => <${name} />;\n`);
    put(`runs/${id}/${v}/spec.json`, { states: [], transitions: [] });
  }
};

let server;
let base;
const flipbook = apiHandlers();
const post = async (route, body) => {
  const res = await fetch(`${base}/api/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, ...(await res.json()) };
};

before(async () => {
  server = http.createServer((req, res) => flipbook.handle(req, res, () => res.end()));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  flipbook.close();
  server.close();
});
beforeEach(() => {
  resetRoot();
  S.forget();
});

describe('addresses', () => {
  test('a link becomes the address of a page', () => {
    assert.equal(flowPath('/docs/'), '/docs');
    assert.equal(flowPath('/docs?tab=2#top'), '/docs');
    assert.equal(flowPath('help', '/docs/start'), '/docs/help');
    assert.equal(flowPath('/'), '/');
    assert.equal(flowPath('https://example.com/docs'), null);
    assert.equal(flowPath('//example.com/docs'), null);
    assert.equal(flowPath('mailto:a@b.c'), null);
    assert.equal(flowPath('http://'), null);
  });

  test('an exact address wins over an open one', () => {
    const pages = [{ path: '/plants/[id]' }, { path: '/plants/new' }];
    assert.equal(pageAt(pages, '/plants/new'), pages[1]);
    assert.equal(pageAt(pages, '/plants/7'), pages[0]);
    assert.equal(pageAt(pages, '/plants'), undefined);
    assert.equal(pageAt(pages, '/plants/7/edit'), undefined);
  });
});

describe('flow files', () => {
  test('a flow is read with its addresses tidied', () => {
    save('start', START);
    const [flow] = F.listFlows();
    assert.deepEqual(flow, { id: 'start', name: 'Getting started', size: 'phone', pages: [{ scene: 'Welcome', path: '/', next: [{ to: '/home', when: 'Ready' }] }, { scene: 'Home', path: '/home', next: [] }], sample: { name: 'Maya' } });
  });

  test('what cannot be read is left out and said', () => {
    save('odd', { name: 'Odd', size: 'watch', pages: [{ scene: 'sign in', path: '/' }, { scene: 'Home', path: 'home' }, { scene: 'Home', path: '/a' }, { scene: 'Welcome', path: '/a/' }, null], sample: { who: { deep: true }, ok: 1 } });
    const [flow] = F.listFlows();
    assert.deepEqual(flow.pages.map((p) => p.path), ['/a']);
    assert.deepEqual(flow.sample, { ok: 1 });
    assert.equal(flow.problems.length, 6);
  });

  test('a file that is not JSON is reported, and other names are not flows', () => {
    save('broken', '{ "name": ');
    save('Not a flow', START);
    assert.deepEqual(F.listFlows(), []);
    assert.deepEqual(S.unreadableFiles().map((f) => f.file), ['flows/broken.json']);
  });

  test('saving makes a file from the name, and changes only what is given', () => {
    assert.equal(F.saveFlow(START).id, 'getting-started');
    assert.throws(() => F.saveFlow(START), /already/);
    assert.throws(() => F.saveFlow({ name: 'Bad', pages: [] }), /Nothing was saved/);
    assert.throws(() => F.saveFlow({ name: 'x' }, '../tokens'), /name of a flow file/);
    F.saveFlow({ name: 'First run' }, 'getting-started');
    const now = JSON.parse(read('flows/getting-started.json'));
    assert.equal(now.name, 'First run');
    assert.equal(now.pages.length, 2);
    assert.deepEqual(now.sample, { name: 'Maya' });
  });

  test('renaming a scene renames it in the flows', async () => {
    scene('Welcome');
    save('start', START);
    assert.equal((await post('artifact/rename', { kind: 'page', name: 'Welcome', to: 'Hello' })).status, 200);
    assert.equal(F.getFlow('start').pages[0].scene, 'Hello');
    assert.equal((await post('history/undo', {})).status, 200);
    assert.equal(F.getFlow('start').pages[0].scene, 'Welcome');
  });

  test('changes to flows are followed', () => {
    assert.equal(topicOf('flows/start.json'), 'flows');
    const was = snapshot(ROOT);
    save('start', START);
    const now = snapshot(ROOT);
    assert.deepEqual(TOPICS.filter((t) => was[t] !== now[t]), ['flows']);
  });
});

describe('what the person does', () => {
  test('deleting a flow keeps its scenes, and Undo brings it back', async () => {
    scene('Welcome');
    save('start', START);
    assert.equal((await post('flow/delete', { id: 'start' })).status, 200);
    assert.deepEqual(F.listFlows(), []);
    assert.ok(fs.existsSync(path.join(ROOT, 'pages/Welcome/Welcome.tsx')));
    const { did } = await post('history/undo', {});
    assert.equal(did, 'Deleted the flow Getting started');
    assert.equal(F.listFlows().length, 1);
    assert.equal((await post('flow/delete', { id: '../tokens' })).status, 400);
  });

  test('approving the pages of a flow is one step', async () => {
    scene('Welcome');
    scene('Home');
    round('r1', 'Welcome');
    round('r2', 'Home');
    save('start', START);
    const out = await post('flow/approve', { id: 'start', picks: [{ runId: 'r1', variant: 'a' }, { runId: 'r2', variant: 'a' }] });
    assert.deepEqual([out.status, out.count], [200, 2]);
    assert.match(read('pages/Welcome/Welcome.tsx'), /New Welcome/);
    assert.equal(S.getStoredRun('r2').approved, 'a');
    const { did } = await post('history/undo', {});
    assert.equal(did, 'Approved 2 pages of Getting started');
    assert.doesNotMatch(read('pages/Welcome/Welcome.tsx'), /New/);
    assert.doesNotMatch(read('pages/Home/Home.tsx'), /New/);
    assert.equal(S.getStoredRun('r1').approved, undefined);
  });

  test('when one page cannot be approved, none is', async () => {
    scene('Welcome');
    scene('Home');
    scene('Other');
    round('r1', 'Welcome');
    round('r2', 'Home', ['a'], { variants: [{ id: 'a', status: 'generating' }] });
    round('r3', 'Other');
    save('start', START);
    assert.notEqual((await post('flow/approve', { id: 'start', picks: [{ runId: 'r1', variant: 'a' }, { runId: 'r2', variant: 'a' }] })).status, 200);
    assert.notEqual((await post('flow/approve', { id: 'start', picks: [{ runId: 'r1', variant: 'a' }, { runId: 'r3', variant: 'a' }] })).status, 200);
    assert.doesNotMatch(read('pages/Welcome/Welcome.tsx'), /New/);
    assert.equal(S.getStoredRun('r1').approved, undefined);
  });
});

describe('flipbook_flow', () => {
  const said = (r) => JSON.parse(r.content[0].text);
  beforeEach(() => {
    resetRoot();
    S.forget();
  });

  test('saves, changes and removes a flow, and says what is missing', async () => {
    scene('Welcome');
    const made = said(await flowTool({ action: 'save', ...START, pages: [...START.pages, { scene: 'Home', path: '/again', next: [{ to: '/pay' }] }] }));
    assert.deepEqual([made.id, made.notDrawn, made.noPageAt], ['getting-started', ['Home'], ['/pay']]);
    const changed = said(await flowTool({ action: 'save', id: made.id, name: 'Sign up', pages: START.pages }));
    assert.equal(changed.noPageAt, undefined);
    assert.equal(read(`flows/${made.id}.json`).includes('"Maya"'), true);
    assert.match(flowsSummary().flows.ids[0], /^getting-started: Sign up, 2 phone pages$/);
    assert.equal((await flowTool({ action: 'save', name: 'Bad' })).isError, true);
    assert.equal((await flowTool({ action: 'remove' })).isError, true);
    assert.equal(said(await flowTool({ action: 'remove', id: made.id })).removed, 'Sign up');
    assert.deepEqual(flowsSummary(), {});
  });

  test('the first example of the formats guide is a flow without a problem', () => {
    const doc = fs.readFileSync(new URL('../docs/file-formats.md', import.meta.url), 'utf8');
    const example = JSON.parse(/## flows\/[\s\S]*?```json\n([\s\S]*?)```/.exec(doc.replace(/\r\n/g, '\n'))[1]);
    assert.deepEqual(F.readFlow('x', example).problems, []);
  });
});

test('flows whose names have no Latin letters each get an id', () => {
  resetRoot();
  S.forget();
  const pages = [{ scene: 'Welcome', path: '/' }];
  assert.deepEqual(['登録', '設定', '検索'].map((name) => F.saveFlow({ name, size: 'phone', pages }).id), ['flow', 'flow-2', 'flow-3']);
});
