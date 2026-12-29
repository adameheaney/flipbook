import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../brand.js';
import { gitignoreFilter } from './gitignore.js';

const MAX_ENTRIES = 60000;

const HARD_SKIP = new Set(['node_modules', DATA_DIR, 'dist', 'build', 'out', 'coverage', 'bower_components', 'target', 'storybook-static', 'playwright-report', 'test-results']);
const TEST_DIRS = new Set(['__tests__', '__mocks__', '__fixtures__', 'fixtures', 'tests', 'test', 'e2e', 'cypress']);
export const DEFERRED_DIRS = new Set(['vendor']);
const GALLERY_FILE = /\.(stories|story|demo|demos|examples?)\.[a-z]+$/i;
const MAX_GALLERIES = 400;

export const CODE_EXT = new Set(['tsx', 'jsx', 'ts', 'js', 'mjs', 'mts', 'cjs']);
const STYLE_EXT = new Set(['css', 'scss', 'sass', 'less']);

export const NOT_A_COMPONENT_FILE = /(\.d\.ts|\.(test|spec|stories|story|cy|e2e)\.[a-z]+)$/i;
export const CONFIG_FILE = /\.config\.[cm]?[jt]s$/i;

export const PLAYGROUND_DIRS = new Set(['demo', 'demos', 'example', 'examples', 'playground', 'playgrounds', 'stories', 'storybook', '.storybook', 'docs', 'doc', 'dev', 'sandbox', 'preview', 'site', 'website', 'www']);

const STAMPED = /\.(?:[cm]?[jt]sx?|css|s[ac]ss|less|json|vue|svelte|astro)$/i;
const PLACES = /(?:\.json|\.config\.[cm]?[jt]s|federation[^/]*\.[cm]?[jt]s)$/i;

const stampAt = (root, rel) => {
  const s = fs.statSync(path.join(root, rel), { throwIfNoEntry: false });
  return `${rel}:${s ? `${s.mtimeMs}:${s.size}` : '-'}`;
};
const stampedIn = (root) => {
  const tree = walkTree(root);
  return { tree, files: [...tree.files, ...tree.deferredCode, ...tree.deferredStyle].filter((rel) => STAMPED.test(rel)) };
};

export function treeStamps(root) {
  const { tree, files: rels } = stampedIn(root);
  const files = rels.map((rel) => [rel, stampAt(root, rel)]);
  return { tree, stamp: files.map(([, at]) => at).join('|'), places: files.map(([rel, at]) => (PLACES.test(rel) ? at : rel)).join('|') };
}

export const placesStamp = (root) => stampedIn(root).files.map((rel) => (PLACES.test(rel) ? stampAt(root, rel) : rel)).join('|');

export function walkTree(root) {
  const out = { files: [], code: [], style: [], pkgs: [], tsconfigs: [], bundlerConfigs: [], tailwindConfigs: [], deferredCode: [], deferredStyle: [], galleries: [], truncated: false };
  let entries = 0;
  const ignored = gitignoreFilter(root);
  const stack = [{ dir: root, rel: '', deferred: false }];
  while (stack.length) {
    const { dir, rel, deferred } = stack.shift();
    let list;
    try {
      list = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    if (rel && list.some((e) => e.name === 'tokens.json') && list.some((e) => e.name === 'standards.json')) continue;
    list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of list) {
      if (++entries > MAX_ENTRIES) {
        out.truncated = true;
        return out;
      }
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (e.name.startsWith('.') || HARD_SKIP.has(e.name) || TEST_DIRS.has(e.name) || ignored(r, true)) continue;
        stack.push({ dir: path.join(dir, e.name), rel: r, deferred: deferred || DEFERRED_DIRS.has(e.name) });
        continue;
      }
      if (!e.isFile()) continue;
      if (ignored(r, false)) continue;
      if (!deferred) out.files.push(r);
      const name = e.name;
      if (name === 'package.json') {
        out.pkgs.push(r);
        continue;
      }
      if (/^(ts|js)config\.json$/.test(name) && !deferred) {
        out.tsconfigs.push(r);
        continue;
      }
      if (/^tailwind\.config\./.test(name) && !deferred) out.tailwindConfigs.push(r);
      if (/^(vite|webpack)\.config\.[cm]?[jt]s$/.test(name) && !deferred) {
        out.bundlerConfigs.push(r);
        continue;
      }
      if (CONFIG_FILE.test(name)) continue;
      const m = /\.([a-z0-9]+)$/i.exec(name);
      const ext = m ? m[1].toLowerCase() : '';
      if (CODE_EXT.has(ext) && !NOT_A_COMPONENT_FILE.test(name)) (deferred ? out.deferredCode : out.code).push(r);
      if (CODE_EXT.has(ext) && !deferred && !/\.d\.ts$/i.test(name) && out.galleries.length < MAX_GALLERIES && (GALLERY_FILE.test(name) || r.split('/').slice(0, -1).some((d) => PLAYGROUND_DIRS.has(d.toLowerCase())))) out.galleries.push(r);
      else if (STYLE_EXT.has(ext)) (deferred ? out.deferredStyle : out.style).push(r);
    }
  }
  return out;
}
