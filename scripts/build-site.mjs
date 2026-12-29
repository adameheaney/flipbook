import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'vite';
import { COUNTER, PAGES } from '../site/pages.ts';
import { RELEASE, unfinished, unreachable } from '../site/publish.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'site', 'dist');
const RENDER = path.join(ROOT, 'node_modules', '.site-render');
const EMPTY = '<div id="root"></div>';

const { values } = parseArgs({ options: { publish: { type: 'boolean' }, to: { type: 'string' } } });
if (values.publish) {
  const left = unfinished(RELEASE);
  if (values.to !== undefined && values.to.replace(/\/*$/, '/') !== RELEASE.site) left.push(`SITE is ${RELEASE.site}, but GitHub Pages will serve it at ${values.to || 'an unknown address'}`);
  if (!left.length) left.push(...(await unreachable(RELEASE)));
  if (left.length) {
    console.error(`The site is not ready to publish. Fix these in site/release.ts:\n${left.map((x) => `  ${x}`).join('\n')}`);
    process.exit(1);
  }
}

const options = { configFile: path.join(ROOT, 'site', 'vite.config.js'), configLoader: 'native', logLevel: 'warn' };
await build(options);
await build({ ...options, build: { ssr: true } });

const { render } = await import(pathToFileURL(path.join(RENDER, 'render.js')).href);
for (const [id, { file }] of Object.entries(PAGES)) {
  const at = path.join(DIST, file);
  const html = fs.readFileSync(at, 'utf8');
  if (!html.includes(EMPTY)) throw new Error(`${file} has no empty page to fill`);
  if (!html.includes('</body>')) throw new Error(`${file} has no end to its body`);
  const page = values.publish ? html.replace('</body>', () => `  ${COUNTER}\n  </body>`) : html;
  fs.writeFileSync(at, page.replace(EMPTY, () => `<div id="root">${render(id)}</div>`));
}
fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
fs.rmSync(RENDER, { recursive: true, force: true });
console.log(`Wrote ${path.relative(ROOT, DIST)}`);
