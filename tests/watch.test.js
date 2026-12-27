import { TMP, ROOT, TOKENS, put, read, resetRoot, wait } from './setup.js';
import { test, describe, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import * as S from '../server/store.js';
import * as W from '../server/workspace.js';
import { EventEmitter } from 'node:events';
import { topicOf, syncCompiledTokens, snapshot, watchWorkspace, createEvents, namesRoot, TOPICS } from '../server/watch.js';

const settled = () => wait(500);

function recorder() {
  const events = [];
  let waiter = null;
  return {
    events,
    notify: (topics) => {
      events.push(topics);
      waiter?.();
    },
    async next(ms = 3000) {
      const start = events.length;
      const deadline = Date.now() + ms;
      while (events.length === start) {
        if (Date.now() > deadline) throw new Error('no event arrived');
        await new Promise((r) => {
          waiter = r;
          setTimeout(r, 50);
        });
      }
      await wait(250);
      return [...new Set(events.slice(start).flat())].sort();
    },
  };
}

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

for (const forcePoll of [false, true]) {
  describe(`watchWorkspace (${forcePoll ? 'polling fallback' : 'fs.watch'})`, () => {
    let stop;
    let rec;
    before(async () => {
      resetRoot();
      S.compileTokens();
      await settled();
    });
    beforeEach(async () => {
      rec = recorder();
      stop = watchWorkspace(rec.notify, { forcePoll, pollEvery: 100 });
      await wait(150);
    });
    afterEach(() => stop());

    test('a hand edit to tokens.json sends "tokens" after tokens.css is recompiled', async () => {
      const raw = structuredClone(TOKENS);
      raw.color.bg.$value = forcePoll ? '#0000aa' : '#0000bb';
      put('tokens.json', raw);
      assert.deepEqual(await rec.next(), ['tokens']);
      assert.match(read('tokens.css'), new RegExp(`--color-bg: ${raw.color.bg.$value};`));
    });

    test('a tokens.json that does not parse sends "tokens" so the tab can say so, and leaves tokens.css alone', async () => {
      const css = read('tokens.css');
      put('tokens.json', '{ "color": ');
      assert.deepEqual(await rec.next(), ['tokens']);
      assert.equal(read('tokens.css'), css);
      put('tokens.json', TOKENS);
      assert.deepEqual(await rec.next(), ['tokens']);
    });

    test('standards, components, pages and runs each send their topic', async () => {
      put('standards.json', []);
      assert.deepEqual(await rec.next(), ['standards']);
      put('components/Chip/Chip.css', '.a {}');
      assert.deepEqual(await rec.next(), ['artifacts']);
      put('pages/Home/spec.json', {});
      assert.deepEqual(await rec.next(), ['artifacts']);
      put('runs/r1/run.json', { id: 'r1' });
      assert.deepEqual(await rec.next(), ['runs']);
    });

    test('generated files and the decision log send nothing', async () => {
      put('tokens.css', '/* x */');
      put('tokens.ts', '// x');
      put('decisions.jsonl', '{}\n');
      await wait(500);
      assert.deepEqual(rec.events, []);
      S.compileTokens();
    });

    test('a file Flipbook replaces sends its own topic, once', async () => {
      S.init();
      S.createArtifact('component', 'Whole');
      put('components/Whole/Whole.css', '.a {}');
      put('components/Whole/checks.json', {});
      await rec.next();
      const raw = structuredClone(TOKENS);
      raw.color.bg.$value = forcePoll ? '#0000cc' : '#0000dd';
      const file = (name) => path.join(ROOT, 'components/Whole', name);
      for (const [topic, change] of [
        ['tokens', () => S.saveTokens(raw)],
        ['artifacts', () => S.writeText(file('Whole.css'), '.b {}')],
        ['artifacts', () => S.saveSpec('component', 'Whole', { ...S.getArtifact('component', 'Whole').spec, description: 'New words' })],
        ['checks', () => S.writeText(file('checks.json'), '{"at":1}')],
        ['standards', () => S.saveStandards([])],
      ]) {
        const from = rec.events.length;
        change();
        await rec.next();
        assert.deepEqual(rec.events.slice(from), [[topic]]);
      }
      assert.equal(S.readText(file('Whole.css')), '.b {}');
    });

    test('a burst of changes becomes one event', async () => {
      for (let i = 0; i < 5; i++) put(`components/Chip/f${i}.css`, String(i));
      put('standards.json', []);
      assert.deepEqual(await rec.next(), ['artifacts', 'standards']);
      assert.equal(rec.events.length, 1);
    });
  });
}

describe('namesRoot', () => {
  test('knows an event that names the watched folder itself, as Windows sends when the folder is deleted', () => {
    assert.equal(namesRoot(ROOT, ROOT), true);
    assert.equal(namesRoot(ROOT, `\\\\?\\${ROOT}`), true);
    assert.equal(namesRoot(ROOT, path.join(ROOT, 'runs')), false);
    assert.equal(namesRoot(ROOT, 'runs'), false);
    assert.equal(namesRoot(ROOT, null), false);
  });
});

for (const forcePoll of [false, true]) {
  describe(`the workspace folder deleted and made again (${forcePoll ? 'polling fallback' : 'fs.watch'})`, () => {
    test('says not watching while it is gone, then follows it again and tells the app everything changed', async () => {
      resetRoot();
      const rec = recorder();
      const states = [];
      const stop = watchWorkspace(rec.notify, { forcePoll, pollEvery: 100, onState: (s) => states.push(s) });
      try {
        await wait(150);
        fs.rmSync(ROOT, { recursive: true, force: true });
        await rec.next();
        for (let i = 0; i < 40 && states.at(-1) !== 'missing'; i++) await wait(50);
        assert.equal(states.at(-1), 'missing');
        resetRoot();
        for (let i = 0; i < 40 && states.at(-1) === 'missing'; i++) await wait(50);
        assert.equal(states.at(-1), forcePoll ? 'polling' : 'watching');
        await wait(400);
        const before = rec.events.length;
        put('runs/r2/run.json', { id: 'r2' });
        assert.deepEqual(await rec.next(), ['runs']);
        assert.ok(rec.events.length > before);
      } finally {
        stop();
        resetRoot();
      }
    });
  });
}

describe('a watcher that reports its own folder gone', () => {
  test('is closed at the first such event, so a flood of them does no work, and watching starts again on the folder that is there', async () => {
    resetRoot();
    const made = [];
    const fake = (root, options, listener) => {
      const w = Object.assign(new EventEmitter(), { listener, closed: 0, close() {
        this.closed++;
      } });
      made.push(w);
      return w;
    };
    const rec = recorder();
    const states = [];
    const stop = watchWorkspace(rec.notify, { watch: fake, pollEvery: 100, onState: (s) => states.push(s) });
    try {
      assert.equal(made.length, 1);
      const [first] = made;
      first.listener('rename', 'components');
      for (let i = 0; i < 100000; i++) first.listener('rename', `\\\\?\\${ROOT}`);
      assert.equal(first.closed, 1);
      assert.deepEqual(await rec.next(), [...TOPICS].sort());
      for (let i = 0; i < 40 && made.length < 2; i++) await wait(50);
      assert.equal(made.length, 2, 'the folder is still there, so it is watched again');
      assert.deepEqual(states, ['watching', 'watching']);
      await wait(400);
      made[1].listener('change', path.join('runs', 'r1', 'run.json'));
      assert.deepEqual(await rec.next(), ['runs']);
    } finally {
      stop();
    }
    assert.equal(made[1].closed, 1);
  });
});

describe('watchWorkspace follows a workspace switch', () => {
  const repo = path.join(TMP, 'switch-repo');
  let stop;
  before(() => fs.mkdirSync(repo, { recursive: true }));

  test('sends every topic on the switch, then watches the new root and not the old one', async () => {
    resetRoot();
    const rec = recorder();
    stop = watchWorkspace(rec.notify);
    try {
      W.openWorkspace(repo);
      assert.deepEqual(await rec.next(), [...TOPICS].sort());
      await settled();
      const heard = rec.events.length;
      if (process.platform !== 'darwin') assert.equal(heard, 1, 'one event for the switch; a Mac may report the new folder late');
      put('standards.json', []);
      await wait(500);
      assert.equal(rec.events.length, heard, 'the old root is no longer watched');
      fs.writeFileSync(path.join(repo, '.flipbook', 'standards.json'), '[]\n');
      assert.deepEqual(await rec.next(), ['standards']);
    } finally {
      stop();
      W.openWorkspace(null);
    }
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
