import path from 'node:path';
import { spawn } from 'node:child_process';
import * as S from './store.js';

function opener(folder, platform) {
  if (platform === 'win32') return { command: path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'), args: [`"${folder}"`], options: { windowsVerbatimArguments: true } };
  if (platform === 'darwin') return { command: 'open', args: ['-R', folder], options: {} };
  return { command: 'xdg-open', args: [folder], options: {} };
}

export async function revealWorkspace({ launch = spawn, platform = process.platform } = {}) {
  const folder = S.repoRoot() ?? S.getRoot();
  if (!S.isDirectory(folder)) throw new S.HttpError(404, `There is no folder at ${folder} any more. Put it back, or open another workspace.`);
  const { command, args, options } = opener(folder, platform);
  try {
    const child = launch(command, args, { ...options, detached: true, stdio: 'ignore', shell: false });
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
    child.unref();
  } catch (e) {
    throw new S.HttpError(500, `Flipbook could not start the file manager (${e.code || e.message}). Open ${folder} yourself.`);
  }
  return { path: folder };
}
