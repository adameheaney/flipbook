import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const ORIGIN = 'flipbook://localhost';
export const DESIGNS = 'flipbook://designs';

export const configHome = (env = process.env) => path.resolve(env.FLIPBOOK_CONFIG_DIR || path.join(os.homedir(), '.flipbook'));

export function pipePath(env = process.env, platform = process.platform) {
  if (env.FLIPBOOK_PIPE) return env.FLIPBOOK_PIPE;
  const home = configHome(env);
  if (platform !== 'win32') return path.join(home, 'flipbook.sock');
  return `\\\\.\\pipe\\flipbook-${createHash('sha256').update(home.toLowerCase()).digest('hex').slice(0, 16)}`;
}

const packaged = (dir) => dir.split(/[\\/]/).includes('app.asar');

export const sampleWorkspace = (dir, env = process.env) => env.FLIPBOOK_WORKSPACE || (packaged(dir) ? path.join(configHome(env), 'workspace') : null);

export const whyItStopped = (heard) => heard.split('\n').findLast((line) => /Error/.test(line) && !/^\s+at /.test(line)) || 'Its server stopped.';

export function whyNotOpened({ code, error }, pipe) {
  if (code === 'EADDRINUSE') return 'Another copy of Flipbook is still closing, or another program uses its connection. Wait a moment and try again.';
  if (code === 'EINVAL') return `The path of its config folder is too long for this system: ${path.dirname(pipe)}. Set FLIPBOOK_CONFIG_DIR to a shorter one.`;
  return error;
}

export const codeFolder = (env = process.env) => path.join(configHome(env), 'cache', 'code');

export function dropOldCode(now, folder = codeFolder()) {
  if (!now || path.dirname(now) !== folder) return;
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) if (entry.isDirectory() && entry.name !== path.basename(now)) fs.rmSync(path.join(folder, entry.name), { recursive: true, force: true });
}

export const greetingFile = (env = process.env) => path.join(configHome(env), 'mcp-greeting.json');

const SCREEN = ['DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_RUNTIME_DIR', 'XDG_SESSION_TYPE', 'XDG_CURRENT_DESKTOP', 'DBUS_SESSION_BUS_ADDRESS'];
export const screenOf = (env = process.env, platform = process.platform) => (platform === 'linux' ? Object.fromEntries(SCREEN.filter((name) => env[name]).map((name) => [name, env[name]])) : {});
export const withScreen = (env, kept) => (env.DISPLAY || env.WAYLAND_DISPLAY ? env : { ...kept, ...env });

export const FROM_AGENT = '--from-agent';

export const TO_QUIT = '--quit';
export const STILL_OPEN = 3;

export const runsFromDownload = (program, writable) => program.includes('/AppTranslocation/') || (program.startsWith('/Volumes/') && !writable);
