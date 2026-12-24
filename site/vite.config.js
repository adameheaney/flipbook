import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, PAGES, headOf } from './pages.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const heads = {
  name: 'site-heads',
  transformIndexHtml: {
    order: 'pre',
    handler(_, { path: at }) {
      const file = at.replace(/^\//, '');
      return headOf(Object.keys(PAGES).find((id) => PAGES[id].file === file) ?? 'missing');
    },
  },
};

export default defineConfig(({ isSsrBuild }) => ({
  root: here,
  base: BASE,
  cacheDir: path.join(root, 'node_modules/.vite-site'),
  plugins: [react(), heads],
  resolve: { dedupe: ['react', 'react-dom'] },
  define: { 'import.meta.env.FLIPBOOK_VERSION': JSON.stringify(version) },
  build: {
    outDir: isSsrBuild ? path.join(root, 'node_modules/.site-render') : 'dist',
    emptyOutDir: true,
    copyPublicDir: !isSsrBuild,
    target: 'es2023',
    reportCompressedSize: false,
    rolldownOptions: { input: isSsrBuild ? path.join(here, 'render.tsx') : Object.fromEntries(Object.entries(PAGES).map(([id, { file }]) => [id, path.join(here, file)])) },
  },
  server: { port: 5210, host: '127.0.0.1', fs: { allow: [root] } },
  preview: { port: 5211, host: '127.0.0.1' },
}));
