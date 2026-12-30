import { execSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { STILL_OPEN, TO_QUIT } from '../desktop/place.js';
import { samePath } from '../server/paths.js';

const HERE = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(HERE), '..');
const DESKTOP = path.join(ROOT, 'desktop');
export const OWN = path.join(DESKTOP, 'dist', 'dev');
const CLOSE_MS = 10_000;
const STEP_MS = 500;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function desktopEnv(env = process.env, own = OWN) {
  const { ELECTRON_RUN_AS_NODE: _node, FLIPBOOK_PIPE: _pipe, ...kept } = env;
  return {
    ...kept,
    FLIPBOOK_CONFIG_DIR: path.resolve(env.FLIPBOOK_CONFIG_DIR || path.join(own, 'config')),
    FLIPBOOK_WORKSPACE: path.resolve(env.FLIPBOOK_WORKSPACE || path.join(own, 'workspace')),
  };
}

export async function close(ask, { ms = CLOSE_MS, step = STEP_MS } = {}) {
  for (const until = Date.now() + ms; ; await wait(step)) {
    const code = ask();
    if (code === 0) return true;
    if (code !== STILL_OPEN || Date.now() >= until) return false;
  }
}

async function main(args) {
  if (!fs.existsSync(path.join(DESKTOP, 'node_modules', 'electron'))) {
    console.error('\nThe desktop app has no packages yet. Run `npm install` in desktop/ first, or link its node_modules from another checkout.\n');
    process.exit(1);
  }
  const electron = createRequire(path.join(DESKTOP, 'package.json'))('electron');
  const env = desktopEnv();
  const closeLast = async () => {
    if (await close(() => spawnSync(electron, [DESKTOP, TO_QUIT], { env, stdio: 'inherit' }).status)) return;
    console.error('\nThe copy that is open did not close. Close its window, then try again.\n');
    process.exit(1);
  };
  await closeLast();
  if (args.includes(TO_QUIT)) return;
  try {
    execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });
  } catch {
    process.exit(1);
  }
  await closeLast();
  console.log(`\n  Config folder:  ${env.FLIPBOOK_CONFIG_DIR}`);
  console.log(`  Workspace:      ${env.FLIPBOOK_WORKSPACE}\n`);
  spawn(electron, [DESKTOP, ...args], { env, stdio: 'inherit' }).once('exit', (code) => process.exit(code ?? 1));
}

if (process.argv[1] && samePath(path.resolve(process.argv[1]), HERE)) await main(process.argv.slice(2));
