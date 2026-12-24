#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'oxc-parser';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BASELINE = path.join(ROOT, 'scripts', 'comment-baseline.json');
const ROOTS = ['bin', 'src', 'server', 'tests', 'preview', 'scripts', 'site', 'vite.config.js'];
const SKIP = [/^tests\/fixtures\//, /^server\/sample\//, /(^|\/)node_modules\//];
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|css)$/;
const DIRECTIVE = /^(\/\s*<reference\b|@ts-(expect-error|ignore|nocheck|check)\b|@vite-ignore\b|[#@]__PURE__)/;

export const isFunctional = (text) => DIRECTIVE.test(text.replace(/^\/\/|^\/\*+|\*\/$/g, '').trimStart());

function cssComments(text) {
  const out = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/^url\(\s*[^\s'"]/i.test(text.slice(i, i + 64)) && !/[\w-]/.test(text[i - 1] ?? '')) {
      const close = text.indexOf(')', i);
      i = close < 0 ? text.length : close;
    } else if (ch === '"' || ch === "'") {
      for (i++; i < text.length && text[i] !== ch && text[i] !== '\n'; i++) if (text[i] === '\\') i++;
    } else if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end < 0 ? text.length : end + 2;
      out.push({ start: i, end: stop, text: text.slice(i, stop) });
      i = stop - 1;
    }
  }
  return out;
}

export function comments(text, file) {
  if (file.endsWith('.css')) return cssComments(text);
  const r = parseSync(file, text);
  if (r.errors.length) throw new Error(`${file} does not parse: ${r.errors[0].message}`);
  return r.comments
    .map((c) => ({ start: c.start, end: c.end, text: text.slice(c.start, c.end) }))
    .filter((c) => !c.text.startsWith('#!'));
}

export function countLines(text, file) {
  const lines = new Set();
  for (const c of comments(text, file)) {
    if (isFunctional(c.text)) continue;
    const first = text.slice(0, c.start).split('\n').length;
    const n = c.text.split('\n').length;
    for (let l = first; l < first + n; l++) lines.add(l);
  }
  return lines.size;
}

export function trackedFiles() {
  const out = execFileSync('git', ['ls-files', '-z', '--cached', '--', ...ROOTS], { cwd: ROOT, encoding: 'utf8' });
  return [...new Set(out.split('\0'))]
    .filter((f) => CODE.test(f) && !SKIP.some((re) => re.test(f)) && fs.existsSync(path.join(ROOT, f)))
    .sort();
}

export function currentCounts() {
  const counts = {};
  for (const f of trackedFiles()) {
    const n = countLines(fs.readFileSync(path.join(ROOT, f), 'utf8'), f);
    if (n) counts[f] = n;
  }
  return counts;
}

export const readBaseline = () => (fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')).files : null);

export function compare(counts, baseline) {
  const over = [];
  const loose = [];
  for (const [f, n] of Object.entries(counts)) if (n > (baseline[f] ?? 0)) over.push(`${f}: ${n} comment lines, baseline ${baseline[f] ?? 0}`);
  for (const [f, n] of Object.entries(baseline)) if ((counts[f] ?? 0) < n) loose.push(`${f}: ${counts[f] ?? 0} comment lines, baseline ${n}`);
  return { over, loose };
}

function writeBaseline(counts) {
  const files = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(BASELINE, `${JSON.stringify({ files }, null, 2)}\n`);
  return Object.values(files).reduce((a, n) => a + n, 0);
}

function shapeOf(text, file) {
  const drop = new Set(['start', 'end', 'range', 'loc', 'span']);
  const inert = (n) =>
    (n?.type === 'JSXExpressionContainer' && n.expression?.type === 'JSXEmptyExpression') ||
    (n?.type === 'JSXText' && /^[ \t\r\n]*$/.test(n.value) && n.value.includes('\n'));
  return JSON.stringify(parseSync(file, text).program, (k, v) => {
    if (drop.has(k)) return undefined;
    if (k === 'children' && Array.isArray(v)) return v.filter((n) => !inert(n));
    if (typeof v === 'bigint') return `${v}n`;
    return v;
  });
}

export function strip(text, file) {
  const css = file.endsWith('.css');
  const jsx = /\.(tsx|jsx)$/.test(file);
  const MARK = '\u0000';
  const list = comments(text, file).filter((c) => !isFunctional(c.text)).sort((a, b) => b.start - a.start);
  let out = text;
  for (const c of list) {
    let { start, end } = c;
    if (jsx) {
      let a = start - 1;
      while (a >= 0 && /\s/.test(out[a])) a--;
      let b = end;
      while (b < out.length && /\s/.test(out[b])) b++;
      let p = a - 1;
      while (p >= 0 && /\s/.test(out[p])) p--;
      const childOfJsx = (out[p] === '>' && out[p - 1] !== '=') || out[p] === '}';
      if (out[a] === '{' && out[b] === '}' && childOfJsx) {
        start = a;
        end = b + 1;
      }
    }
    const lineStart = out.lastIndexOf('\n', start - 1) + 1;
    let lineEnd = out.indexOf('\n', end);
    if (lineEnd < 0) lineEnd = out.length;
    if (!out.slice(lineStart, start).trim() && !out.slice(end, lineEnd).trim()) {
      out = `${out.slice(0, lineStart)}${MARK}${out.slice(lineEnd)}`;
    } else if (!out.slice(lineStart, start).trim()) {
      let e = end;
      while (e < lineEnd && /[ \t]/.test(out[e])) e++;
      out = `${out.slice(0, start)}${out.slice(e)}`;
    } else if (out.slice(start, end).includes('\n')) {
      let s = start;
      while (s > lineStart && /[ \t]/.test(out[s - 1])) s--;
      let e = end;
      while (e < out.length && /[ \t]/.test(out[e])) e++;
      out = `${out.slice(0, s)}\n${out.slice(e)}`;
    } else {
      let s = start;
      while (s > lineStart && /[ \t]/.test(out[s - 1])) s--;
      let e = end;
      while (e < lineEnd && /[ \t]/.test(out[e])) e++;
      const atEnd = !out.slice(e, lineEnd).trim();
      if (css && !atEnd && s === start && e === end) throw new Error(`${file}: a comment between two tokens cannot be removed safely`);
      const glue = atEnd || /[([{]/.test(out[s - 1]) || /[)\]},;]/.test(out[e]) ? '' : ' ';
      out = `${out.slice(0, s)}${glue}${out.slice(e)}`;
    }
  }
  const lines = out.split('\n');
  const blank = (l) => l !== undefined && l !== MARK && !l.trim();
  const kept = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l !== MARK) {
      kept.push(l);
      continue;
    }
    while (lines[i + 1] === MARK) i++;
    const next = lines[i + 1];
    const prev = kept.at(-1);
    const opens = prev === undefined || /[{([]\s*$/.test(prev);
    const closes = next === undefined || /^\s*[})\]]/.test(next);
    if (blank(prev) && (blank(next) || closes)) kept.pop();
    else if (opens && blank(next)) i++;
  }
  const result = kept.join('\n');
  if (!css && shapeOf(result, file) !== shapeOf(text, file)) throw new Error(`${file}: removing its comments would change the code`);
  return result;
}

function filesUnder(args) {
  const all = trackedFiles();
  return all.filter((f) => args.some((a) => {
    const rel = path.relative(ROOT, path.resolve(a)).replaceAll('\\', '/');
    return f === rel || f.startsWith(`${rel}/`);
  }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === 'check') {
    const base = readBaseline();
    if (!base) throw new Error('No baseline yet: run `npm run comments:baseline`.');
    const { over, loose } = compare(currentCounts(), base);
    for (const l of over) console.log(`over   ${l}`);
    for (const l of loose) console.log(`loose  ${l}`);
    process.exitCode = over.length || loose.length ? 1 : 0;
  } else if (cmd === 'baseline') {
    const counts = currentCounts();
    const base = readBaseline();
    const { over } = base ? compare(counts, base) : { over: [] };
    if (over.length) {
      console.error(`Comments were added; the baseline only goes down. Move a decision into the docs/ page that covers it, or delete them:\n${over.join('\n')}`);
      process.exit(1);
    }
    console.log(`Baseline: ${writeBaseline(counts)} comment lines.`);
  } else if (cmd === 'strip') {
    const changes = [];
    for (const f of filesUnder(args)) {
      const abs = path.join(ROOT, f);
      const text = fs.readFileSync(abs, 'utf8');
      const next = strip(text, f);
      if (next !== text) changes.push({ abs, next, removed: text.split('\n').length - next.split('\n').length });
    }
    for (const c of changes) fs.writeFileSync(c.abs, c.next);
    console.log(`Removed ${changes.reduce((a, c) => a + c.removed, 0)} lines from ${changes.length} files.`);
  } else {
    console.error(
      [
        'Usage:',
        "  node scripts/comments.mjs check             compare each file's comment lines with the baseline",
        '  node scripts/comments.mjs baseline          record the current counts; never raises a file',
        '  node scripts/comments.mjs strip <path...>   delete the comments in those files or folders',
      ].join('\n'),
    );
    process.exit(2);
  }
}
