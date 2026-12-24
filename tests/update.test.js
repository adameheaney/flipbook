import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAGES } from '../site/pages.ts';
import { SITE } from '../site/release.ts';
import { LATEST, createUpdates, installerFor, isNewer, updateIn } from '../desktop/update.js';

const FILES = ['Flipbook-Setup.exe', 'Flipbook-Mac-Apple-silicon.dmg', 'Flipbook-Mac-Intel.dmg', 'Flipbook-Linux.deb'];
const release = (tag, files = FILES) => ({ tag_name: tag, assets: files.map((name) => ({ name, browser_download_url: `https://github.com/adameheaney/flipbook/releases/download/${tag}/${name}` })) });
const HERE = { version: '0.1.0', installer: 'Flipbook-Setup.exe' };
const HOUR = 60 * 60 * 1000;

test('only a higher version is newer', () => {
  for (const there of ['v0.1.1', 'v0.2.0', 'v1.0.0', '0.10.0']) assert.ok(isNewer(there, '0.1.0'), there);
  assert.ok(isNewer('v0.10.0', '0.9.9'));
  for (const there of ['v0.1.0', 'v0.0.9', 'v0.2.0-rc1', 'nightly', '', undefined]) assert.ok(!isNewer(there, '0.1.0'), String(there));
});

test('each computer gets its own installer', () => {
  assert.deepEqual([installerFor('win32', 'x64'), installerFor('darwin', 'arm64'), installerFor('darwin', 'x64'), installerFor('darwin', 'x64', true), installerFor('linux', 'x64')], [FILES[0], FILES[1], FILES[2], FILES[1], FILES[3]]);
});

test('an update names its version and the installer in that release', () => {
  assert.deepEqual(updateIn(release('v0.2.0'), HERE), { version: '0.2.0', url: 'https://github.com/adameheaney/flipbook/releases/download/v0.2.0/Flipbook-Setup.exe', news: `${SITE}${PAGES.changelog.path}#v0.2.0` });
});

test('there is no update without a newer release, its installer, or an address in this repository', () => {
  assert.equal(updateIn(release('v0.1.0'), HERE), null);
  assert.equal(updateIn(release('v0.2.0', ['Flipbook-Linux.deb']), HERE), null);
  assert.equal(updateIn({ tag_name: 'v0.2.0', assets: [{ name: 'Flipbook-Setup.exe', browser_download_url: 'https://example.test/Flipbook-Setup.exe' }] }, HERE), null);
  assert.equal(updateIn({ message: 'Not Found' }, HERE), null);
});

test('GitHub is asked once, and again after six hours', async () => {
  let at = 0;
  const asked = [];
  let tag = 'v0.1.0';
  const updates = createUpdates({ ...HERE, now: () => at, ask: async (url) => (asked.push(url), Response.json(release(tag))) });
  assert.deepEqual(await Promise.all([updates(), updates()]), [null, null]);
  tag = 'v0.2.0';
  at = 5 * HOUR;
  assert.equal(await updates(), null);
  assert.deepEqual(asked, [LATEST]);
  at = 6 * HOUR;
  assert.equal((await updates()).version, '0.2.0');
  assert.equal(asked.length, 2);
});

test('a failed check keeps what it knew and tries again after half an hour', async () => {
  let at = 0;
  let asked = 0;
  let answer = async () => Response.json(release('v0.2.0'));
  const updates = createUpdates({ ...HERE, now: () => at, ask: () => (asked++, answer()) });
  await updates();
  at = 6 * HOUR;
  answer = async () => { throw new Error('offline'); };
  assert.equal((await updates()).version, '0.2.0');
  at += HOUR / 4;
  await updates();
  assert.equal(asked, 2);
  at += HOUR / 4;
  answer = async () => new Response('', { status: 403 });
  assert.equal((await updates()).version, '0.2.0');
  assert.equal(asked, 3);
});
