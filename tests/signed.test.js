import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newsIn } from '../desktop/news.js';
import { SIGNED, createSource, createTrust, folderOf, openSigned } from '../desktop/signed.js';
import { INSTALLERS } from '../desktop/update.js';
import { approvalOf, checkNews, filesOf, lockKey, makeKey, nextNumber, openedWith, passphraseFileOf, plain, readKeys, retiredIn, seal, unlockKey } from '../scripts/signing.mjs';
import { needKeys } from '../scripts/release.mjs';
import { createNews } from '../src/flipbook/shell/news.ts';

const HOUR = 60 * 60 * 1000;
const PASSPHRASE = 'a long enough passphrase';
const made = { main: makeKey(), backup: makeKey(), thief: makeKey() };
const KEYS = { main: made.main.publicKey, backup: made.backup.publicKey };
const held = Object.fromEntries(Object.entries(made).map(([by, key]) => [by, unlockKey(lockKey(by, key, PASSPHRASE), PASSPHRASE)]));
const signed = (sequence, data, by = 'main', kind = 'news') => seal(kind, sequence, data, held[by], KEYS);

function source({ kept = '', trust = createTrust(KEYS), kind = 'news' } = {}) {
  const at = { time: 0, asked: 0, kept, trust, answer: () => new Response('', { status: 404 }) };
  at.look = createSource({ kind, trust, now: () => at.time, ask: async () => (at.asked++, at.answer()), kept: { read: () => at.kept, write: (text) => (at.kept = text) } });
  at.gets = (text) => {
    at.answer = () => new Response(text);
    at.time += 6 * HOUR;
    return at.look();
  };
  return at;
}

test('only what a key of Flipbook signed, for that use, is opened', () => {
  const text = signed(3, { a: 1 });
  assert.deepEqual(openSigned(text, 'news', KEYS), { by: 'main', sequence: 3, data: { a: 1 } });
  assert.throws(() => openSigned(text, 'release', KEYS), /signature is wrong/);
  assert.throws(() => openSigned(text, 'news', { main: '', backup: '' }), /not signed with a key/);
  const envelope = JSON.parse(text);
  const changed = Buffer.from(JSON.stringify({ sequence: 3, data: { a: 2 } })).toString('base64');
  for (const other of [{ payload: changed }, { by: 'backup' }, { signature: '' }]) assert.throws(() => openSigned(JSON.stringify({ ...envelope, ...other }), 'news', KEYS), /signature is wrong/);
  for (const by of ['thief', '__proto__', 'constructor', undefined]) assert.throws(() => openSigned(JSON.stringify({ ...envelope, by }), 'news', KEYS), /not signed with a key/);
  assert.throws(() => seal('news', 1, {}, { by: 'main', key: held.thief.key }, KEYS), /signature is wrong/);
  assert.throws(() => signed(0, {}), /no number/);
});

test('an older signed file is not taken again, also after a restart', async () => {
  const first = source();
  assert.equal(await first.gets(signed(2, 'two')), 'two');
  assert.equal(await first.gets(signed(1, 'one')), 'two');
  assert.equal(await first.gets('not even JSON'), 'two');
  const again = source({ kept: first.kept });
  assert.equal(await again.gets(signed(1, 'one')), 'two');
  assert.equal(await again.gets(signed(3, 'three')), 'three');
});

test('a changed file on this computer is not trusted', async () => {
  const text = JSON.parse(signed(9, 'nine'));
  const at = source({ kept: JSON.stringify({ ...text, signature: '' }) });
  assert.equal(await at.look(), null);
});

test('the backup key retires the main key for updates and news at once', async () => {
  const trust = createTrust(KEYS);
  const news = source({ trust });
  const release = source({ trust, kind: 'release' });
  assert.equal(await news.gets(signed(Number.MAX_SAFE_INTEGER, 'from a thief')), 'from a thief');
  assert.equal(await release.gets(signed(1, 'safe', 'backup', 'release')), 'safe');
  assert.equal(await news.look(), null);
  assert.equal(await news.gets(signed(Number.MAX_SAFE_INTEGER, 'again')), null);
  assert.equal(await news.gets(signed(1, 'mine', 'backup')), 'mine');
  assert.equal(await source({ kept: news.kept }).gets(signed(5, 'later')), 'mine');
});

test('GitHub is asked once, again after six hours, and half an hour after a failure', async () => {
  const at = source();
  await Promise.all([at.look(), at.look()]);
  assert.equal(at.asked, 1);
  at.time = HOUR / 2;
  at.answer = () => new Response(signed(1, 'one'));
  assert.equal(await at.look(), 'one');
  at.time += 5 * HOUR;
  await at.look();
  assert.equal(at.asked, 2);
  at.answer = () => new Response('x'.repeat(300 * 1024));
  at.time += HOUR;
  assert.equal(await at.look(), 'one');
  assert.equal(at.asked, 3);
});

test('news is one plain line that ends, with at most one https link', () => {
  const now = Date.parse('2027-01-01');
  const news = { id: 'a', text: 'Something new.', link: { label: 'See it', url: 'https://example.com/' }, until: '2027-02-01' };
  assert.deepEqual(newsIn({ news }, now), { id: 'a', text: news.text, link: news.link });
  assert.equal(newsIn({ news: { ...news, link: null } }, now).link, null);
  assert.equal(newsIn({ news }, Date.parse('2027-02-02')), null);
  for (const url of ['http://example.com', 'file:///C:/x.exe', 'javascript:alert(1)', 'https://user:pass@example.com', '']) assert.equal(newsIn({ news: { ...news, link: { label: 'See it', url } } }, now), null, url);
  for (const wrong of [{ text: '' }, { text: 'x'.repeat(91) }, { text: 'a\nb' }, { text: 'a\u202eb' }, { until: 'soon' }, { id: 4 }]) assert.equal(newsIn({ news: { ...news, ...wrong } }, now), null);
  for (const none of [null, {}, { news: null }]) assert.equal(newsIn(none, now), null);
});

test('news is checked before it is signed', () => {
  const now = Date.parse('2027-01-01');
  const draft = { text: 'Something new.', link: { label: 'See it', url: 'https://example.com/' }, until: '2027-02-01' };
  const ready = checkNews(draft, now);
  assert.ok(newsIn({ news: ready }, now));
  assert.notEqual(checkNews({ ...draft, text: 'Another.' }, now).id, ready.id);
  assert.throws(() => checkNews({ ...draft, until: '2026-01-01' }, now), /still to come/);
  assert.throws(() => checkNews({ ...draft, until: '2029-01-01' }, now), /more than a year/);
  assert.throws(() => checkNews({ ...draft, link: { label: 'See it', url: 'http://example.com' } }, now), /https/);
});

test('the passphrase file is the one beside the key', () => {
  assert.equal(passphraseFileOf('C:\\keys\\main.key.json'), 'C:\\keys\\main.passphrase.txt');
  assert.equal(passphraseFileOf('/usb/flipbook-backup.key.json'), '/usb/flipbook-backup.passphrase.txt');
});

test('a yes counts only for exactly what was shown', () => {
  const shown = { release: { version: '0.2.0', commit: 'a' } };
  assert.equal(approvalOf(shown), approvalOf(structuredClone(shown)));
  assert.notEqual(approvalOf(shown), approvalOf({ release: { version: '0.2.0', commit: 'b' } }));
});

test('a key file opens only with its passphrase', () => {
  const text = lockKey('main', made.main, PASSPHRASE);
  assert.ok(!text.includes(made.main.privateKey.toString('base64')));
  assert.throws(() => unlockKey(text, 'another long passphrase'), /does not open/);
  assert.throws(() => lockKey('main', made.main, 'short'), /at least 16/);
});

test('a release holds each installer and nothing else', () => {
  const assets = INSTALLERS.map((name) => ({ name, size: 1, sha256: 'a' }));
  assert.deepEqual(Object.keys(filesOf(assets)), INSTALLERS);
  assert.throws(() => filesOf(assets.slice(1)), /nothing else/);
  assert.throws(() => filesOf([...assets, { name: 'extra.exe' }]), /nothing else/);
  assert.equal(plain('a\u001b[2Jb\u202e'), 'a [2Jb ');
});

test('a stolen main key cannot use up the numbers of the backup key', () => {
  const thief = signed(Number.MAX_SAFE_INTEGER, 'from a thief');
  assert.throws(() => nextNumber('main', openedWith(thief, 'news', KEYS)), /used up/);
  assert.equal(nextNumber('backup', openedWith(thief, 'news', KEYS)), 1);
  assert.equal(nextNumber('main', openedWith(signed(4, ''), 'news', KEYS), 7), 8);
  assert.equal(nextNumber('main', openedWith('broken', 'news', KEYS)), 1);
  assert.equal(retiredIn({ news: thief }, KEYS), false);
  assert.equal(retiredIn({ news: thief, release: signed(1, null, 'backup', 'release') }, KEYS), true);
});

test('each pair of keys has a folder of its own, so older copies keep getting updates', async () => {
  const asked = [];
  const look = createSource({ kind: 'release', trust: createTrust(KEYS), kept: { read: () => '', write() {} }, ask: async (url) => (asked.push(url), new Response('', { status: 404 })) });
  await look();
  assert.deepEqual(asked, [`${SIGNED}${folderOf(KEYS)}/release.json`]);
  assert.notEqual(folderOf(KEYS), folderOf({ main: KEYS.backup, backup: KEYS.main }));
  assert.deepEqual(readKeys(`export const KEYS = { main: '${KEYS.main}', backup: '${KEYS.backup}' };\n`), KEYS);
  for (const text of ["export const KEYS = { main: '', backup: '' };", '']) assert.throws(() => readKeys(text), /no keys/);
});

test('a version is not released without two keys', () => {
  assert.throws(() => needKeys({ main: '', backup: '' }), /could never be updated/);
  assert.throws(() => needKeys({ main: 'a', backup: 'a' }), /could never be updated/);
  needKeys(KEYS);
});

test('closed news stays closed, and news can be turned off', () => {
  const data = new Map();
  const store = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const news = createNews(store);
  assert.deepEqual(news.get(), { on: true, closed: [] });
  news.close('a');
  news.turn(false);
  assert.deepEqual(createNews(store).get(), { on: false, closed: ['a'] });
  const other = createNews(store);
  other.turn(true);
  news.close('b');
  assert.deepEqual(news.get(), { on: true, closed: ['a', 'b'] });
  other.reread('flipbook.news');
  assert.deepEqual(other.get(), news.get());
  data.set('flipbook.news', 'broken');
  assert.deepEqual(createNews(store).get(), { on: true, closed: [] });
});
