import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const UPDATE = '/update';
const FILES = 'https://github.com/adameheaney/flipbook/releases/download/';
export const INSTALLERS = ['Flipbook-Setup.exe', 'Flipbook-Mac-Apple-silicon.dmg', 'Flipbook-Mac-Intel.dmg', 'Flipbook-Linux.deb'];

const parts = (version) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version ?? '')?.slice(1).map(Number);

export function isNewer(there, here) {
  const [a, b] = [parts(there), parts(here)];
  if (!a || !b) return false;
  const at = a.findIndex((n, i) => n !== b[i]);
  return at >= 0 && a[at] > b[at];
}

export function installerFor(platform = process.platform, arch = process.arch, translated = false) {
  if (platform === 'win32') return INSTALLERS[0];
  if (platform === 'darwin') return arch === 'arm64' || translated ? INSTALLERS[1] : INSTALLERS[2];
  return platform === 'linux' ? INSTALLERS[3] : '';
}

export function updateIn(data, { version, installer }) {
  const file = data?.files?.[installer];
  if (!isNewer(data?.version, version) || !/^[0-9a-f]{64}$/.test(file?.sha256 ?? '') || !Number.isSafeInteger(file.size) || file.size < 1) return null;
  const newer = parts(data.version).join('.');
  return { version: newer, notes: data.notes ?? null, file: { url: `${FILES}v${newer}/${installer}`, name: `Flipbook-${newer}${path.extname(installer)}`, sha256: file.sha256, size: file.size } };
}

const WRONG = 'The file is not the one Flipbook’s maker signed, so it was deleted. Nothing was installed.';

async function* checked(chunks, { sha256, size }) {
  const hash = createHash('sha256');
  let got = 0;
  for await (const chunk of chunks) {
    got += chunk.length;
    if (got > size) throw new Error(WRONG);
    hash.update(chunk);
    yield chunk;
  }
  if (got !== size || hash.digest('hex') !== sha256) throw new Error(WRONG);
}

export async function download(file, to, get) {
  const part = `${to}.part`;
  let closed = null;
  try {
    const res = await get(file.url).catch(() => null);
    if (!res?.ok || !res.body) throw new Error('The download didn’t start. Check your connection and try again.');
    const out = fs.createWriteStream(part);
    closed = new Promise((done) => out.once('close', done));
    await pipeline(Readable.fromWeb(res.body), (chunks) => checked(chunks, file), out);
    fs.renameSync(part, to);
  } catch (err) {
    await closed;
    fs.rmSync(part, { force: true });
    throw err.message === WRONG || err.message.startsWith('The download') ? err : new Error('The download stopped before it was done. Try again.');
  }
}

async function stillRight(file, at) {
  try {
    for await (const _chunk of checked(fs.createReadStream(at), file));
    return true;
  } catch {
    fs.rmSync(at, { force: true });
    return false;
  }
}

export function createUpdates({ version, installer, source, folder, own = false, get, run }) {
  let ready = null;
  let loading = null;
  const clear = () => {
    try {
      if (own) fs.rmSync(folder, { recursive: true, force: true });
    } catch (err) {
      console.error(`Flipbook could not delete an old installer: ${err.message}`);
    }
  };
  const find = async () => updateIn(await source(), { version, installer });
  const load = async () => {
    const update = await find();
    if (!update) throw new Error('There is no newer version any more.');
    if (ready?.version === update.version) return;
    clear();
    fs.mkdirSync(folder, { recursive: true });
    const at = path.join(folder, update.file.name);
    await download(update.file, at, get);
    ready = { version: update.version, file: update.file, at };
  };
  clear();
  return {
    async look() {
      const update = await find();
      return update && { version: update.version, notes: update.notes, size: update.file.size };
    },
    download: () => (loading ??= load().finally(() => (loading = null))),
    async open() {
      const mine = ready;
      if (!mine) throw new Error('Download it first.');
      if (!(await stillRight(mine.file, mine.at))) {
        ready = null;
        throw new Error('The installer changed after it was downloaded, so it was deleted. Download it again.');
      }
      const problem = await run(mine.at);
      if (problem) throw new Error(problem);
    },
  };
}
