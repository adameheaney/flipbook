import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LIBRARIES } from '../server/directions/libraryData.js';

test('every built-in library has a picture of its components', () => {
  for (const l of LIBRARIES) assert.ok(fs.existsSync(new URL(`../public/library-pictures/${l.id}.webp`, import.meta.url)), `${l.id} has no picture`);
});

test('no picture is left behind for a library that was removed', () => {
  const ids = new Set(LIBRARIES.map((l) => l.id));
  for (const f of fs.readdirSync(new URL('../public/library-pictures/', import.meta.url))) assert.ok(ids.has(f.replace(/\.webp$/, '')), `${f} belongs to no library`);
});

test('the catalog carries a library picture, and references have none', async () => {
  const { flavorCatalog } = await import('../server/directions/flavors.js');
  const { libraries, references } = flavorCatalog();
  assert.equal(libraries.list[0].image, `/library-pictures/${libraries.list[0].id}.webp`);
  assert.ok(references.list.every((r) => !r.image));
});
