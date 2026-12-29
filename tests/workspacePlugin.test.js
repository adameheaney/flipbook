import { ROOT } from './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { changedSince, viteSkipper } from '../server/workspacePlugin.js';

describe('what Vite watches', () => {
  const project = path.join(path.dirname(ROOT), 'flipbook');
  const skips = viteSkipper(project);
  const file = { isFile: () => true };
  const dir = { isFile: () => false };
  test('nothing in the workspace is watched: Flipbook compiles and follows its files itself', () => {
    assert.equal(skips(ROOT, path.join(ROOT, 'runs', 'r1', 'a', 'Badge.tsx'), file), true);
    assert.equal(skips(ROOT, path.join(ROOT, 'components', 'Badge', 'Badge.css'), file), true);
    assert.equal(skips(ROOT, path.join(ROOT, 'runs', 'r1'), dir), true);
    assert.equal(skips(ROOT, ROOT, dir), true);
  });
  test('a workspace that holds Flipbook does not hide Flipbook', () => {
    const outer = path.dirname(project);
    assert.equal(skips(outer, path.join(project, 'src', 'App.tsx'), file), false);
    assert.equal(skips(outer, path.join(outer, 'components', 'Badge', 'Badge.tsx'), file), true);
    const inner = path.join(project, 'workspace');
    assert.equal(skips(inner, path.join(inner, 'components', 'Badge', 'Badge.tsx'), file), true);
    assert.equal(skips(inner, path.join(project, 'src', 'App.tsx'), file), false);
  });
  test("in Flipbook's folder, tests, docs and scripts are not watched", () => {
    assert.equal(skips(ROOT, path.join(project, 'tests')), true);
    assert.equal(skips(ROOT, path.join(project, 'docs', 'reference.md'), file), true);
    assert.equal(skips(ROOT, path.join(project, 'src', 'App.tsx'), file), false);
    assert.equal(skips(ROOT, path.join(project, 'server', 'api.js'), file), false);
  });
  test('nor are the website, the desktop app, the design system of Flipbook and the sample, which the dev server never serves', () => {
    for (const rel of ['site/home.html', 'desktop/main.js', '.flipbook/runs/r1/a/Badge.tsx', '.claude/worktrees/one/src/App.tsx', '.github/workflows/check.yml', 'server/sample/tokens.ts', 'server/starter/standards.json']) assert.equal(skips(ROOT, path.join(project, rel), file), true, rel);
    for (const rel of ['src/flipbook/main.tsx', 'preview/view.ts', 'public/favicon.svg', 'server/scan/scan.js', 'server/samples.js', 'index.html', 'vite.config.js']) assert.equal(skips(ROOT, path.join(project, rel), file), false, rel);
  });
  test('while held, only Flipbook\'s folder itself is skipped', () => {
    assert.equal(skips(ROOT, project, dir, { hold: true }), true);
    assert.equal(skips(ROOT, path.join(project, 'server'), dir, { hold: true }), false);
    assert.equal(skips(ROOT, project, dir), false);
  });
});

describe('catching up after the hold', () => {
  test('names only the served files changed since then', () => {
    const older = path.join(ROOT, 'old.tsx');
    const newer = path.join(ROOT, 'new.tsx');
    fs.writeFileSync(older, 'export {};\n');
    fs.writeFileSync(newer, 'export {};\n');
    const since = Date.now();
    fs.utimesSync(older, new Date(since - 60000), new Date(since - 60000));
    fs.utimesSync(newer, new Date(since + 60000), new Date(since + 60000));
    const graph = { fileToModulesMap: new Map([[older, new Set()], [newer, new Set()], [path.join(ROOT, 'gone.tsx'), new Set()]]) };
    assert.deepEqual(changedSince(graph, since), [newer]);
    assert.deepEqual(changedSince(undefined, since), []);
  });
});
