import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FuseV1Options, FuseVersion, flipFuses } from '@electron/fuses';
import { packager } from '@electron/packager';
import { bundleServer } from './bundleServer.mjs';
import { makeInstaller } from './installer.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const args = process.argv.slice(2);
const TRIAL = args.includes('--trial');
const INSTALLER = args.includes('--installer');
const OUT = path.resolve(args.find((arg) => !arg.startsWith('--')) ?? path.join(HERE, TRIAL ? 'dist/trial' : 'dist'));
const DEV_ONLY = /[\\/]server[\\/](?:viteFlipbook\.js|workspacePlugin\.js|[^\\/]+\.d\.ts)$/;
const NEVER_READ = /\.(?:map|d\.[cm]?ts|flow|wasm)$/;
const MAC = process.platform === 'darwin';
const PROGRAM = process.platform === 'linux' ? 'flipbook' : 'Flipbook';
const FILES = ['dist', 'server', 'bin', 'scripts/start.mjs', 'scripts/flipbook-mcp.mjs', 'src/lucideCore.ts', 'src/designFlow.ts', 'docs/file-formats.md', 'package-lock.json', 'desktop/main.js', 'desktop/server.js', 'desktop/place.js', 'desktop/shoot.js', 'desktop/differ.js', 'desktop/sheets.js', 'desktop/windowPlace.js', 'desktop/opening.js', 'desktop/coverOrder.js', 'desktop/appMenu.js', 'desktop/appLinks.js', 'desktop/start.html', 'desktop/zoom.js', 'desktop/stuck.js', 'desktop/update.js', 'desktop/signed.js', 'desktop/news.js', 'desktop/keys.js', 'desktop/saved.js', 'desktop/flipbook-connector.mjs', 'desktop/disconnect.js', 'desktop/icon.png', 'desktop/trial'];

if (!fs.existsSync(path.join(ROOT, 'dist/index.html'))) {
  console.error('Run `npm run build` in the Flipbook folder first.');
  process.exit(1);
}
const { devDependencies } = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8'));
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'flipbook-pack-'));
try {
  for (const file of FILES) fs.cpSync(path.join(ROOT, file), path.join(stage, file), { recursive: true, filter: (from) => !DEV_ONLY.test(from) });
  await bundleServer(stage);
  const { scripts: _scripts, ...manifest } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  fs.writeFileSync(path.join(stage, 'package.json'), `${JSON.stringify({ ...manifest, productName: 'Flipbook', main: 'desktop/main.js' }, null, 2)}\n`);
  execFileSync('npm ci --omit=dev --ignore-scripts --no-audit --no-fund', { cwd: stage, stdio: 'inherit', shell: true });
  for (const file of fs.readdirSync(path.join(stage, 'node_modules'), { recursive: true })) if (NEVER_READ.test(file)) fs.rmSync(path.join(stage, 'node_modules', file));
  const [at] = await packager({ dir: stage, name: 'Flipbook', out: OUT, overwrite: true, prune: false, asar: true, extraResource: [path.join(ROOT, 'LICENSE.md')], executableName: PROGRAM, icon: path.join(HERE, MAC ? 'icon.icns' : 'icon.ico'), appCopyright: 'Copyright 2026 Adam Heaney', appCategoryType: 'public.app-category.developer-tools', appBundleId: 'app.flipbook.desktop', electronVersion: devDependencies.electron });
  await flipFuses(path.join(at, MAC ? 'Flipbook.app' : process.platform === 'win32' ? 'Flipbook.exe' : PROGRAM), { version: FuseVersion.V1, resetAdHocDarwinSignature: MAC, [FuseV1Options.EnableNodeCliInspectArguments]: false, [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false });
  if (process.platform === 'linux') fs.chmodSync(at, 0o755);
  if (MAC) execFileSync('codesign', ['--force', '--deep', '--sign', '-', path.join(at, 'Flipbook.app')], { stdio: 'inherit' });
  console.log(`\nFlipbook is in ${at}`);
  if (INSTALLER) console.log(`Its installer is ${await makeInstaller({ from: at, to: OUT, version: manifest.version })}`);
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
}
