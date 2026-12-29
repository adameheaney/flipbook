import { TMP, ROOT, TOKENS, put, read, resetRoot, wait } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import * as S from '../server/store.js';
import * as W from '../server/workspace.js';
import { recorder, settled } from './fixtures/recorder.js';
import { topicOf, syncCompiledTokens, snapshot, watchWorkspace, createEvents, namesRoot, TOPICS } from '../server/watch.js';

describe('topicOf', () => {
  test('maps each kind of file to its topic', () => {
    assert.equal(topicOf('tokens.json'), 'tokens');
    assert.equal(topicOf('standards.json'), 'standards');
    assert.equal(topicOf('product.md'), 'product');
    assert.equal(topicOf('components\\Button\\Button.css'), 'artifacts');
    assert.equal(topicOf('components/Button/spec.json'), 'artifacts');
    assert.equal(topicOf('pages'), 'artifacts');
    assert.equal(topicOf('app/stand-ins/Card.tsx'), 'artifacts');
    assert.equal(topicOf('app/node_modules/x/index.js'), null);
    assert.equal(topicOf('runs/2026-abcd/a/Chip.tsx'), 'runs');
  });
  test('ignores generated files, the decision log and everything else', () => {
    for (const f of ['tokens.css', 'tokens.ts', 'decisions.jsonl', '.gitignore', 'tokens.json~', 'tokens.json.broken', 'notes/tokens.json', '', null, undefined]) assert.equal(topicOf(f), null, String(f));
  });
  test('ignores the undo log under runs/.history, which every edit in the app writes', () => {
    assert.equal(topicOf('runs/.history/index.json'), null);
    assert.equal(topicOf('runs\\.history\\abc.json'), null);
    assert.equal(topicOf('runs\\.writing\\1.a.part'), null);
    assert.equal(topicOf('runs/r1/run.json'), 'runs');
  });
});

describe('syncCompiledTokens', () => {
  beforeEach(() => {
    resetRoot();
    S.compileTokens();
  });

  test('leaves tokens.css alone when it is newer than tokens.json', () => {
    const before = fs.statSync(path.join(ROOT, 'tokens.css')).mtimeMs;
    assert.equal(syncCompiledTokens(), true);
    assert.equal(fs.statSync(path.join(ROOT, 'tokens.css')).mtimeMs, before);
  });

  test('recompiles after a hand edit to tokens.json', async () => {
    await wait(20);
    const raw = structuredClone(TOKENS);
    raw.color.bg.$value = '#123456';
    put('tokens.json', raw);
    assert.equal(syncCompiledTokens(), true);
    assert.match(read('tokens.css'), /--color-bg: #123456;/);
  });

  test('writes nothing while tokens.json does not parse, then catches up', async () => {
    const css = read('tokens.css');
    await wait(20);
    put('tokens.json', '{ "color": { "bg": ');
    assert.equal(syncCompiledTokens(), false);
    assert.equal(read('tokens.css'), css, 'a half-saved file does not empty tokens.css');
    put('tokens.json', { color: { bg: { $value: '#000000' } } });
    assert.equal(syncCompiledTokens(), true);
    assert.match(read('tokens.css'), /--color-bg: #000000;/);
  });
});

test('snapshot changes per topic', async () => {
  resetRoot();
  const a = snapshot(ROOT);
  await wait(20);
  put('components/Chip/spec.json', {});
  const b = snapshot(ROOT);
  assert.deepEqual(TOPICS.filter((t) => a[t] !== b[t]), ['artifacts']);
});

describe('namesRoot', () => {
  test('knows an event that names the watched folder itself, as Windows sends when the folder is deleted', () => {
    assert.equal(namesRoot(ROOT, ROOT), true);
    assert.equal(namesRoot(ROOT, `\\\\?\\${ROOT}`), true);
    assert.equal(namesRoot(ROOT, path.join(ROOT, 'runs')), false);
    assert.equal(namesRoot(ROOT, 'runs'), false);
    assert.equal(namesRoot(ROOT, null), false);
  });
});

describe('createEvents (GET /api/events)', () => {
  test('streams { topics } as Server-Sent Events and drops a client that disconnects', async () => {
    resetRoot();
    await settled();
    const events = createEvents();
    const server = http.createServer((req, res) => events.serve(req, res));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const ac = new AbortController();
    try {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/events`, { signal: ac.signal });
      assert.equal(res.headers.get('content-type'), 'text/event-stream');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let text = '';
      const readUntil = async (re) => {
        const deadline = Date.now() + 3000;
        while (!re.test(text)) {
          if (Date.now() > deadline) throw new Error(`timed out waiting for ${re}; got ${JSON.stringify(text)}`);
          const { value, done } = await reader.read();
          if (done) break;
          text += decoder.decode(value);
        }
        return text;
      };
      await readUntil(/: connected\n\n/);
      assert.match(text, /^retry: 1000\n/);
      await wait(150);
      put('standards.json', []);
      await readUntil(/data: \{"topics".*\n\n/);
      assert.deepEqual(JSON.parse(/data: (\{"topics".*)\n\n/.exec(text)[1]), { topics: ['standards'] });
    } finally {
      ac.abort();
      events.close();
      await new Promise((r) => server.close(r));
    }
  });
});

describe('createEvents counts only Flipbook tabs', () => {
  test('a view page (role=view) gets the broadcasts but is not counted as an open Flipbook tab', async () => {
    resetRoot();
    const events = createEvents();
    const server = http.createServer((req, res) => events.serve(req, res));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}/api/events`;
    const open = async (url) => {
      const ac = new AbortController();
      const res = await fetch(url, { signal: ac.signal });
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const stream = { ac, text: '' };
      stream.readUntil = async (re) => {
        const deadline = Date.now() + 3000;
        while (!re.test(stream.text)) {
          if (Date.now() > deadline) throw new Error(`timed out waiting for ${re}; got ${JSON.stringify(stream.text)}`);
          const { value, done } = await reader.read();
          if (done) break;
          stream.text += decoder.decode(value);
        }
      };
      await stream.readUntil(/: connected\n\n/);
      return stream;
    };
    const opened = [];
    try {
      assert.equal(events.count(), 0);
      const view = await open(`${base}?role=view`);
      opened.push(view);
      assert.equal(events.count(), 0, 'a view page alone is no Flipbook tab');
      const app = await open(base);
      opened.push(app);
      assert.equal(events.count(), 1);
      events.broadcast({ topics: ['runs'] });
      await view.readUntil(/"topics":\["runs"\]/);
      await app.readUntil(/"topics":\["runs"\]/);
      assert.match(view.text, /"topics":\["runs"\]/);
      app.ac.abort();
      for (let i = 0; i < 50 && events.count() !== 0; i++) await wait(20);
      assert.equal(events.count(), 0, 'the view page stays connected but still counts for nothing');
    } finally {
      for (const s of opened) s.ac.abort();
      events.close();
      await new Promise((r) => server.close(r));
    }
  });
});

describe('the store cache while the watcher reports changes', () => {
  test('a cached file is used as is until the watcher reports a change to it or to its folder', () => {
    resetRoot();
    const file = put('runs/r1/run.json', { id: 'r1', createdAt: 'x', variants: [] });
    S.watching(ROOT, true);
    try {
      assert.equal(S.readJson(file, null).brief, undefined);
      fs.writeFileSync(file, JSON.stringify({ id: 'r1', createdAt: 'x', brief: 'on disk', variants: [] }));
      assert.equal(S.readJson(file, null).brief, undefined, 'not looked at again until the watcher says so');
      S.changed(ROOT, path.join('runs', 'r1', 'run.json'));
      assert.equal(S.readJson(file, null).brief, 'on disk');
      fs.writeFileSync(file, JSON.stringify({ id: 'r1', createdAt: 'x', brief: 'again', variants: [] }));
      S.changed(ROOT, 'runs', 'change');
      assert.equal(S.readJson(file, null).brief, 'on disk');
      S.changed(ROOT, 'runs', 'rename');
      assert.equal(S.readJson(file, null).brief, 'again');
      S.writeJson(file, { id: 'r1', createdAt: 'x', brief: 'saved by the app', variants: [] });
      assert.equal(S.readJson(file, null).brief, 'saved by the app', "the store's own writes are seen at once");
    } finally {
      S.watching(ROOT, false);
    }
    fs.writeFileSync(file, JSON.stringify({ id: 'r1', createdAt: 'x', brief: 'unwatched', variants: [1] }));
    assert.equal(S.readJson(file, null).brief, 'unwatched', 'without a watcher every read checks the file');
  });

  test('what was read before the watcher started is kept only when the file is still the same', () => {
    resetRoot();
    const long = new Date(Date.now() - 60000);
    const same = put('runs/r1/run.json', { id: 'r1', variants: [] });
    const edited = put('runs/r2/run.json', { id: 'r2', variants: [] });
    const gone = put('runs/r3/run.json', { id: 'r3', variants: [] });
    for (const file of [same, edited, gone, path.join(ROOT, 'runs')]) fs.utimesSync(file, long, long);
    const kept = S.readJsonShared(same, null);
    for (const file of [edited, gone]) S.readJsonShared(file, null);
    assert.deepEqual(S.listDir(path.join(ROOT, 'runs')), ['r1', 'r2', 'r3']);
    fs.writeFileSync(edited, JSON.stringify({ id: 'r2', brief: 'edited', variants: [] }));
    fs.rmSync(path.dirname(gone), { recursive: true });
    S.watchingFromNow(ROOT);
    try {
      assert.equal(S.readJsonShared(same, null), kept);
      assert.equal(S.readJsonShared(edited, null).brief, 'edited');
      assert.equal(S.readJsonShared(gone, null), null);
      assert.deepEqual(S.listDir(path.join(ROOT, 'runs')), ['r1', 'r2']);
      fs.writeFileSync(same, JSON.stringify({ id: 'r1', brief: 'later', variants: [] }));
      assert.equal(S.readJsonShared(same, null), kept, 'checked once, then left to the watcher');
    } finally {
      S.watching(ROOT, false);
      S.forget();
    }
  });

  test('with the real watcher: a hand edit is read fresh by the time the app is told', async () => {
    resetRoot();
    S.createArtifact('component', 'Chip', 'Before.');
    await settled();
    const rec = recorder();
    const stop = watchWorkspace(rec.notify);
    try {
      await wait(150);
      assert.equal(S.listArtifacts()[0].spec.description, 'Before.');
      const spec = JSON.parse(read('components/Chip/spec.json'));
      put('components/Chip/spec.json', { ...spec, description: 'Edited by hand.' });
      assert.deepEqual(await rec.next(), ['artifacts']);
      assert.equal(S.listArtifacts()[0].spec.description, 'Edited by hand.');
      put('runs/r9/run.json', { id: 'r9', createdAt: 'z', variants: [] });
      assert.deepEqual(await rec.next(), ['runs']);
      assert.ok(S.listAllRuns().some((r) => r.id === 'r9'));
    } finally {
      stop();
    }
  });
});

describe('createEvents tells every tab which workspace is open', () => {
  test('says the open root on connect and the new root to every tab when the workspace changes', async () => {
    resetRoot();
    const repo = path.join(TMP, 'events-switch-repo');
    fs.mkdirSync(repo, { recursive: true });
    const events = createEvents();
    const server = http.createServer((req, res) => events.serve(req, res));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}/api/events`;
    const open = async (url) => {
      const ac = new AbortController();
      const res = await fetch(url, { signal: ac.signal });
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const stream = { ac, text: '' };
      stream.readUntil = async (test) => {
        const deadline = Date.now() + 3000;
        while (!test(stream.text)) {
          if (Date.now() > deadline) throw new Error(`timed out; got ${JSON.stringify(stream.text)}`);
          const { value, done } = await reader.read();
          if (done) break;
          stream.text += decoder.decode(value);
        }
      };
      return stream;
    };
    const roots = (text) => [...text.matchAll(/data: (\{"workspace".*)\n\n/g)].map((m) => JSON.parse(m[1]).workspace.root);
    const opened = [];
    try {
      const one = await open(base);
      const two = await open(`${base}?role=view`);
      opened.push(one, two);
      for (const s of [one, two]) await s.readUntil((t) => roots(t).length === 1);
      assert.deepEqual(roots(one.text), [ROOT]);
      assert.equal(events.count(), 1);
      W.openWorkspace(repo);
      const next = S.getRoot();
      assert.notEqual(next, ROOT);
      for (const s of [one, two]) await s.readUntil((t) => roots(t).length === 2);
      assert.deepEqual(roots(one.text), [ROOT, next]);
      assert.deepEqual(roots(two.text), [ROOT, next]);
      W.openWorkspace(repo);
      await wait(100);
      assert.equal(roots(one.text).length, 2, 'opening the folder already open says nothing');
      const late = await open(base);
      opened.push(late);
      await late.readUntil((t) => roots(t).length === 1);
      assert.deepEqual(roots(late.text), [next], 'a tab that connects after the switch is told the new root');
      assert.equal(events.count(), 2);
    } finally {
      for (const s of opened) s.ac.abort();
      events.close();
      await new Promise((r) => server.close(r));
      W.openWorkspace(null);
    }
  });
});
