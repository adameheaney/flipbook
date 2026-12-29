import fs from 'node:fs';
import path from 'node:path';
import { rolldown } from 'rolldown';
import { PROJECT } from '../packagePaths.js';

export const VIEWER_FILE = 'share-viewer.js';
export const STILL_VIEWER_FILE = 'share-viewer-still.js';
const MOTION = 'motion/react';
const NO_MOTION = '\0flipbook-no-motion';
const SOURCE = path.join(PROJECT, 'src/share/viewer.ts');
const SHARES = path.join(PROJECT, 'src/sharedModules.ts');
const DIST = path.join(PROJECT, 'dist');
const INLINE = '?inline';

export async function buildViewer({ motion = true } = {}) {
  const bundle = await rolldown({
    input: SOURCE,
    cwd: PROJECT,
    platform: 'browser',
    logLevel: 'silent',
    resolve: { alias: { '@flipbook/lucide-core': path.join(PROJECT, 'src/lucideCore.ts') } },
    transform: { jsx: { runtime: 'automatic', development: false }, define: { 'process.env.NODE_ENV': '"production"' } },
    plugins: [...(motion ? [] : [{
      name: 'flipbook-no-motion',
      resolveId: (source, importer) => (source === MOTION && importer && path.resolve(importer) === SHARES ? NO_MOTION : null),
      load: (id) => (id === NO_MOTION ? { code: 'export {};', moduleType: 'js' } : null),
    }]), {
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

export async function builtViewer(dist, motion) {
  const read = (name) => fs.promises.readFile(path.join(dist, name), 'utf8');
  if (motion) return read(VIEWER_FILE);
  return read(STILL_VIEWER_FILE).catch(() => read(VIEWER_FILE));
}

const kept = new Map();
export function viewerCode({ motion = true } = {}) {
  if (kept.has(motion)) return kept.get(motion);
  const fromCode = fs.existsSync(SOURCE);
  const code = fromCode ? buildViewer({ motion }) : builtViewer(DIST, motion);
  kept.set(motion, code);
  const forget = () => void kept.delete(motion);
  code.then(fromCode ? forget : () => {}, forget);
  return code;
}
