import { defineConfig, searchForWorkspaceRoot } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { workspacePlugin } from './server/workspacePlugin.js';
import { flipbookServer } from './server/viteFlipbook.js';
import { importMap } from './server/compile/sharedModules.js';

const root = path.dirname(fileURLToPath(import.meta.url));

function sharedImportMap() {
  return {
    name: 'flipbook-import-map',
    transformIndexHtml: {
      order: 'post',
      handler: () => [{ tag: 'script', attrs: { type: 'importmap' }, children: JSON.stringify(importMap()), injectTo: 'head-prepend' }],
    },
  };
}

export default defineConfig({
  cacheDir: 'node_modules/.vite-flipbook',
  plugins: [workspacePlugin(), react(), flipbookServer(), sharedImportMap()],
  resolve: {
    alias: [{ find: /^@flipbook\/lucide-core$/, replacement: path.join(root, 'src/lucideCore.ts') }],
    dedupe: ['react', 'react-dom', 'motion'],
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'motion/react', 'lucide-react', '@flipbook/lucide-core'],
  },
  server: {
    port: 5199,
    strictPort: false,
    host: '127.0.0.1',
    cors: false,
    fs: { allow: [searchForWorkspaceRoot(root)] },
    hmr: { overlay: false },
    warmup: { clientFiles: ['./src/flipbook/main.tsx', './preview/view.ts'] },
    watch: { ignored: ['**/runs/.blobs/**', '**/runs/.history/**', '**/versions/blobs/**', '**/versions/.trash/**', '**/decisions.jsonl'] },
  },
});
