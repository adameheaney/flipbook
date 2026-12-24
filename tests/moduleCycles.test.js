import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';

const ROOT = path.resolve(import.meta.dirname, '..');
const ENDINGS = ['', '.ts', '.tsx', '.js'];

function codeIn(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const at = `${dir}/${e.name}`;
    if (e.isDirectory()) return /^server\/(?:sample|starter)$/.test(at) ? [] : codeIn(at);
    return /\.(?:js|mjs|tsx?)$/.test(e.name) && !e.name.endsWith('.d.ts') ? [at] : [];
  });
}

test('no module of the server or the app imports itself in a circle', () => {
  const files = new Set([...codeIn('server'), ...codeIn('src')]);
  const imports = new Map([...files].map((file) => {
    const { module } = parseSync(file, fs.readFileSync(path.join(ROOT, file), 'utf8'));
    const used = [...module.staticImports.filter((i) => !i.entries.length || i.entries.some((e) => !e.isType)).map((i) => i.moduleRequest.value), ...module.staticExports.flatMap((e) => e.entries).filter((e) => e.moduleRequest && !e.isType).map((e) => e.moduleRequest.value)];
    return [file, used.filter((s) => s.startsWith('.')).map((s) => ENDINGS.map((x) => path.posix.join(path.posix.dirname(file), s) + x).find((f) => files.has(f))).filter(Boolean)];
  }));
  const done = new Set();
  const circles = [];
  const visit = (file, trail) => {
    if (trail.includes(file)) return void circles.push([...trail.slice(trail.indexOf(file)), file].join(' > '));
    if (done.has(file)) return;
    for (const next of imports.get(file)) visit(next, [...trail, file]);
    done.add(file);
  };
  for (const file of files) visit(file, []);
  assert.deepEqual(circles, []);
});
