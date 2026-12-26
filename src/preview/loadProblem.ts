export type CompileProblem = {
  file?: string;
  line?: number;
  column?: number;
  message: string;
  frame?: string;
  missing?: string[];
};

export type LoadFailure = {
  headline: string;
  where: string;
  details: string;
  check: string;
  lost?: boolean;
  crashedOn?: string;
  options?: string;
  held?: boolean;
};

export type Crash = { example: string; said: string };

const FETCH_FAILED = [/Failed to fetch dynamically imported module/i, /error loading dynamically imported module/i, /Importing a module script failed/i, /Failed to load module script/i];

const NO_ANSWER = /^(?:TypeError: )?(?:Failed to fetch|NetworkError when attempting to fetch resource\.?|Load failed)$/i;

export const isFetchFailure = (message: string) => FETCH_FAILED.some((re) => re.test(message));

const URL_IN_TEXT = /\bhttps?:\/\/[^\s'"`)]+/g;

const fileOfUrl = (url: string) => {
  const path = url.replace(/[?#].*$/, '');
  return path.slice(path.lastIndexOf('/') + 1) || path;
};

const PATH_IN_TEXT = /(?:[A-Za-z]:)?[\\/]?(?:[^\s'"`()[\]\\/]+[\\/]){2,}([^\s'"`()[\]\\/]*)/g;

export const withoutUrls = (text: string) => text.replace(URL_IN_TEXT, (url) => fileOfUrl(url)).replace(PATH_IN_TEXT, (_, file: string) => file);

const CHECK_ROOM = 140;

const sentence = (text: string) => {
  const t = text.trim().replace(/\s+/g, ' ');
  if (!t) return t;
  return /[.!?]$/.test(t) ? t : `${t}.`;
};

const clip = (text: string, max = 180) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

export function listNames(names: string[], shown = 2): string {
  if (names.length <= shown + 1) return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '';
  return `${names.slice(0, shown).join(', ')} and ${names.length - shown} more`;
}

export function missingReason(names: string[]): string {
  if (names.length === 1) return `it uses ${names[0]}, which is not in the design system yet.`;
  if (names.length <= 3) return `it uses ${listNames(names)}, which are not in the design system yet.`;
  return `it uses ${listNames(names)} that are not in the design system yet.`;
}

const UNRESOLVED = /Failed to resolve import "([^"]+)"/;
const NOT_INSTALLED = /^The package "([^"]+)".* is not installed\./;

export function shortFile(file: string, dir: string): string {
  const f = file.replace(/\\/g, '/');
  const own = `${dir.replace(/\\/g, '/').replace(/\/$/, '')}/`;
  return own !== '/' && f.startsWith(own) ? f.slice(own.length) : f;
}

const firstLine = (message: string) => {
  const line = message.split('\n').map((l) => l.trim()).find((l) => l && !/^Transform failed with \d+ errors?:?$/i.test(l)) || '';
  return line.replace(/^\[[\w:-]+\]\s*/, '').replace(/^(?:[A-Za-z]:)?[^\s:]*[\\/][^\s:]+\.(?:tsx|ts|jsx|js|css)(?::\d+(?::\d+)?)?:\s*/, '');
};

function reasonOf(problem: CompileProblem): string {
  if (problem.missing?.length) return missingReason(problem.missing);
  const notInstalled = problem.message.match(NOT_INSTALLED);
  if (notInstalled) return `it imports the package "${notInstalled[1]}", which is not installed in the workspace.`;
  const unresolved = problem.message.match(UNRESOLVED);
  if (unresolved) return `it imports "${unresolved[1]}", which Flipbook cannot find.`;
  const text = clip(withoutUrls(firstLine(problem.message)));
  return text ? `its code does not compile: ${sentence(text)}` : 'its code does not compile.';
}

export function describeLoadFailure(name: string, raw: string, problem: CompileProblem | null, dir = ''): LoadFailure {
  if (problem) {
    const headline = `${name} can't be drawn: ${reasonOf(problem)}`;
    const where = problem.file ? `${shortFile(problem.file, dir)}${problem.line ? `, line ${problem.line}` : ''}` : '';
    const details = [problem.message.trim(), problem.frame?.trim()].filter(Boolean).join('\n\n');
    return { headline, where, details, check: where ? `${clip(headline, CHECK_ROOM - where.length - 3)} (${where})` : clip(headline, CHECK_ROOM) };
  }
  const tidy = withoutUrls(raw).trim();
  if (isFetchFailure(raw)) return { headline: `${name} can't be drawn: Flipbook could not load its code. Reload to try again.`, where: '', details: tidy, check: raw, lost: true };
  if (NO_ANSWER.test(raw.trim())) return { headline: `${name} can't be drawn: Flipbook did not answer.`, where: '', details: tidy, check: raw, lost: true };
  return { headline: `${name} can't be drawn: ${sentence(clip(tidy)) || 'its code failed to start.'}`, where: '', details: tidy === clip(tidy) ? '' : tidy, check: raw };
}

export const lookingUp = (name: string, raw: string): LoadFailure => ({ headline: `${name} can't be drawn. Finding out why...`, where: '', details: '', check: raw });

export const plainFailure = (name: string, reason: string): LoadFailure => {
  const headline = `${name} can't be drawn: ${reason}`;
  return { headline, where: '', details: '', check: headline };
};

export function readProblem(body: unknown): CompileProblem | null {
  const p = body && typeof body === 'object' ? (body as { problem?: unknown }).problem : null;
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, unknown>;
  if (typeof o.message !== 'string' || !o.message.trim()) return null;
  return {
    message: o.message,
    ...(typeof o.file === 'string' && o.file ? { file: o.file } : {}),
    ...(typeof o.line === 'number' && o.line > 0 ? { line: o.line } : {}),
    ...(typeof o.column === 'number' ? { column: o.column } : {}),
    ...(typeof o.frame === 'string' && o.frame.trim() ? { frame: o.frame } : {}),
    ...(Array.isArray(o.missing) && o.missing.length ? { missing: o.missing.filter((n): n is string => typeof n === 'string') } : {}),
  };
}
