import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STILL_VIEWER_FILE, VIEWER_FILE, buildViewer } from './server/share/viewer.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const QUIET = new Set(['INEFFECTIVE_DYNAMIC_IMPORT', 'MODULE_LEVEL_DIRECTIVE']);

export default defineConfig({
  root,
  mode: 'production',
  cacheDir: 'node_modules/.vite-build',
  plugins: [react(), { name: 'flipbook-share-viewer', async generateBundle() { for (const [fileName, motion] of [[VIEWER_FILE, true], [STILL_VIEWER_FILE, false]]) this.emitFile({ type: 'asset', fileName, source: await buildViewer({ motion }) }); } }],
  resolve: {
    alias: [{ find: /^@flipbook\/lucide-core$/, replacement: path.join(root, 'src/lucideCore.ts') }],
    dedupe: ['react', 'react-dom', 'motion'],
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2023',
    sourcemap: false,
    reportCompressedSize: false,
    chunkSizeWarningLimit: 1024,
    rolldownOptions: {
      input: { main: path.join(root, 'index.html'), view: path.join(root, 'preview/view.html'), checks: path.join(root, 'preview/checks.html'), designs: path.join(root, 'preview/designs.html') },
      onwarn(warning, warn) {
        if (!QUIET.has(warning.code)) warn(warning);
      },
    },
  },
});
