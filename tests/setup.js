import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const FLIPBOOK_DIR = path.resolve(import.meta.dirname, '..');
process.chdir(FLIPBOOK_DIR);

export const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'flipbook-test-')));
export const ROOT = path.join(TMP, 'workspace');
export const CONFIG_DIR = path.join(TMP, 'config');
fs.mkdirSync(ROOT, { recursive: true });
process.env.FLIPBOOK_WORKSPACE = ROOT;
process.env.FLIPBOOK_CONFIG_DIR = CONFIG_DIR;
process.env.FLIPBOOK_SAMPLE = 'empty';
process.env.FLIPBOOK_BROWSER = 'off';

process.on('exit', () => {
  try {
    fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  } catch {
  }
});

export function put(rel, content) {
  const file = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2) + '\n');
  return file;
}

export const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

export const TOKENS = {
  color: {
    blue: { 600: { $value: '#2563eb', $type: 'color' }, 700: { $value: '#1d4ed8', $type: 'color' } },
    accent: { $value: '{color.blue.600}', $type: 'color', $description: 'Primary actions' },
    bg: { $value: '#ffffff', $type: 'color' },
  },
  space: { 2: { $value: '8px', $type: 'dimension' } },
  motion: {
    duration: { fast: { $value: '120ms', $type: 'duration' }, slow: { $value: '0.3s', $type: 'duration' } },
    easing: { standard: { $value: 'cubic-bezier(0.2, 0, 0, 1)', $type: 'cubicBezier' } },
  },
};

export const STANDARDS = [
  { id: 'focus-visible', title: 'Visible keyboard focus', rule: 'Show a focus ring.', scope: 'all' },
  { id: 'page-only', title: 'Pages have one heading', rule: 'One h1 per page.', scope: 'page' },
];

export function resetRoot() {
  for (const d of ['components', 'pages', 'shells', 'runs', 'flows']) fs.rmSync(path.join(ROOT, d), { recursive: true, force: true });
  for (const d of ['components', 'pages', 'shells', 'runs']) fs.mkdirSync(path.join(ROOT, d), { recursive: true });
  put('tokens.json', TOKENS);
  put('standards.json', STANDARDS);
  fs.rmSync(path.join(ROOT, 'product.md'), { force: true });
  fs.rmSync(path.join(ROOT, 'design-brief.md'), { force: true });
}

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
