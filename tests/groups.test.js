import { ROOT, put, resetRoot } from './setup.js';
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import * as S from '../server/store.js';
import * as V from '../server/versions.js';
import { apiHandlers } from '../server/api.js';
import { groupLabel } from '../server/history/labels.js';

const flipbook = apiHandlers();
after(() => flipbook.close());

function api(method, url, body) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url, headers: { host: 'localhost' } });
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      setHeader: () => {},
      end: (text) => resolve({ status: res.statusCode, body: text ? JSON.parse(text) : null }),
    };
    flipbook.handle(req, res, () => resolve({ status: 404, body: null }));
  });
}

const spec = (name = 'Button', kind = 'component') => S.getArtifact(kind, name).spec;
const steps = () => S.readJson(path.join(ROOT, 'runs', '.history', 'index.json'), { entries: [] }).entries;

const SPEC = { status: 'draft', description: 'A button', props: [], examples: [{ id: 'plain', label: 'Plain', props: {} }], states: [{ id: 'default', label: 'Default', via: {} }], transitions: [] };

function round(id, name, css, extra = {}) {
  const dir = `runs/${id}/a`;
  put(`${dir}/${name}.tsx`, `import './${name}.css';\nexport function ${name}() { return <span className="ds-${name.toLowerCase()}">x</span>; }\n`);
  put(`${dir}/${name}.css`, css);
  put(`${dir}/${name}.demo.tsx`, `import { ${name} } from './${name}';\nexport default ${name};\n`);
  put(`${dir}/spec.json`, { ...SPEC, ...extra, name, kind: 'component' });
  put(`runs/${id}/run.json`, { id, kind: 'component', name, brief: `Brief of ${id}`, picks: [], createdAt: new Date().toISOString(), chat: 'c1', variants: [{ id: 'a', status: 'ready', notes: 'A note' }] });
}

beforeEach(() => {
  S.setWorkspace(null);
  resetRoot();
  for (const f of ['versions', 'decisions.jsonl']) fs.rmSync(path.join(ROOT, f), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  S.forget();
  V.forgetSyncs();
});

describe('a group is kept', () => {
  test('approving a variant keeps the current group and ignores the variant\'s', () => {
    S.createArtifact('component', 'Button', '');
    S.saveSpec('component', 'Button', { ...spec(), group: 'Actions' });
    round('r1', 'Button', '.a{color:red}', { group: 'Inputs' });
    S.approveVariant('r1', 'a');
    assert.equal(spec().group, 'Actions');
    S.saveSpec('component', 'Button', S.withGroup(spec(), ''));
    round('r2', 'Button', '.a{color:blue}', { group: 'Inputs' });
    S.approveVariant('r2', 'a');
    assert.equal('group' in spec(), false);
  });

  test('restoring a version keeps the current group, not the one it had then', () => {
    S.createArtifact('component', 'Button', '');
    S.saveSpec('component', 'Button', { ...spec(), group: 'Actions' });
    round('r1', 'Button', '.a{color:red}');
    S.approveVariant('r1', 'a');
    V.sync('component', 'Button');
    round('r2', 'Button', '.a{color:blue}');
    S.approveVariant('r2', 'a');
    V.sync('component', 'Button');
    S.saveSpec('component', 'Button', { ...spec(), group: 'Buttons' });
    V.restore('component', 'Button', 'v1');
    assert.equal(spec().group, 'Buttons');
    assert.match(fs.readFileSync(path.join(ROOT, 'components/Button/Button.css'), 'utf8'), /red/);
  });

  test('renaming keeps the group', async () => {
    S.createArtifact('component', 'Button', '');
    S.saveSpec('component', 'Button', { ...spec(), group: 'Actions' });
    assert.equal((await api('POST', '/api/artifact/rename', { kind: 'component', name: 'Button', to: 'ActionButton' })).status, 200);
    assert.equal(spec('ActionButton').group, 'Actions');
  });

  test('the project sends the group with the spec', async () => {
    S.createArtifact('component', 'Button', '');
    S.saveSpec('component', 'Button', { ...spec(), group: 'Actions' });
    const { body } = await api('GET', '/api/project');
    assert.equal(body.artifacts.find((a) => a.name === 'Button').spec.group, 'Actions');
  });
});

describe('POST /api/group', () => {
  test('sets and clears a group, one undo step each, and Undo puts it back', async () => {
    S.createArtifact('component', 'Button', '');
    const set = await api('POST', '/api/group', { kind: 'component', name: 'Button', group: ' Inputs ' });
    assert.equal(set.status, 200);
    assert.deepEqual(set.body, { ok: true, group: 'Inputs' });
    assert.equal(spec().group, 'Inputs');
    assert.deepEqual(steps().map((e) => e.label), ['Moved Button to Inputs']);
    assert.equal((await api('POST', '/api/group', { kind: 'component', name: 'Button', group: '' })).status, 200);
    assert.equal('group' in spec(), false);
    assert.deepEqual(steps().map((e) => e.label), ['Moved Button to Inputs', 'Removed Button from its group']);
    assert.equal((await api('POST', '/api/history/undo')).status, 200);
    S.forget();
    assert.equal(spec().group, 'Inputs');
    assert.equal((await api('POST', '/api/history/undo')).status, 200);
    S.forget();
    assert.equal('group' in spec(), false);
  });

  test('the same group again adds no step', async () => {
    S.createArtifact('component', 'Button', '');
    await api('POST', '/api/group', { kind: 'component', name: 'Button', group: 'Inputs' });
    await api('POST', '/api/group', { kind: 'component', name: 'Button', group: 'Inputs' });
    assert.equal(steps().length, 1);
  });

  test('refuses an unknown item, a long group and an unknown kind', async () => {
    S.createArtifact('component', 'Button', '');
    const missing = await api('POST', '/api/group', { kind: 'component', name: 'Nope', group: 'Inputs' });
    assert.equal(missing.status, 404);
    assert.match(missing.body.error, /Nope not found/);
    const long = await api('POST', '/api/group', { kind: 'component', name: 'Button', group: 'x'.repeat(41) });
    assert.equal(long.status, 400);
    assert.match(long.body.error, /up to 40 characters/);
    assert.equal((await api('POST', '/api/group', { kind: 'widget', name: 'Button', group: 'Inputs' })).status, 400);
    assert.equal('group' in spec(), false);
    assert.equal(steps().length, 0);
  });

  test('Undo of an earlier change is refused rather than erase a group set outside history since', async () => {
    S.createArtifact('component', 'Button', '');
    assert.equal((await api('PUT', '/api/spec', { kind: 'component', name: 'Button', spec: { description: 'Presses things.' } })).status, 200);
    S.saveSpec('component', 'Button', S.withGroup(spec(), 'Actions'));
    const refused = await api('POST', '/api/history/undo');
    assert.equal(refused.status, 409);
    assert.match(refused.body.error, /components\/Button\/spec\.json changed since/);
    S.forget();
    assert.equal(spec().group, 'Actions');
    assert.equal(spec().description, 'Presses things.');
    S.saveSpec('component', 'Button', S.withGroup(spec(), ''));
    assert.equal((await api('POST', '/api/history/undo')).status, 200);
    S.forget();
    assert.equal(spec().description, '');
  });

  test('labels say where the item went', () => {
    assert.equal(groupLabel('Button', 'Inputs'), 'Moved Button to Inputs');
    assert.equal(groupLabel('Button', ''), 'Removed Button from its group');
    assert.equal(groupLabel('Button', null), 'Removed Button from its group');
  });
});
