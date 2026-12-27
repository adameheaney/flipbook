import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LIBRARIES } from '../server/directions/libraryData.js';
import { REFERENCES } from '../server/directions/referenceData.js';
import { SITES } from '../server/directions/siteData.js';

test('every built-in library has a picture of its components', () => {
  for (const l of LIBRARIES) assert.ok(fs.existsSync(new URL(`../public/library-pictures/${l.id}.webp`, import.meta.url)), `${l.id} has no picture`);
});

test('no picture is left behind for a library that was removed', () => {
  const ids = new Set(LIBRARIES.map((l) => l.id));
  for (const f of fs.readdirSync(new URL('../public/library-pictures/', import.meta.url))) assert.ok(ids.has(f.replace(/\.webp$/, '')), `${f} belongs to no library`);
});

for (const [kind, list] of [['reference', REFERENCES], ['site', SITES]])
  test(`every built-in ${kind} has a picture and a logo, and none is left behind`, () => {
    const ids = list.map((e) => `${e.id}.webp`).sort();
    for (const what of ['pictures', 'logos']) assert.deepEqual(fs.readdirSync(new URL(`../public/${kind}-${what}/`, import.meta.url)).sort(), ids, `${kind}-${what}`);
  });

test('the catalog carries library, reference and site pictures, and logos where there are any', async () => {
  const { flavorCatalog } = await import('../server/directions/flavors.js');
  const { libraries, references, sites } = flavorCatalog();
  assert.equal(libraries.list[0].image, `/library-pictures/${libraries.list[0].id}.webp`);
  assert.equal(libraries.list[0].logo, undefined);
  for (const [kind, first] of [['reference', references.list[0]], ['site', sites.list[0]]]) {
    assert.equal(first.image, `/${kind}-pictures/${first.id}.webp`);
    assert.equal(first.logo, `/${kind}-logos/${first.id}.webp`);
  }
});
