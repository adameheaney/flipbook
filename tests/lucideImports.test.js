import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ICON_PREFIX, iconData, iconFiles, lucideLoader, rewriteLucide } from '../server/compile/lucide.js';

const root = path.resolve(import.meta.dirname, '..');
const loader = lucideLoader(root);
const icons = loader.icons();

test('every lucide icon name and alias maps to its own file', () => {
  assert.ok(icons.size > 1000);
  assert.equal(icons.get('X'), 'x');
  assert.equal(icons.get('XIcon'), 'x');
  assert.equal(icons.get('LucideX'), 'x');
  assert.equal(icons.has('Icon'), false);
  assert.equal(icons.has('createLucideIcon'), false);
});

test('a design imports each icon on its own instead of the whole library', () => {
  const out = rewriteLucide(`import { Search, X as Close } from 'lucide-react';\nconst a = 1;`, icons);
  assert.equal(out, `import Search from '${ICON_PREFIX}search'; import Close from '${ICON_PREFIX}x';\nconst a = 1;`);
});

test('names that are not icons stay with lucide-react, types included', () => {
  const out = rewriteLucide(`import { Plus, LucideProvider, type LucideProps } from "lucide-react";`, icons);
  assert.equal(out, `import Plus from '${ICON_PREFIX}plus'; import { LucideProvider, type LucideProps } from 'lucide-react';`);
  assert.equal(rewriteLucide(`import type { LucideProps } from 'lucide-react';`, icons), null);
  assert.equal(rewriteLucide(`import * as L from 'lucide-react';`, icons), null);
  assert.equal(rewriteLucide(`import { Button } from '@ds/Button';`, icons), null);
});

test('the rewrite keeps line numbers', () => {
  const src = `import {\n  Search,\n  Bell,\n} from 'lucide-react';\nexport const x = 1;`;
  const out = rewriteLucide(src, icons);
  assert.equal(out.split('\n').length, src.split('\n').length);
  assert.equal(out.split('\n')[4], 'export const x = 1;');
  assert.ok(out.includes(`import Bell from '${ICON_PREFIX}bell';`));
});

test('an icon module draws the same data lucide ships', () => {
  const source = fs.readFileSync(path.join(root, 'node_modules/lucide-react/dist/esm/icons/x.mjs'), 'utf8');
  const data = iconData(source);
  assert.match(data, /name: "x"/);
  const mod = loader.module('x');
  assert.ok(mod.startsWith(`import { createLucideIcon } from '@flipbook/lucide-core';`));
  assert.ok(mod.includes(data));
  assert.equal(loader.module('../x'), null);
  assert.equal(loader.module('no-such-icon'), null);
});

test('the export list parser reads aliases on one line', () => {
  const map = iconFiles(`export { default as A, default as AIcon } from './icons/a-b.mjs';\nexport { default as Icon } from './Icon.mjs';`);
  assert.deepEqual([...map], [['A', 'a-b'], ['AIcon', 'a-b']]);
});
