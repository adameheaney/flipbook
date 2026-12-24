import { TMP, ROOT, resetRoot } from './setup.js';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import * as W from '../server/workspace.js';
import { revealWorkspace } from '../server/reveal.js';

function launcher(event = 'spawn', error) {
  const calls = [];
  const launch = (command, args, options) => {
    const child = new EventEmitter();
    child.unref = () => (calls.at(-1).unref = true);
    calls.push({ command, args, options });
    queueMicrotask(() => {
      child.emit(event, error);
      if (event === 'spawn') child.emit('exit', 1);
    });
    return child;
  };
  return { calls, launch };
}

before(resetRoot);

test('each system gets its own file manager, detached, with no shell', async () => {
  for (const [platform, command, args] of [['win32', /explorer\.exe$/, [`"${ROOT}"`]], ['darwin', /^open$/, ['-R', ROOT]], ['linux', /^xdg-open$/, [ROOT]]]) {
    const { calls, launch } = launcher();
    assert.deepEqual(await revealWorkspace({ launch, platform }), { path: ROOT });
    assert.equal(calls.length, 1);
    assert.match(calls[0].command, command);
    assert.deepEqual(calls[0].args, args);
    assert.equal(calls[0].options.shell, false);
    assert.equal(calls[0].options.detached, true);
    assert.equal(calls[0].unref, true);
  }
});

test('an open repository opens at its own folder, not .flipbook; a missing one is refused without starting anything', async () => {
  const repo = path.join(TMP, 'a, repo');
  fs.mkdirSync(repo);
  W.openWorkspace(repo);
  const { calls, launch } = launcher();
  assert.deepEqual(await revealWorkspace({ launch, platform: 'linux' }), { path: repo });
  fs.rmSync(repo, { recursive: true });
  await assert.rejects(revealWorkspace({ launch, platform: 'linux' }), (e) => e.status === 404 && /no folder/.test(e.message));
  assert.equal(calls.length, 1);
  W.openWorkspace(null);
});

test('a file manager that cannot start is a plain error', async () => {
  const { launch } = launcher('error', Object.assign(new Error('spawn xdg-open ENOENT'), { code: 'ENOENT' }));
  await assert.rejects(revealWorkspace({ launch, platform: 'linux' }), (e) => e.status === 500 && /could not start the file manager \(ENOENT\)/.test(e.message));
  const throws = () => {
    throw new Error('nope');
  };
  await assert.rejects(revealWorkspace({ launch: throws, platform: 'linux' }), (e) => e.status === 500);
});
