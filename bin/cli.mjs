import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR } from '../server/brand.js';

export const PACKAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_PORT = 5199;
export const COMMAND = 'flipbook';

export const packageVersion = (dir = PACKAGE) => JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version;

export const portNumber = (raw) => (/^\d{1,5}$/.test(String(raw ?? '')) && Number(raw) >= 1 && Number(raw) <= 65535 ? Number(raw) : null);

export function parseArgs(argv) {
  const out = { help: false, version: false, port: null, strictPort: false, open: true, folder: null };
  let options = true;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (options && arg === '--') options = false;
    else if (options && (arg === '-h' || arg === '--help')) out.help = true;
    else if (options && (arg === '-v' || arg === '--version')) out.version = true;
    else if (options && arg === '--strict-port') out.strictPort = true;
    else if (options && arg === '--no-open') out.open = false;
    else if (options && (arg === '--port' || arg === '-p' || arg.startsWith('--port='))) {
      const raw = arg.startsWith('--port=') ? arg.slice('--port='.length) : argv[++i];
      if (raw === undefined || raw === '') return { error: `${arg.split('=')[0]} needs a port number.` };
      const port = portNumber(raw);
      if (port === null) return { error: `The port must be a number from 1 to 65535, not "${raw}".` };
      out.port = port;
    } else if (options && arg.startsWith('-') && arg !== '-') return { error: `Unknown option ${arg}.` };
    else if (out.folder !== null) return { error: `Give one folder, not both "${out.folder}" and "${arg}".` };
    else out.folder = arg;
  }
  return out;
}

export function startPort(args, env = process.env) {
  if (args.port !== null && args.port !== undefined) return { port: args.port };
  if (!env.PORT) return { port: DEFAULT_PORT };
  const port = portNumber(env.PORT);
  return port === null ? { error: `PORT must be a port number from 1 to 65535, not "${env.PORT}".` } : { port };
}

export function flipbookEnv({ env = process.env, cwd = process.cwd(), home = os.homedir() } = {}) {
  const config = env.FLIPBOOK_CONFIG_DIR ? path.resolve(cwd, env.FLIPBOOK_CONFIG_DIR) : path.join(home, DATA_DIR);
  const workspace = env.FLIPBOOK_WORKSPACE ? path.resolve(cwd, env.FLIPBOOK_WORKSPACE) : path.join(config, 'workspace');
  return { FLIPBOOK_CONFIG_DIR: config, FLIPBOOK_WORKSPACE: workspace };
}

export const folderPath = (folder, cwd = process.cwd()) => path.resolve(cwd, folder.replace(/^"(.*)"$/, '$1'));

export const shouldOpen = (args, { env = process.env, tty = Boolean(process.stdout.isTTY) } = {}) => args.open !== false && !env.CI && tty;

export function openCommand(url, platform = process.platform) {
  if (platform === 'win32') return { cmd: 'cmd', args: ['/c', 'start', '""', `"${url}"`], verbatim: true };
  if (platform === 'darwin') return { cmd: 'open', args: [url], verbatim: false };
  return { cmd: 'xdg-open', args: [url], verbatim: false };
}

function openBrowser(url) {
  const { cmd, args, verbatim } = openCommand(url);
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: verbatim, windowsHide: true });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

export const connectLine = (base) => `claude mcp add --transport http --scope user flipbook ${base}/mcp`;

export function helpText(version) {
  return `Flipbook ${version}: a local design tool your own agent designs in over MCP.

Usage:
  ${COMMAND} [folder] [options]

  folder            Open this folder as the workspace, as Switch workspace does in the app.
                    Flipbook keeps its design system in the folder's ${DATA_DIR}/ and writes
                    nowhere else in it. Without a folder, Flipbook opens the workspace it had
                    open last, or the sample workspace, which lives in the config folder:
                    ~/${DATA_DIR}/workspace, or workspace in FLIPBOOK_CONFIG_DIR when that is
                    set, or FLIPBOOK_WORKSPACE when that is set.

Options:
  -p, --port <n>    The port to listen on (${DEFAULT_PORT}, or PORT). When it is taken, the next
                    free one is used and printed.
  --strict-port     Stop instead of trying the next port.
  --no-open         Do not open Flipbook in the browser. It is not opened either when CI is
                    set or when the output is not a terminal.
  -h, --help        Show this help.
  -v, --version     Show the version.

Flipbook listens on 127.0.0.1 only. Stop it with Ctrl+C.
Environment: FLIPBOOK_CONFIG_DIR (settings and the sample workspace, instead of ~/${DATA_DIR}),
FLIPBOOK_WORKSPACE (the sample workspace folder itself), PORT.
MCP clients that only start programs can use the stdio bridge:
  node <this package>/scripts/flipbook-mcp.mjs
`;
}

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

export async function main(argv, { cwd = process.cwd(), env = process.env } = {}) {
  const began = performance.now();
  const args = parseArgs(argv);
  if (args.error) fail(`${args.error} Run \`${COMMAND} --help\` for the options.`);
  if (args.help) return void process.stdout.write(helpText(packageVersion()));
  if (args.version) return void console.log(packageVersion());
  const asked = startPort(args, env);
  if (asked.error) fail(`Flipbook cannot start: ${asked.error}`);
  Object.assign(env, flipbookEnv({ env, cwd }));
  env.NODE_ENV ??= 'production';
  const start = await import('../scripts/start.mjs');
  if (!start.hasBuild()) fail(`This copy of Flipbook has no built app in ${start.DIST}. In a checkout, run \`npm run build\` first.`);
  const S = await import('../server/store.js');
  const W = await import('../server/workspace.js');
  let setUp = null;
  if (args.folder !== null) {
    const folder = folderPath(args.folder, cwd);
    const fresh = S.isDirectory(folder) && !S.hasDataRoot(folder) && path.relative(S.DEFAULT_ROOT, folder) !== '';
    try {
      S.recoverRuns();
      W.openWorkspace(folder);
    } catch (err) {
      fail(`Flipbook cannot start: ${err.message}`);
    }
    if (fresh) setUp = S.getRoot();
  }
  let base;
  try {
    base = await start.run({ port: asked.port, strict: args.strictPort });
  } catch (err) {
    fail(start.cannotStart(err, asked.port));
  }
  const current = W.workspaceInfo().current;
  console.log(`\n  Flipbook ready in ${Math.round(performance.now() - began)} ms\n`);
  console.log(`  Local:      ${base}/`);
  console.log(`  MCP:        ${base}/mcp`);
  console.log(`  Workspace:  ${current.isDefault ? `${current.name} (${current.root})` : current.path}`);
  if (setUp) console.log(`              Flipbook set up ${setUp} for this folder's design system.`);
  console.log(`\n  Connect Claude Code:  ${connectLine(base)}\n`);
  if (shouldOpen(args, { env }) && openBrowser(`${base}/`)) console.log('  Opened in your browser.\n');
}
