import { TMP, wait } from './setup.js';
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as W from '../server/workspace.js';
import { WHOLE_APP, watchApp } from '../server/app/watch.js';
import { createEvents } from '../server/watch.js';
import { createCompiler } from '../server/compile/compiler.js';

let count = 0;
let app = '';
let stops = [];

const write = (rel, text, base = app) => {
  const file = path.join(base, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

async function until(check, what, ms = 20000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await wait(25);
  }
}

async function writeUntil(rel, check, what) {
  for (let i = 0; i < 20 && !check(); i++) {
    write(rel, `export const at = ${Date.now()};\n`);
    await until(check, what, 1500).catch(() => {});
  }
  assert.ok(check(), `timed out waiting for ${what}`);
}

function watching(options = {}) {
  const calls = [];
  const stop = watchApp((files) => calls.push(files), { app: () => app, root: () => path.join(app, '.flipbook'), lookEvery: 100, ...options });
  stops.push(stop);
  return { calls, stop, named: () => calls.flat() };
}

async function quietStart(w) {
  await writeUntil('src/ready.ts', () => w.named().includes('src/ready.ts'), 'the watcher to start');
  await wait(600);
  w.calls.length = 0;
}

beforeEach(() => {
  app = path.join(TMP, `watched-app-${count++}`);
  write('package.json', '{}');
  write('.gitignore', 'generated/\n');
  write('src/ui/Button.tsx', 'export const Button = 1;\n');
  for (const dir of ['node_modules/x', '.git', 'dist', 'coverage', '.next', 'generated', '.flipbook/components/Card']) write(`${dir}/a.js`, '');
});

afterEach(() => {
  for (const stop of stops) stop();
  stops = [];
});

after(() => W.openWorkspace(null));

for (const recursive of [process.platform !== 'linux', false].filter((r, i, all) => all.indexOf(r) === i)) {
  describe(`watching the connected app (${recursive ? 'one watcher' : 'a watcher for each folder'})`, () => {
    test('says which file changed, and nothing about folders and files no design reads', async () => {
      const w = watching({ recursive });
      await quietStart(w);
      for (const rel of ['node_modules/x/a.js', '.git/a.js', 'dist/a.js', 'coverage/a.js', '.next/a.js', 'generated/a.js', '.flipbook/components/Card/a.js', 'src/notes.txt', 'src/ui/Button.test.tsx', 'package-lock.json', '.env']) write(rel, 'changed');
      write('src/ui/Button.tsx', 'export const Button = 2;\n');
      await until(() => w.named().includes('src/ui/Button.tsx'), 'the edit');
      await wait(600);
      assert.deepEqual([...new Set(w.named())].filter((f) => f !== 'src/ready.ts'), ['src/ui/Button.tsx']);
    });

    test('hears of a new folder, a file written in it later, and a deleted file', async () => {
      const w = watching({ recursive });
      await quietStart(w);
      write('src/new/deep/Card.tsx', 'export const Card = 1;\n');
      await until(() => w.named().some((f) => f.startsWith('src/new')), 'the new folder');
      await writeUntil('src/new/deep/Card.tsx', () => w.named().includes('src/new/deep/Card.tsx'), 'the edit in it');
      fs.rmSync(path.join(app, 'src/ui/Button.tsx'));
      await until(() => w.named().includes('src/ui/Button.tsx'), 'the deletion');
    });

    test('a folder that is deleted does not throw, and is watched again when it is back', async () => {
      const w = watching({ recursive });
      await quietStart(w);
      fs.rmSync(app, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 });
      await until(() => w.calls.length > 0, 'word that the app went');
      await wait(400);
      write('src/ui/Button.tsx', 'export const Button = 3;\n');
      await quietStart(w);
      write('src/ui/Button.tsx', 'export const Button = 4;\n');
      await until(() => w.named().includes('src/ui/Button.tsx'), 'an edit after it came back');
    });
  });
}

test('many changes are one callback that names the whole app', async () => {
  let emit;
  const w = watching({ quietMs: 200, recursive: true, watch: (_dir, _options, heard) => {
    emit = heard;
    return { on() {}, close() {} };
  } });
  for (let i = 0; i < 1000; i++) emit('rename', path.join('src', `F${i}.tsx`));
  for (let i = 0; i < 1000; i++) emit('rename', path.join('node_modules', 'x', `F${i}.js`));
  await until(() => w.calls.length > 0, 'the callback');
  await wait(500);
  assert.deepEqual(w.calls, [[WHOLE_APP]]);
});

test('a file that was only read is not a change', async () => {
  let emit;
  const old = new Date(Date.now() - 3_600_000);
  const w = watching({ quietMs: 50, recursive: true, watch: (_dir, _options, heard) => {
    emit = heard;
    return { on() {}, close() {} };
  } });
  write('src/ui/Button.tsx', 'export const Button = 5;\n');
  emit('change', 'src/ui/Button.tsx');
  await until(() => w.calls.length === 1, 'the edit');
  emit('change', 'src/ui/Button.tsx');
  await wait(400);
  assert.equal(w.calls.length, 1);
  fs.utimesSync(path.join(app, 'src/ui/Button.tsx'), old, old);
  emit('change', 'src/ui/Button.tsx');
  await until(() => w.calls.length === 2, 'the next change');
});

test('a watcher that cannot start and a callback that throws are both survived', async () => {
  let tries = 0;
  const w = watching({ recursive: true, watch: () => {
    tries += 1;
    throw new Error('no watcher');
  } });
  await until(() => tries > 2, 'more tries');
  assert.deepEqual(w.calls, []);
  let called = 0;
  stops.push(watchApp(() => {
    called += 1;
    throw new Error('from the callback');
  }, { app: () => app, root: () => path.join(app, '.flipbook') }));
  await writeUntil('src/ui/Button.tsx', () => called > 1, 'two calls');
});

test('follows the open workspace, and the events stream and the compiler hear of an edit', async () => {
  const first = app;
  const second = path.join(TMP, 'watched-app-second');
  write('src/ui/Chip.tsx', 'export const Chip = () => <b>one</b>;\n', second);
  write('src/ui/Other.tsx', 'export const Other = () => <i>one</i>;\n', second);
  W.openWorkspace(first);
  const calls = [];
  stops.push(watchApp((files, at) => calls.push([at, ...files])));
  let looked = 0;
  const events = createEvents({ onChange: () => {
    looked += 1;
  } });
  stops.push(() => events.close());
  const sent = [];
  events.serve({ url: '/api/events', on() {} }, { writeHead() {}, end() {}, write: (text) => sent.push(text) });
  W.openWorkspace(second);
  for (const name of ['Chip', 'Other']) write(`components/${name}/${name}.demo.tsx`, `import { ${name} } from '@app/src/ui/${name}';\nexport default ${name};\n`, S.getRoot());
  const told = [];
  const compiler = createCompiler({ follow: true, base: '/ws', onInvalidate: ({ files }) => told.push(...files) });
  stops.push(() => compiler.close());
  const entry = 'components/Chip/Chip.demo.tsx';
  const other = 'components/Other/Other.demo.tsx';
  const before = await compiler.compile(entry);
  assert.deepEqual(before.problems, []);
  const otherBefore = await compiler.compile(other);
  await wait(1500);
  told.length = 0;
  calls.length = 0;
  sent.length = 0;
  looked = 0;
  write('src/ui/Button.tsx', 'export const Button = 9;\n', first);
  write('src/ui/Chip.tsx', 'export const Chip = () => <b>two, and longer</b>;\n', second);
  await until(() => told.includes(entry) && calls.length > 0, 'the edit');
  assert.ok(calls.every(([at, ...files]) => at === second && files.every((f) => f === 'src/ui/Chip.tsx')), JSON.stringify(calls));
  assert.ok(sent.some((text) => text.includes('{"topics":["app"]}')));
  assert.ok(looked > 0);
  assert.ok(!told.includes(other), 'a design that does not use the file is left alone');
  assert.notEqual((await compiler.compile(entry)).url, before.url);
  assert.equal((await compiler.compile(other)).url, otherBefore.url);
  told.length = 0;
  write('src/ui/Chip.tsx', 'export const Chip = () => <b>broken\n', second);
  await until(() => told.includes(entry), 'the broken edit');
  assert.ok((await compiler.compile(entry)).problems.length > 0);
  told.length = 0;
  write('src/ui/Chip.tsx', 'export const Chip = () => <b>mended</b>;\n', second);
  await until(() => told.includes(entry), 'the fix');
  assert.deepEqual((await compiler.compile(entry)).problems, []);
});
