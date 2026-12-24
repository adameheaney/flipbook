import fs from 'node:fs';
import path from 'node:path';
import { walkTree } from './walk.js';
import { nameFromFile } from './source.js';

const OTHER = /\.(?:vue|svelte|astro)$/i;
const MOST_BYTES = 200000;
const seen = new Map();

function propsIn(text) {
  const names = new Set();
  const typed = text.match(/defineProps<\s*\{([\s\S]*?)\}\s*>/)?.[1] ?? text.match(/interface\s+Props\s*\{([\s\S]*?)\}/)?.[1];
  for (const m of (typed ?? '').matchAll(/^\s*(\w+)(\?)?\s*:\s*([^;\n]+)/gm)) names.add(JSON.stringify({ name: m[1], type: m[3].replace(/[;,]\s*$/, '').trim(), optional: Boolean(m[2]) }));
  const listed = text.match(/(?:defineProps|props\s*:)\s*\(?\s*\[([^\]]*)\]/)?.[1];
  for (const m of (listed ?? '').matchAll(/['"](\w+)['"]/g)) names.add(JSON.stringify({ name: m[1], type: '', optional: true }));
  for (const m of text.matchAll(/^\s*export\s+let\s+(\w+)(?:\s*:\s*([^=;\n]+))?/gm)) names.add(JSON.stringify({ name: m[1], type: (m[2] ?? '').trim(), optional: true }));
  const slots = /<slot\b/.test(text) ? [{ name: 'children', type: 'ReactNode', optional: true }] : [];
  return [...[...names].map((n) => JSON.parse(n)), ...slots];
}

const shownIn = (text) =>
  text
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/\{\{?[\s\S]*?\}?\}/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);

export function otherComponents(repo) {
  const files = walkTree(repo).files.filter((f) => OTHER.test(f));
  if (!files.length) return [];
  const texts = files.map((file) => {
    const at = path.join(repo, file);
    const stat = fs.statSync(at, { throwIfNoEntry: false });
    const stamp = stat ? `${stat.mtimeMs}:${stat.size}` : '';
    const had = seen.get(at);
    if (had?.stamp === stamp) return had.text;
    const text = stat && stat.size < MOST_BYTES ? fs.readFileSync(at, 'utf8') : '';
    seen.set(at, { stamp, text });
    return text;
  });
  const names = files.map(nameFromFile);
  return files.map((file, i) => {
    const name = names[i];
    const tag = new RegExp(`<(?:${name}|${name.replace(/([a-z\d])([A-Z])/g, '$1-$2').toLowerCase()})[\\s/>]`);
    const users = files.filter((_, k) => k !== i && tag.test(texts[k]));
    const folder = path.posix.basename(path.posix.dirname(file));
    const page = /(?:View|Page|Screen)$/.test(name) || /^(?:views|pages|routes)$/i.test(folder);
    return { id: `${file}#default`, name, file, exportName: 'default', role: page ? 'page' : 'component', props: propsIn(texts[i]), uses: [], usage: users.length, seen: users.length, other: true, shown: shownIn(texts[i]), usedBy: users };
  });
}
