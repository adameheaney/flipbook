import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json');

export const packageVersion = () => JSON.parse(fs.readFileSync(PACKAGE, 'utf8')).version;

export function computerName({ platform = process.platform, chip = os.cpus()[0]?.model ?? '', name = os.version() } = {}) {
  if (platform === 'win32') return name;
  if (platform === 'darwin') return /Apple/.test(chip) ? 'Mac with Apple silicon' : 'Mac with Intel';
  return platform === 'linux' ? 'Linux' : platform;
}

export const about = () => ({ version: packageVersion(), computer: computerName() });
