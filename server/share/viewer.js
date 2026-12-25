import fs from 'node:fs';
import path from 'node:path';
import { rolldown } from 'rolldown';
import { PROJECT } from '../packagePaths.js';

export const VIEWER_FILE = 'share-viewer.js';
const SOURCE = path.join(PROJECT, 'src/share/viewer.ts');
const BUILT = path.join(PROJECT, 'dist', VIEWER_FILE);
const INLINE = '?inline';

export async function buildViewer() {
  const bundle = await rolldown({
    input: SOURCE,
    cwd: PROJECT,
    platform: 'browser',
    logLevel: 'silent',
    resolve: { alias: { '@flipbook/lucide-core': path.join(PROJECT, 'src/lucideCore.ts') } },
    transform: { jsx: { runtime: 'automatic', development: false }, define: { 'process.env.NODE_ENV': '"production"' } },
    plugins: [{
      name: 'flipbook-inline-css',
      resolveId: (source, importer) => (source.endsWith(INLINE) ? `\0${path.resolve(path.dirname(importer), source.slice(0, -INLINE.length))}${INLINE}` : null),
      load: (id) => (id.startsWith('\0') && id.endsWith(INLINE) ? { code: `export default ${JSON.stringify(fs.readFileSync(id.slice(1, -INLINE.length), 'utf8'))};`, moduleType: 'js' } : null),
    }],
  });
  try {
    const { output } = await bundle.generate({ format: 'iife', minify: true, codeSplitting: false });
    return output[0].code;
  } finally {
    await bundle.close();
  }
}

let kept = null;
export function viewerCode() {
  if (fs.existsSync(SOURCE)) return (kept ??= buildViewer().finally(() => (kept = null)));
  return (kept ??= fs.promises.readFile(BUILT, 'utf8').catch((err) => {
    kept = null;
    throw err;
  }));
}
