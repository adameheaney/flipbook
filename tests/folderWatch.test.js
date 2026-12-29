import { TMP, ROOT, TOKENS, put, read, resetRoot, wait } from './setup.js';
import { test, describe, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import * as S from '../server/store.js';
import * as W from '../server/workspace.js';
import { recorder, settled } from './fixtures/recorder.js';
import { watchWorkspace, TOPICS } from '../server/watch.js';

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
