import fs from 'node:fs';
import path from 'node:path';

const PROGRAMS = { 'claude-code': 'claude', codex: 'codex', antigravity: 'agy' };

export const programOf = (id) => PROGRAMS[id];

export function diskFor(platform) {
  return {
    isFile(file) {
      try {
        if (!fs.statSync(file).isFile()) return false;
        if (platform !== 'win32') fs.accessSync(file, fs.constants.X_OK);
        return true;
      } catch {
        return false;
      }
    },
    folders(dir) {
      try {
        return fs
          .readdirSync(dir, { withFileTypes: true })
          .filter((e) => e.isDirectory())
          .map((e) => ({ name: e.name, at: fs.statSync(path.join(dir, e.name)).mtimeMs }));
      } catch {
        return [];
      }
    },
  };
}

export function envValue(env, name, platform) {
  if (platform !== 'win32') return env[name] || '';
  const key = Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase());
  return (key && env[key]) || '';
}

function pathFolders({ platform, env }) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  return envValue(env, 'PATH', platform)
    .split(p.delimiter)
    .map((dir) => dir.trim().replace(/^"(.*)"$/, '$1'))
    .filter((dir) => p.isAbsolute(dir) && !(platform === 'win32' && /[\\/]WindowsApps[\\/]?$/i.test(dir)));
}

function usualFolders(id, { platform, env, home, disk }) {
  if (platform === 'win32') {
    const at = path.win32.join;
    const local = envValue(env, 'LOCALAPPDATA', platform) || at(home, 'AppData', 'Local');
    const roaming = envValue(env, 'APPDATA', platform) || at(home, 'AppData', 'Roaming');
    const shared = [at(home, '.local', 'bin'), at(roaming, 'npm')];
    if (id === 'claude-code') return [...shared, at(home, '.claude', 'local')];
    if (id === 'antigravity') return [...shared, at(local, 'agy', 'bin')];
    const bin = at(local, 'OpenAI', 'Codex', 'bin');
    const builds = disk.folders(bin).sort((a, b) => b.at - a.at).map((f) => at(bin, f.name));
    return [...shared, at(local, 'Programs', 'OpenAI', 'Codex', 'bin'), bin, ...builds];
  }
  const at = path.posix.join;
  const shared = [at(home, '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', at(home, '.npm-global', 'bin'), at(home, '.volta', 'bin'), at(home, '.bun', 'bin')];
  if (id === 'claude-code') return [...shared, at(home, '.claude', 'local')];
  if (id === 'codex' && platform === 'darwin') return [...shared, ...['Codex', 'ChatGPT'].map((app) => `/Applications/${app}.app/Contents/Resources`)];
  return shared;
}

export function findAgent(id, place) {
  const { platform, disk } = place;
  const join = platform === 'win32' ? path.win32.join : path.posix.join;
  const names = platform === 'win32' ? [`${programOf(id)}.exe`, `${programOf(id)}.cmd`] : [programOf(id)];
  const first = (dirs) => dirs.flatMap((dir) => names.map((name) => join(dir, name))).find((file) => disk.isFile(file));
  const onPath = first(pathFolders(place));
  if (onPath) return { file: onPath, onPath: true };
  const file = first(usualFolders(id, place));
  return file ? { file, onPath: false } : null;
}
