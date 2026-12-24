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

export const greetingFile = (env = process.env) => path.join(configHome(env), 'mcp-greeting.json');

const SCREEN = ['DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_RUNTIME_DIR', 'XDG_SESSION_TYPE', 'XDG_CURRENT_DESKTOP', 'DBUS_SESSION_BUS_ADDRESS'];
export const screenOf = (env = process.env, platform = process.platform) => (platform === 'linux' ? Object.fromEntries(SCREEN.filter((name) => env[name]).map((name) => [name, env[name]])) : {});
export const withScreen = (env, kept) => (env.DISPLAY || env.WAYLAND_DISPLAY ? env : { ...kept, ...env });

export const FROM_AGENT = '--from-agent';

export const TO_QUIT = '--quit';

export const runsFromDownload = (program, writable) => program.includes('/AppTranslocation/') || (program.startsWith('/Volumes/') && !writable);
