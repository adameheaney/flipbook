import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { envValue } from './find.js';

export const RUN_LIMIT_MS = 30000;
const STOP_LIMIT_MS = 5000;

const PLAIN = /^[\w.:/[\]-]+$/;
const UNSAFE = /["%\r\n\0]/;

export const canPass = (args) => args.every((a) => !UNSAFE.test(a));

const withPrograms = (file, given = '') => [...new Set([...given.split(':'), path.posix.dirname(file), '/opt/homebrew/bin', '/usr/local/bin'])].filter((dir) => dir.startsWith('/')).join(':');

export function commandFor(file, args, { platform = process.platform, env = process.env, quoted = false } = {}) {
  if (!args.every((a) => (quoted ? !UNSAFE.test(a) : PLAIN.test(a)))) throw new Error('An argument has a character Flipbook does not pass on.');
  if (platform !== 'win32') return { file, args, options: { env: { ...env, PATH: withPrograms(file, env.PATH) } } };
  if (!/\.(?:cmd|bat)$/i.test(file)) return { file, args, options: { env } };
  const system = envValue(env, 'SystemRoot', platform) || 'C:\\Windows';
  const own = {};
  const words = args.map((a, i) => {
    if (PLAIN.test(a)) return a;
    own[`FLIPBOOK_AGENT_WORD_${i}`] = a;
    return `"%FLIPBOOK_AGENT_WORD_${i}%"`;
  });
  return {
    file: path.win32.join(system, 'System32', 'cmd.exe'),
    args: ['/d', '/v:off', '/s', '/c', `""%FLIPBOOK_AGENT_PROGRAM%" ${words.join(' ')}"`],
    options: { env: { ...env, ...own, FLIPBOOK_AGENT_PROGRAM: file }, windowsVerbatimArguments: true },
  };
}

function stop(child, { platform, env }) {
  if (platform === 'win32' && child.pid) {
    const system = envValue(env, 'SystemRoot', platform) || 'C:\\Windows';
    const killer = spawn(path.win32.join(system, 'System32', 'taskkill.exe'), ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
    killer.on('error', () => child.kill());
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

function endWithFlipbook(child, { platform, env }) {
  const kill = () => {
    if (platform === 'win32') {
      const system = envValue(env, 'SystemRoot', platform) || 'C:\\Windows';
      spawnSync(path.win32.join(system, 'System32', 'taskkill.exe'), ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true, timeout: STOP_LIMIT_MS });
      return;
    }
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
    }
  };
  const offs = SIGNALS.map((signal) => {
    const alone = process.listenerCount(signal) === 0;
    const hear = () => {
      kill();
      if (alone) process.kill(process.pid, signal);
    };
    process.once(signal, hear);
    return () => process.off(signal, hear);
  });
  process.once('exit', kill);
  return () => {
    process.off('exit', kill);
    offs.forEach((off) => off());
  };
}

export function startAgent(file, args, { platform = process.platform, env = process.env, cwd, limit = RUN_LIMIT_MS, input = '', onText, quoted = Boolean(onText) } = {}) {
  let halt = () => {};
  const done = new Promise((resolve) => {
    const talks = Boolean(onText);
    let child;
    try {
      const command = commandFor(file, args, { platform, env, quoted });
      child = spawn(command.file, command.args, { ...command.options, cwd, stdio: talks ? ['pipe', 'pipe', 'ignore'] : 'ignore', windowsHide: true, detached: platform !== 'win32' });
    } catch {
      return resolve({ ok: false, timedOut: false });
    }
    let timedOut = false;
    let giveUp;
    const letGo = talks && child.pid ? endWithFlipbook(child, { platform, env }) : () => {};
    const end = (ok) => {
      letGo();
      clearTimeout(timer);
      clearTimeout(giveUp);
      halt = () => {};
      resolve({ ok: ok && !timedOut, timedOut });
    };
    halt = () => {
      clearTimeout(giveUp);
      giveUp = setTimeout(() => end(false), STOP_LIMIT_MS);
      stop(child, { platform, env });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      halt();
    }, limit);
    child.once('error', () => end(false));
    child.once(talks ? 'close' : 'exit', (code) => end(code === 0));
    if (!talks) return;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', onText);
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
  return { done, stop: () => halt() };
}

export const runAgent = (file, args, options) => startAgent(file, args, options).done;
