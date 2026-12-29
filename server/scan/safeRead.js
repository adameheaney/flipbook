import fs from 'node:fs';
import path from 'node:path';
import { realPath } from '../paths.js';

export const SECRET_FOLDERS = ['.git', '.svn', '.hg', '.ssh', '.aws', '.azure', '.gnupg', '.kube', '.docker'];
export const SECRET_NAMES = ['.env', '.env.*', '.envrc', '.git-credentials', '.htpasswd', '.dockercfg', '*.tfvars', '*.tfstate', '.npmrc', '.netrc', '.pypirc', ...['id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519'].flatMap((name) => [name, `${name}.pub`]), '*.pem', '*.key', '*.p12', '*.pfx', '*.crt', '*.cer', '*.keystore', '*.jks'];
const anyOf = (names) => names.map((name) => name.replaceAll('.', '\\.').replaceAll('*', '.*')).join('|');
export const SECRET_FOLDER = new RegExp(`[\\\\/](?:${anyOf(SECRET_FOLDERS)})(?:[\\\\/]|$)`, 'i');
export const SECRET_FILE = new RegExp(`^(?:${anyOf(SECRET_NAMES)})$`, 'i');
const BINARY_EXT = /\.(png|jpe?g|gif|webp|avif|ico|bmp|tiff?|psd|ai|sketch|fig|pdf|zip|gz|tgz|rar|7z|exe|dll|so|dylib|wasm|woff2?|ttf|otf|eot|mp3|mp4|mov|webm|wav|ogg|lock|bin|map)$/i;

const MAX_FILE_BYTES = 60 * 1024;

const inside = (root, p) => {
  const rel = path.relative(root, p);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

function cleanRelative(input) {
  if (typeof input !== 'string') return null;
  const raw = input.trim().replace(/^["'`]+|["'`]+$/g, '').replace(/\\/g, '/');
  if (!raw || raw.length > 300 || raw.includes('\0')) return null;
  if (raw.startsWith('/') || /^[a-zA-Z]:/.test(raw) || raw.startsWith('//')) return null;
  const parts = raw.split('/').filter((s) => s && s !== '.');
  if (!parts.length || parts.some((s) => s === '..')) return null;
  return parts.join('/');
}

function onceIn(reals, key, make) {
  if (!reals) return make();
  if (!reals.has(key)) reals.set(key, make());
  return reals.get(key);
}

const OTHER_SPELLING = /[~:]/;

function found(file, reals) {
  try {
    const stat = fs.lstatSync(file);
    const folder = path.dirname(file);
    const name = path.basename(file);
    const itself = stat.isSymbolicLink() || OTHER_SPELLING.test(name);
    const real = itself ? realPath(file) : onceIn(reals, folder, () => realPath(folder));
    if (!real) return null;
    return itself ? { real, stat: fs.statSync(real) } : { real: path.join(real, name), stat };
  } catch {
    return null;
  }
}

const MOST_TEXT = 48 * 1024 * 1024;
export function keptTexts() {
  let last = new Map();
  let next = new Map();
  let size = 0;
  return {
    get(file, stamp) {
      const had = last.get(file);
      return had?.stamp === stamp ? had.text : null;
    },
    keep(file, stamp, text) {
      if (size + text.length > MOST_TEXT) return;
      size += text.length;
      next.set(file, { stamp, text });
    },
    turn() {
      [last, next, size] = [next, new Map(), 0];
    },
  };
}

export function safeRead(repo, input, maxBytes = MAX_FILE_BYTES, { reals = null, texts = null } = {}) {
  const rel = cleanRelative(input);
  const shown = rel || String(input || '').slice(0, 120);
  if (!repo) return { path: shown, skipped: 'no folder is connected' };
  if (!rel) return { path: shown, skipped: 'not a path inside the folder' };
  const parts = rel.split('/');
  if (parts.some((s) => s.toLowerCase() === '.git' || s.toLowerCase() === 'node_modules')) return { path: rel, skipped: 'inside .git or node_modules' };
  if (SECRET_FILE.test(parts[parts.length - 1])) return { path: rel, skipped: 'may hold secrets' };
  if (BINARY_EXT.test(rel)) return { path: rel, skipped: 'not a text file' };
  const root = onceIn(reals, repo, () => realPath(repo));
  const full = path.resolve(repo, rel);
  if (!root || !inside(path.resolve(repo), full)) return { path: rel, skipped: 'outside the folder' };
  const at = found(full, reals);
  if (!at) return { path: rel, skipped: 'not found' };
  const { real, stat } = at;
  if (!inside(root, real)) return { path: rel, skipped: 'links outside the folder' };
  if (SECRET_FILE.test(path.basename(real)) || SECRET_FOLDER.test(path.sep + path.relative(root, real))) return { path: rel, skipped: 'may hold secrets' };
  if (!stat.isFile()) return { path: rel, skipped: 'not a file' };
  if (stat.size > maxBytes) return { path: rel, skipped: `larger than ${Math.round(maxBytes / 1024)} KB` };
  const stamp = `${stat.mtimeMs}:${stat.size}`;
  const had = texts?.get(real, stamp);
  if (had != null) {
    texts.keep(real, stamp, had);
    return { path: rel, text: had };
  }
  let buf;
  try {
    buf = fs.readFileSync(real);
  } catch {
    return { path: rel, skipped: 'could not be read' };
  }
  if (buf.subarray(0, 8000).includes(0)) return { path: rel, skipped: 'not a text file' };
  const text = buf.toString('utf8');
  texts?.keep(real, stamp, text);
  return { path: rel, text };
}
