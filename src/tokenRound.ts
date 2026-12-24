import type { Artifact, Run, Theme, Token, TokenChecks, Variant } from './types';

export type { Theme };

const NO_VARS: Record<string, string> = {};

export function varsFor(v: Pick<Variant, 'vars'> | null | undefined, theme: Theme, flipped: boolean): Record<string, string> {
  if (!v || flipped) return NO_VARS;
  return v.vars?.[theme] || NO_VARS;
}

export const isDecided = (run: Pick<Run, 'approved' | 'beforeVars'>) => Boolean(run.approved && run.beforeVars);

export function currentVars(run: Pick<Run, 'approved' | 'beforeVars'>, theme: Theme): Record<string, string> {
  return isDecided(run) ? run.beforeVars?.[theme] || NO_VARS : NO_VARS;
}

type Labeled ={ id: string; label?: string };

export function viewLabel(artifact: Pick<Artifact, 'spec'> | undefined, view: string): string {
  const pick = (list: Labeled[] | undefined) => list?.find((x) => x.id === view)?.label;
  return pick(artifact?.spec?.states) || pick(artifact?.spec?.examples) || view;
}

export type Finding = TokenChecks['findings'][number];
export type EntryFindings = { entry: number; unchanged: boolean; findings: Finding[] };

const rank = (f: Finding) => (/contrast/i.test(f.rule) ? 0 : 1);

export function findingsByEntry(checks: TokenChecks | undefined, count: number): EntryFindings[] {
  if (!checks) return [];
  const out: EntryFindings[] = [];
  for (let entry = 0; entry < count; entry++) {
    const findings = checks.findings
      .filter((f) => f.entry === entry)
      .map((f, i) => ({ f, i }))
      .sort((a, b) => rank(a.f) - rank(b.f) || (a.f.theme === b.f.theme ? 0 : a.f.theme === 'light' ? -1 : 1) || a.i - b.i)
      .map(({ f }) => f);
    const unchanged = checks.unchanged.includes(entry);
    if (findings.length || unchanged) out.push({ entry, unchanged, findings });
  }
  return out;
}

const ALIAS_RE = /\{([^}]+)\}/g;
const cssValue = (value: string) => value.replace(ALIAS_RE, (_m, p: string) => `var(--${p.trim().replace(/\./g, '-')})`);

export function tokenVars(flat: Pick<Token, 'name' | 'value' | 'dark'>[], theme: Theme): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of flat) out[`--${t.name}`] = cssValue(theme === 'dark' && t.dark !== undefined ? t.dark : t.value);
  return out;
}

