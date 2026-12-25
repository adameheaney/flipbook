import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { INSTALLERS, createUpdates, download, installerFor, isNewer, updateIn } from '../desktop/update.js';

const BYTES = Buffer.from('the real installer');
const right = { sha256: createHash('sha256').update(BYTES).digest('hex'), size: BYTES.length };
const release = (version, files = INSTALLERS) => ({ version, notes: { about: 'Two things.', groups: [] }, files: Object.fromEntries(files.map((name) => [name, right])) });
const HERE = { version: '0.1.0', installer: 'Flipbook-Setup.exe' };

function folder(t) {
  const at = fs.mkdtempSync(path.join(os.tmpdir(), 'flipbook-update-'));
  t.after(() => fs.rmSync(at, { recursive: true, force: true }));
  return path.join(at, 'updates');
}

test('only a higher version is newer', () => {
  for (const there of ['v0.1.1', 'v0.2.0', 'v1.0.0', '0.10.0']) assert.ok(isNewer(there, '0.1.0'), there);
  assert.ok(isNewer('v0.10.0', '0.9.9'));
  for (const there of ['v0.1.0', 'v0.0.9', 'v0.2.0-rc1', 'nightly', '', undefined]) assert.ok(!isNewer(there, '0.1.0'), String(there));
});

test('each computer gets its own installer', () => {
  assert.deepEqual([installerFor('win32', 'x64'), installerFor('darwin', 'arm64'), installerFor('darwin', 'x64'), installerFor('darwin', 'x64', true), installerFor('linux', 'x64')], [INSTALLERS[0], INSTALLERS[1], INSTALLERS[2], INSTALLERS[1], INSTALLERS[3]]);
});

test('an update names its version, and its file in that release', () => {
  assert.deepEqual(updateIn(release('0.2.0'), HERE), { version: '0.2.0', notes: { about: 'Two things.', groups: [] }, file: { url: 'https://github.com/adameheaney/flipbook/releases/download/v0.2.0/Flipbook-Setup.exe', name: 'Flipbook-0.2.0.exe', ...right } });
});

test('there is no update without a newer version and a fingerprint for this computer', () => {
  for (const data of [null, {}, release('0.1.0'), release('0.2.0', ['Flipbook-Linux.deb']), { ...release('0.2.0'), files: { 'Flipbook-Setup.exe': { size: 4 } } }, { ...release('0.2.0'), files: { 'Flipbook-Setup.exe': { ...right, size: '4' } } }, release('../../evil')]) assert.equal(updateIn(data, HERE), null);
});

test('a download that is not the signed file is deleted', async (t) => {
  const at = folder(t);
  fs.mkdirSync(at);
  const to = path.join(at, 'Flipbook.exe');
  for (const sent of ['the fake installer', 'short', 'a much longer file than the one that was signed']) {
    await assert.rejects(download({ url: 'x', ...right }, to, async () => new Response(sent)), /not the one/);
    assert.deepEqual(fs.readdirSync(at), []);
  }
  await assert.rejects(download({ url: 'x', ...right }, to, async () => new Response('', { status: 404 })), /didn’t start/);
  await download({ url: 'x', ...right }, to, async () => new Response(BYTES));
  assert.deepEqual(fs.readFileSync(to), BYTES);
});

test('an installer opens only after its download was checked, and is checked again', async (t) => {
  const at = folder(t);
  const opened = [];
  let asked = 0;
  let data = release('0.2.0');
  const updates = createUpdates({ ...HERE, own: true, folder: at, source: async () => data, get: async () => (asked++, new Response(BYTES)), run: async (file) => (opened.push(file), '') });
  assert.deepEqual(await updates.look(), { version: '0.2.0', notes: { about: 'Two things.', groups: [] }, size: BYTES.length });
  await assert.rejects(updates.open(), /Download it first/);
  await Promise.all([updates.download(), updates.download()]);
  await updates.download();
  assert.equal(asked, 1);
  await updates.open();
  const file = path.join(at, 'Flipbook-0.2.0.exe');
  assert.deepEqual(opened, [file]);
  fs.writeFileSync(file, 'the fake installer');
  await assert.rejects(updates.open(), /changed after/);
  assert.ok(!fs.existsSync(file));
  assert.equal(opened.length, 1);
  await updates.download();
  assert.equal(asked, 2);
  data = null;
  await assert.rejects(updates.download(), /no newer version/);
});

test('old installers go when Flipbook starts, but never from a folder that is not its own', (t) => {
  const at = folder(t);
  fs.mkdirSync(at);
  const start = (own) => createUpdates({ ...HERE, own, folder: at, source: async () => null });
  start(false);
  assert.ok(fs.existsSync(at));
  start(true);
  assert.ok(!fs.existsSync(at));
});
