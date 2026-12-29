import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { SHARED } from './compiler.js';
import { exportNames } from './lucide.js';
import { PROJECT } from '../packagePaths.js';

export const SHARED_PREFIX = '/__shared/';
const NAME = /^[A-Za-z_$][\w$]*$/;
const OWN = { '@flipbook/lucide-core': 'src/lucideCore.ts', '@flow': 'src/designFlow.ts' };

export const sharedName = (spec) => spec.replace(/^@flipbook\//, '').replace(/[^\w-]+/g, '-');
export const sharedUrl = (spec) => `${SHARED_PREFIX}${sharedName(spec)}.js`;

export function importMap() {
  return { imports: Object.fromEntries(SHARED.map((spec) => [spec, sharedUrl(spec)])) };
}

export const importMapTag = () => `<script type="importmap">${JSON.stringify(importMap())}</script>`;

function packageNames(specs) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./packageNamesWorker.js', import.meta.url), { workerData: specs });
    worker.once('message', ({ found, error }) => {
      worker.terminate();
      if (found) resolve(new Map(found));
      else reject(new Error(error));
    });
    worker.once('error', reject);
    worker.once('exit', () => reject(new Error('Flipbook could not read its shared packages.')));
    worker.unref();
  });
}

const ownNames = (spec, projectRoot) => ({ names: [...exportNames(fs.readFileSync(path.join(projectRoot, OWN[spec]), 'utf8'))].sort(), hasDefault: false });
const usable = ({ names, hasDefault }) => ({ names: names.filter((n) => n !== 'default' && n !== '__esModule' && NAME.test(n)).sort(), hasDefault });

async function shims(projectRoot) {
  const packages = await packageNames(SHARED.filter((spec) => !OWN[spec]));
  return new Map(SHARED.map((spec) => [sharedUrl(spec), shimOf(spec, OWN[spec] ? ownNames(spec, projectRoot) : usable(packages.get(spec)))]));
}

export function shimOf(spec, { names, hasDefault }) {
  return [
    `const __flipbookModule = window.__flipbookShared[${JSON.stringify(spec)}];`,
    ...(hasDefault ? ['export default __flipbookModule.default ?? __flipbookModule;'] : []),
    ...(names.length ? [`export const { ${names.join(', ')} } = __flipbookModule;`] : []),
    '',
  ].join('\n');
}

export function sharedModules({ projectRoot = PROJECT } = {}) {
  let built = null;
  const all = () => {
    built ??= shims(projectRoot).catch((err) => {
      built = null;
      throw err;
    });
    return built;
  };
  return {
    warm: () => void all().catch(() => {}),
    async serve(urlPath) {
      const at = String(urlPath || '').replace(/[?#].*$/, '');
      if (!at.startsWith(SHARED_PREFIX)) return null;
      return (await all()).get(at) ?? null;
    },
  };
}
