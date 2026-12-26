import fs from 'node:fs';
import path from 'node:path';
import { rolldown } from 'rolldown';
import { parseSync } from 'rolldown/utils';

const SCRIPT = /\.m?[jt]s$/;
const own = (id) => id.startsWith('.') || path.isAbsolute(id);

function metaUses(node, found = []) {
  if (Array.isArray(node)) for (const one of node) metaUses(one, found);
  else if (node && typeof node === 'object') {
    if (node.type === 'MemberExpression' && node.object?.type === 'MetaProperty' && node.object.meta?.name === 'import') found.push(node);
    else for (const value of Object.values(node)) if (value && typeof value === 'object') metaUses(value, found);
  }
  return found;
}

export function keepPlace(code, file, dir) {
  if (!code.includes('import.meta')) return null;
  const from = path.relative(dir, file).replaceAll('\\', '/');
  const url = `new URL(${JSON.stringify(from.startsWith('.') ? from : `./${from}`)}, import.meta.url)`;
  const said = { url: `${url}.href`, filename: `process.getBuiltinModule('node:url').fileURLToPath(${url})`, dirname: `process.getBuiltinModule('node:path').dirname(process.getBuiltinModule('node:url').fileURLToPath(${url}))` };
  let out = code;
  for (const { start, end, property, computed } of metaUses(parseSync(file, code).program).sort((a, b) => b.start - a.start)) {
    const name = computed ? property.value : property.name;
    if (!Object.hasOwn(said, name)) throw new Error(`${from} reads import.meta.${name}, which the packed server cannot give it.`);
    out = `${out.slice(0, start)}${said[name]}${out.slice(end)}`;
  }
  return out;
}

export async function bundled(folder) {
  const root = fs.realpathSync.native(folder);
  const dir = path.join(root, 'desktop');
  const entry = path.join(dir, 'server.js');
  const bundle = await rolldown({
    input: { server: entry },
    cwd: root,
    platform: 'node',
    external: (id) => !own(id),
    plugins: [{ name: 'keep-place', transform: (code, id) => (SCRIPT.test(id) ? keepPlace(code, id, dir) : null) }],
  });
  try {
    const { output } = await bundle.generate({ format: 'esm', entryFileNames: '[name].js', chunkFileNames: 'server-[hash].js' });
    return output;
  } finally {
    await bundle.close();
  }
}

export async function bundleServer(root) {
  for (const { fileName, code } of await bundled(root)) fs.writeFileSync(path.join(root, 'desktop', fileName), code);
}
