import { ROOT, TMP, put, resetRoot } from './setup.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, mock, test } from 'node:test';
import * as S from '../server/store.js';
import { readAhead, readFirst, readingSoon } from '../server/readAhead.js';

const file = (rel) => path.join(ROOT, rel);
const syncReads = (fn) => {
  const read = mock.method(fs, 'readFileSync');
  try {
    return { value: fn(), reads: read.mock.callCount() };
  } finally {
    read.mock.restore();
  }
};

beforeEach(() => {
  resetRoot();
  S.forget();
  for (const name of ['One', 'Two']) {
    put(`components/${name}/spec.json`, { status: 'approved', name });
    put(`components/${name}/${name}.tsx`, `export const ${name} = () => null;\n`);
    put(`components/${name}/${name}.css`, `.${name} {}\n`);
  }
  put('components/Empty/spec.json', { status: 'draft' });
  S.watching(ROOT, true);
});
afterEach(() => S.watching(ROOT, false));

test('what the project needs is read first, and then nothing is read again', async () => {
  await readFirst();
  const { value, reads } = syncReads(() => [S.readText(file('components/One/One.tsx')), S.readJson(file('components/Two/spec.json'), null).name, S.readText(file('components/Empty/Empty.tsx'))]);
  assert.deepEqual(value, ['export const One = () => null;\n', 'Two', null]);
  assert.equal(reads, 0);
  assert.equal(syncReads(() => S.readText(file('components/One/One.css'))).reads, 1);
});

test('a file reads the same whether it was read ahead or not, with Windows line endings too', async () => {
  const at = file('components/One/One.css');
  put('components/One/One.css', '.One {\r\n  color: red;\r\n}\r\n');
  S.forget();
  const direct = S.readText(at);
  S.forget();
  await S.readTogether([at]);
  assert.equal(S.readText(at), direct);
});

test('a workspace you leave is not read any further', async () => {
  for (let i = 0; i < 20; i++) put(`components/More${i}/spec.json`, { status: 'draft' });
  const read = mock.method(fsp, 'readFile');
  try {
    const reading = readFirst();
    S.setWorkspace(TMP, path.join(TMP, 'elsewhere'));
    assert.equal(await reading, false);
    assert.ok(read.mock.callCount() <= 8, `${read.mock.callCount()} files read`);
  } finally {
    read.mock.restore();
    S.setWorkspace(null);
  }
});

test('the list of items is the same whether its files were read ahead or not', async () => {
  const cold = JSON.stringify(S.listArtifacts());
  S.forget();
  await readFirst();
  await readAhead();
  assert.equal(JSON.stringify(S.listArtifacts()), cold);
});

test('a file that changes while it is read ahead is not kept as it was', async () => {
  const at = file('components/One/One.tsx');
  const real = fsp.readFile;
  const slow = mock.method(fsp, 'readFile', async (...args) => {
    const text = await real(...args);
    if (args[0] === at) S.writeText(at, 'export const One = 2;\n');
    return text;
  });
  try {
    await S.readTogether([at]);
  } finally {
    slow.mock.restore();
  }
  assert.equal(S.readText(at), 'export const One = 2;\n');
});

test('a missing file that appears while it is looked for is found', async () => {
  const at = file('components/Empty/Empty.tsx');
  const slow = mock.method(fsp, 'readFile', async () => {
    fs.writeFileSync(at, 'export const Empty = 1;\n');
    S.changed(ROOT, 'components/Empty/Empty.tsx');
    throw Object.assign(new Error('gone'), { code: 'ENOENT' });
  });
  try {
    await S.readTogether([at]);
  } finally {
    slow.mock.restore();
  }
  assert.equal(S.readText(at), 'export const Empty = 1;\n');
});

test('JSON that does not parse is still said not to parse', async () => {
  put('components/One/spec.json', '{ nope');
  S.forget();
  await readFirst();
  assert.equal(S.jsonEntry(file('components/One/spec.json')).ok, false);
  assert.equal(S.readJson(file('components/One/spec.json'), 'fallback'), 'fallback');
});

test('outside a watched folder a file read ahead is checked against the disk each time', async () => {
  S.watching(ROOT, false);
  const at = file('components/One/One.tsx');
  try {
    await S.readTogether([at]);
    fs.writeFileSync(at, 'export const One = "longer than it was before";\n');
    assert.match(S.readText(at), /longer/);
  } finally {
    S.watching(ROOT, true);
  }
});

test('reading soon is done when the workspace opened last has been read', async () => {
  const rounds = [];
  const soon = readingSoon({ waitMs: 5, read: (stale) => new Promise((done) => rounds.push({ stale, done })) });
  const until = async (n) => {
    while (rounds.length < n) await new Promise((next) => setTimeout(next, 5));
  };
  let done = false;
  soon.again();
  const all = soon.done().then(() => (done = true));
  await until(1);
  soon.again();
  assert.equal(rounds[0].stale(), true);
  rounds[0].done();
  await until(2);
  assert.equal(done, false);
  rounds[1].done();
  await all;
  soon.close();
});

test('a reading that never ends is waited for only so long', async () => {
  const soon = readingSoon({ waitMs: 1, byMs: 20, read: () => new Promise(() => {}) });
  const held = setInterval(() => {}, 1000);
  soon.again();
  await soon.done();
  clearInterval(held);
  soon.close();
});

test('a file reads the same whether it was read ahead or not, with Windows line endings too', async () => {
  const at = file('components/One/One.css');
  put('components/One/One.css', '.One {\r\n  color: red;\r\n}\r\n');
  S.forget();
  const direct = S.readText(at);
  S.forget();
  await S.readTogether([at]);
  assert.equal(S.readText(at), direct);
});
