import { TMP, ROOT, CONFIG_DIR } from './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const gone = path.join(TMP, 'was here');
const config = path.join(CONFIG_DIR, 'config.json');
fs.mkdirSync(CONFIG_DIR, { recursive: true });
fs.writeFileSync(config, JSON.stringify({ current: gone, recent: [gone] }));
const S = await import('../server/store.js');
const W = await import('../server/workspace.js');
const { overview } = await import('../server/mcp/overview.js');
S.init();

test('a saved folder that is gone: the sample opens, the folder is reported and its path stays saved', () => {
  const info = W.workspaceInfo();
  assert.equal(info.current.isDefault, true);
  assert.equal(info.current.root, ROOT);
  assert.deepEqual(info.missing, { path: gone, name: 'was here' });
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).current, gone);
  assert.ok(!fs.existsSync(gone));
  assert.ok(overview().workspace.missing.startsWith(`${gone} was open before and is not there any more`), 'the agent is told too');
});

test('a refused switch keeps the report', () => {
  assert.throws(() => W.openWorkspace(gone), /There is no folder/);
  assert.equal(W.workspaceInfo().missing.path, gone);
});

test('the report ends when the folder is back and opened', () => {
  fs.mkdirSync(gone);
  assert.equal(W.workspaceInfo().missing.path, gone);
  const info = W.openWorkspace(gone);
  assert.equal(info.missing, null);
  assert.equal(overview().workspace.missing, undefined);
  assert.equal(info.current.path, gone);
});

for (const [what, open] of [['the sample is chosen on purpose', () => null], ['another folder is opened', () => fs.mkdtempSync(path.join(TMP, 'other-'))]]) {
  test(`the report ends when ${what}`, async () => {
    const { spawnSync } = await import('node:child_process');
    const lost = path.join(TMP, 'lost');
    fs.writeFileSync(config, JSON.stringify({ current: lost, recent: [lost] }));
    const code = `const W = await import('./server/workspace.js'); const before = W.workspaceInfo().missing; const after = W.openWorkspace(${JSON.stringify(open())}).missing; console.log(JSON.stringify({ before, after }));`;
    const out = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env: process.env });
    assert.equal(out.status, 0, out.stderr);
    assert.deepEqual(JSON.parse(out.stdout), { before: { path: lost, name: 'lost' }, after: null });
  });
}

test('the open folder deleted while Flipbook runs is marked gone and not made again', () => {
  const dir = path.join(TMP, 'short lived');
  fs.mkdirSync(dir);
  assert.equal('gone' in W.openWorkspace(dir).current, false);
  fs.rmSync(dir, { recursive: true });
  const { current } = W.workspaceInfo();
  assert.equal(current.gone, true);
  assert.equal(current.path, dir);
  assert.ok(!fs.existsSync(dir));
  W.openWorkspace(null);
});

test('the report ends when the missing folder is taken off the recent list', async () => {
  const { spawnSync } = await import('node:child_process');
  const lost = path.join(TMP, 'lost');
  fs.writeFileSync(config, JSON.stringify({ current: lost, recent: [lost] }));
  const code = `const W = await import('./server/workspace.js'); const info = W.forgetWorkspace(${JSON.stringify(lost)}); console.log(JSON.stringify([info.missing, info.recent]));`;
  const out = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env: process.env });
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(JSON.parse(out.stdout), [null, []]);
  const saved = JSON.parse(fs.readFileSync(config, 'utf8'));
  assert.deepEqual([saved.current, saved.recent], [null, []]);
});
