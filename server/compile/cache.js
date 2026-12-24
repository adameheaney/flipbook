import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { PROJECT } from '../packagePaths.js';

const gzip = promisify(zlib.gzip);
export const CACHE_LIMIT_BYTES = 200 * 1024 * 1024;
const COMPILER_DIRS = ['server', 'server/compile', 'server/app', 'server/scan'];
const BUILT_WITH = ['package.json', 'node_modules/rolldown/package.json', 'node_modules/lucide-react/package.json'];
const PRUNE_EVERY = 25;

const readOr = (file) => {
  try {
    return fs.readFileSync(file);
  } catch {
    return '';
  }
};
const codeIn = (dir) => fs.readdirSync(path.join(PROJECT, dir)).filter((f) => /\.m?js$/.test(f)).sort().map((f) => `${dir}/${f}`);
const hash = (parts) => {
  const h = createHash('sha256');
  for (const p of parts) h.update(p).update('\0');
  return h.digest('hex').slice(0, 32);
};

let maker = null;
const madeBy = () => (maker ??= hash([...COMPILER_DIRS.flatMap(codeIn), ...BUILT_WITH].map((f) => readOr(path.join(PROJECT, f)))));

export function compileCache(dir, { limit = CACHE_LIMIT_BYTES } = {}) {
  const at = (file) => path.join(dir, `${hash([path.resolve(file).toLowerCase()])}.json`);
  let writes = 0;
  let last = Promise.resolve();
  async function prune() {
    const names = (await fsp.readdir(dir).catch(() => [])).filter((n) => n.endsWith('.json') || n.endsWith('.tmp'));
    const files = (await Promise.all(names.map(async (n) => {
      const s = await fsp.stat(path.join(dir, n)).catch(() => null);
      return s && { file: path.join(dir, n), size: s.size, at: s.mtimeMs };
    }))).filter(Boolean);
    let total = files.reduce((n, f) => n + f.size, 0);
    for (const f of files.sort((a, b) => a.at - b.at)) {
      if (total <= limit) break;
      await fsp.rm(f.file, { force: true }).catch(() => {});
      total -= f.size;
    }
  }
  return {
    read(file) {
      try {
        const kept = JSON.parse(zlib.gunzipSync(fs.readFileSync(at(file))).toString('utf8'));
        if (kept.by !== madeBy() || kept.file !== file) return null;
        return { ...kept.unit, inputs: new Map(kept.unit.inputs) };
      } catch {
        return null;
      }
    },
    write(file, unit) {
      const text = JSON.stringify({ by: madeBy(), file, unit: { ...unit, inputs: [...unit.inputs] } });
      last = last
        .then(async () => {
          await fsp.mkdir(dir, { recursive: true });
          const to = at(file);
          const temp = `${to}.${process.pid}.tmp`;
          await fsp.writeFile(temp, await gzip(text, { level: 1 }));
          await fsp.rename(temp, to);
          writes += 1;
          if (writes % PRUNE_EVERY === 1) await prune();
        })
        .catch(() => {});
      return last;
    },
    settled: () => last,
  };
}
