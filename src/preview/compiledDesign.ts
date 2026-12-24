import { readProblem, type CompileProblem } from './loadProblem.ts';

export const COMPILED_EVENT = 'studio:compiled';

export type CompiledStyle = { id: string; url: string };
export type Compiled = { url: string | null; css: string[]; styles: CompiledStyle[]; problems: CompileProblem[]; framed?: boolean };

export const compiledAddress = (entry: string) => `/api/compiled?entry=${encodeURIComponent(entry)}`;

export function readCompiled(body: unknown): Compiled {
  const o = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const problems = (Array.isArray(o.problems) ? o.problems : []).map((p) => readProblem({ problem: p })).filter((p): p is CompileProblem => p !== null);
  const url = typeof o.url === 'string' && o.url.startsWith('/') && !problems.length ? o.url : null;
  const css = Array.isArray(o.css) ? o.css.filter((id): id is string => typeof id === 'string') : [];
  const styles = (Array.isArray(o.styles) ? o.styles : []).filter((s): s is CompiledStyle => Boolean(s) && typeof s === 'object' && typeof (s as CompiledStyle).id === 'string' && (s as CompiledStyle).id !== '' && typeof (s as CompiledStyle).url === 'string' && (s as CompiledStyle).url.startsWith('/')).map((s) => ({ id: s.id, url: s.url }));
  if (!url && !problems.length) problems.push({ message: typeof o.error === 'string' && o.error.trim() ? o.error : 'Flipbook could not compile it.' });
  return { url, css, styles: url ? styles : [], problems, ...(url && o.framed === true ? { framed: true } : {}) };
}

export function compiledFiles(data: unknown): string[] | null {
  const compiled = data && typeof data === 'object' ? (data as { compiled?: unknown }).compiled : null;
  if (!compiled || typeof compiled !== 'object') return null;
  const files = (compiled as { files?: unknown }).files;
  if (!Array.isArray(files)) return null;
  return files.filter((f): f is string => typeof f === 'string' && f !== '');
}

export const filesOfEvent = (e: Event): string[] => {
  const files = (e as CustomEvent<unknown>).detail;
  return Array.isArray(files) ? files.filter((f): f is string => typeof f === 'string') : [];
};

export const sameModules = (a: (string | null)[], b: (string | null)[]) => a.length === b.length && a.every((url, i) => url === b[i]);

export const needsReload = (before: string[], now: string[]) => !before.length || !sameModules(before, now);

export class DesignProblem extends Error {
  problem: CompileProblem;
  constructor(problem: CompileProblem) {
    super(problem.message);
    this.problem = problem;
  }
}

export function announceCompiled(data: unknown, target: EventTarget = window): boolean {
  const files = compiledFiles(data);
  if (!files) return false;
  if (files.length) target.dispatchEvent(new CustomEvent(COMPILED_EVENT, { detail: files }));
  return true;
}
