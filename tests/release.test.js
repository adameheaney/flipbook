import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FLIPBOOK_DIR } from './setup.js';
import { isNewer } from '../desktop/update.js';
import { FILES, PREVIEW, notesFor, setVersion } from '../scripts/release.mjs';
import { VERSIONS } from '../site/changelog/versions.ts';
import { LINKS, PROMPT } from '../site/release.ts';

const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8');
const previewed = (root) => JSON.parse(read(root, PREVIEW)).define['import.meta.env.FLIPBOOK_VERSION'];
const named = (root) => [previewed(root), ...FILES.flatMap((file) => {
  const about = JSON.parse(read(root, file));
  return about.packages ? [about.version, about.packages[''].version] : [about.version];
})];
const entry = { id: '0.2.0', date: 'May 2030', about: 'Two things.', groups: [{ title: 'New', items: ['One $& thing.'] }, { title: 'Fixed', items: ['Another.'] }] };

function copy(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flipbook-release-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'desktop'));
  fs.mkdirSync(path.dirname(path.join(root, PREVIEW)), { recursive: true });
  fs.writeFileSync(path.join(root, PREVIEW), `${JSON.stringify({ define: { 'import.meta.env.FLIPBOOK_VERSION': '0.1.0' } }, null, 2)}\n`);
  for (const file of FILES) {
    const about = JSON.parse(read(FLIPBOOK_DIR, file));
    about.version = '0.1.0';
    if (about.packages) about.packages[''].version = '0.1.0';
    fs.writeFileSync(path.join(root, file), `${JSON.stringify(about, null, 2)}\n`);
  }
  return root;
}

test('every place names the same version, and the changelog starts with it', () => {
  assert.deepEqual([...new Set(named(FLIPBOOK_DIR))], [VERSIONS[0].id]);
  VERSIONS.slice(1).forEach((v, n) => assert.ok(isNewer(VERSIONS[n].id, v.id), `${VERSIONS[n].id} is above ${v.id}`));
});

test('a release changes the version everywhere and nothing else', (t) => {
  const root = copy(t);
  const before = FILES.map((file) => read(root, file));
  assert.equal(setVersion('0.2.0', { root, versions: [entry] }), '0.1.0');
  assert.deepEqual([...new Set(named(root))], ['0.2.0']);
  FILES.forEach((file, n) => {
    const [a, b] = [before[n].split('\n'), read(root, file).split('\n')];
    assert.equal(a.length, b.length);
    assert.ok(a.every((line, i) => line === b[i] || /"version"/.test(line)), file);
  });
});

test('a release is refused, and nothing written, without a newer number and a finished entry', (t) => {
  const root = copy(t);
  const tried = (id, versions = [entry]) => () => setVersion(id, { root, versions });
  for (const id of [undefined, '', 'v0.2.0', '0.2', '0.2.0-rc1', '0.02.0']) assert.throws(tried(id), /three numbers/, String(id));
  for (const id of ['0.1.0', '0.0.9']) assert.throws(tried(id), /not newer/, id);
  assert.throws(tried('0.3.0'), /Write what changed first/);
  assert.throws(tried('0.2.0', [{ ...entry, groups: [] }]), /needs a date/);
  assert.throws(tried('0.2.0', [{ ...entry, groups: [{ title: 'New', items: [''] }] }]), /needs a date/);
  assert.deepEqual([...new Set(named(root))], ['0.1.0']);
});

test('the release notes carry the words of the changelog', () => {
  const template = read(FLIPBOOK_DIR, '.github/release-notes.md');
  const notes = notesFor('0.2.0', template, [entry]);
  assert.match(notes, /## What’s new in 0\.2\.0\n\nTwo things\.\n\n### New\n\n- One \$& thing\.\n\n### Fixed\n\n- Another\.\n\n## Download/);
  assert.ok(!notes.includes('<!--'));
  assert.throws(() => notesFor('0.3.0', template, [entry]), /no entry/);
  assert.ok(VERSIONS[0].groups.every((g) => g.items.every((x) => notesFor(VERSIONS[0].id, template).includes(x))));
});

test('the README offers the same downloads and prompt for agents as the website', () => {
  const readme = read(FLIPBOOK_DIR, 'README.md').replaceAll('\r\n', '\n');
  for (const link of Object.values(LINKS)) assert.ok(readme.includes(`](${link})`), link);
  assert.ok(readme.includes(`\n${PROMPT}\n`));
});
