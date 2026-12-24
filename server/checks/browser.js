import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PREFIX = 'flipbook-checker-';
const CLOSE_WAIT_MS = 5_000;
const OFF = /^(?:off|none|0|false)$/i;

const FLAGS = [
  '--headless=new',
  '--remote-debugging-pipe',
  '--do-not-de-elevate',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  '--disable-sync',
  '--disable-background-networking',
  '--disable-component-update',
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  '--mute-audio',
  '--window-size=1920,1080',
];

const PASSED_ON = /^(?:PATH|SystemRoot|SystemDrive|windir|ComSpec|TEMP|TMP|TMPDIR|USERPROFILE|HOME|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|ProgramData|ProgramFiles.*|ProgramW6432|USER|USERNAME|LOGNAME|LANG|LANGUAGE|LC_.*|TZ|DISPLAY|WAYLAND_DISPLAY|DBUS_SESSION_BUS_ADDRESS|XDG_.*|FONTCONFIG_.*|LD_LIBRARY_PATH)$/i;

export const browserEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([name]) => PASSED_ON.test(name)));

export const browserTurnedOff = (env = process.env) => OFF.test(String(env.FLIPBOOK_BROWSER || '').trim());

export function browserPaths(platform = process.platform, env = process.env) {
  if (platform === 'win32') {
    const roots = [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean);
    return ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe', 'Chromium/Application/chrome.exe'].flatMap((rel) => roots.map((r) => path.join(r, rel)));
  }
  if (platform === 'darwin') {
    const roots = ['/Applications', env.HOME ? path.posix.join(env.HOME, 'Applications') : ''].filter(Boolean);
    return ['Google Chrome', 'Microsoft Edge', 'Chromium'].flatMap((name) => roots.map((r) => `${r}/${name}.app/Contents/MacOS/${name}`));
  }
  const dirs = [...new Set([...String(env.PATH || '').split(':').filter((d) => d.startsWith('/')), '/usr/bin', '/snap/bin'])];
  return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable'].flatMap((name) => dirs.map((d) => `${d}/${name}`));
}

export function findBrowser({ platform = process.platform, env = process.env, exists = fs.existsSync } = {}) {
  if (browserTurnedOff(env)) return null;
  const own = String(env.FLIPBOOK_BROWSER || '').trim();
  if (own) return exists(own) ? own : null;
  return browserPaths(platform, env).find((p) => exists(p)) || null;
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

const removeProfile = (profile) => fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});

export const ownerOf = (name) => (name.startsWith(PREFIX) ? Number(name.slice(PREFIX.length).split('-')[0]) || 0 : 0);

export async function sweepProfiles(tmp = os.tmpdir()) {
  const left = fs.readdirSync(tmp).filter((name) => ownerOf(name) && !alive(ownerOf(name)));
  await Promise.all(left.map((name) => removeProfile(path.join(tmp, name))));
  return left.length;
}

export async function openBrowser(bin, url) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), `${PREFIX}${process.pid}-`));
  let child;
  try {
    child = spawn(bin, [...FLAGS, `--user-data-dir=${profile}`, url], { env: browserEnv(), stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true });
  } catch (e) {
    await removeProfile(profile);
    throw e;
  }
  let gone = false;
  const ended = new Promise((resolve) => {
    const end = () => {
      gone = true;
      resolve();
    };
    child.once('exit', end);
    child.once('error', end);
  });
  const [, , , ask, answers] = child.stdio;
  for (const stream of [ask, answers]) stream?.on('error', () => {});
  answers?.resume();
  for (const held of [child, ask, answers]) held?.unref?.();
  try {
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
  } catch (e) {
    await removeProfile(profile);
    throw e;
  }
  return {
    alive: () => !gone,
    async close() {
      if (!gone) {
        ask.write(`${JSON.stringify({ id: 1, method: 'Browser.close' })}\0`);
        const timer = setTimeout(() => child.kill('SIGKILL'), CLOSE_WAIT_MS);
        await ended;
        clearTimeout(timer);
      }
      await removeProfile(profile);
    },
    kill() {
      child.kill('SIGKILL');
      void ended.then(() => removeProfile(profile));
    },
  };
}
