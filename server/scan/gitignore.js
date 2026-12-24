import fs from 'node:fs';
import path from 'node:path';

const MAX_IGNORE_BYTES = 64 * 1024;

function globSource(glob) {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        const slashAfter = glob[i + 2] === '/';
        const atStart = i === 0 || glob[i - 1] === '/';
        if (atStart && slashAfter) {
          out += '(?:.*/)?';
          i += 2;
        } else {
          out += '.*';
          i += 1;
        }
      } else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else if (c === '[') {
      const end = glob.indexOf(']', i + 1);
      if (end < 0) out += '\\[';
      else {
        out += `[${glob.slice(i + 1, end).replace(/^!/, '^').replace(/\\/g, '\\\\')}]`;
        i = end;
      }
    } else if (c === '\\' && i + 1 < glob.length) out += `\\${glob[++i]}`;
    else out += /[.+^${}()|\]]/.test(c) ? `\\${c}` : c;
  }
  return out;
}

function parseGitignore(text) {
  const rules = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    let line = raw.replace(/(?<!\\)\s+$/, '');
    if (!line || line.startsWith('#')) continue;
    let negate = false;
    if (line.startsWith('!')) {
      negate = true;
      line = line.slice(1);
    } else if (line.startsWith('\\!') || line.startsWith('\\#')) line = line.slice(1);
    let dirOnly = false;
    if (line.endsWith('/')) {
      dirOnly = true;
      line = line.replace(/\/+$/, '');
    }
    if (!line) continue;
    const anchored = line.includes('/');
    const body = line.replace(/^\//, '');
    try {
      rules.push({ negate, dirOnly, anchored, re: new RegExp(`^${globSource(body)}$`) });
    } catch {
    }
  }
  return rules;
}

export function gitignoreFilter(root) {
  const byDir = new Map();
  const rulesIn = (rel) => {
    if (byDir.has(rel)) return byDir.get(rel);
    let rules = [];
    try {
      const file = path.join(root, rel, '.gitignore');
      const st = fs.statSync(file);
      if (st.isFile() && st.size <= MAX_IGNORE_BYTES) rules = parseGitignore(fs.readFileSync(file, 'utf8'));
    } catch {
    }
    byDir.set(rel, rules);
    return rules;
  };
  return (rel, isDir) => {
    const parts = String(rel).replace(/\\/g, '/').split('/').filter(Boolean);
    if (!parts.length) return false;
    const name = parts.at(-1);
    let ignored = false;
    for (let depth = 0; depth < parts.length; depth++) {
      const base = parts.slice(0, depth).join('/');
      const local = parts.slice(depth).join('/');
      for (const r of rulesIn(base)) {
        if (r.dirOnly && !isDir) continue;
        if (r.re.test(r.anchored ? local : name)) ignored = !r.negate;
      }
    }
    return ignored;
  };
}
