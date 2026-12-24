import type { ShowcaseEntry, Spec, Theme, TokenChecks } from './types';
import { shortHash } from './hash.ts';
import { previewKey } from './specProps.ts';

export type { Theme };
export type TokenFinding = TokenChecks['findings'][number];
export type Vars = { light: Record<string, string>; dark: Record<string, string> };
export type Seen = { rule: string; key: string; text: string; ratio?: number };
export type Reading = { look: string[]; findings: Seen[] };

type Stamp = { at: number; tokens?: string; showcase?: string; drawn?: string; writtenAt?: number };
type VariantLike = { id: string; status: string; writtenAt?: number; finishedAt?: number; vars?: Vars; tokens?: { dark?: Record<string, unknown> }; tokenChecks?: Stamp };
type RunLike = { id: string; kind: string; approved?: string; showcase?: ShowcaseEntry[]; variants: VariantLike[] };

export type DrawKeys = { tokens: string; drawnOf: (entry: ShowcaseEntry) => string };
export type Marks = { tokens: string; showcase: string; drawn: string };
export type TokenVariantJob = { id: string; key: string; writtenAt: number; vars: Vars; dark: boolean };
export type TokenJob = { runId: string; key: string; showcase: ShowcaseEntry[]; versions: string[]; marks: Marks; variants: TokenVariantJob[] };
export type TokenResult = { variant: string; unchanged: number[]; findings: TokenFinding[] };
export type TokenCheckBody = TokenResult & Marks & { writtenAt: number };

export const PER_ENTRY = 3;
export const LOOK_MAX = 2500;
export const NOT_DRAWN = 'This example could not be drawn, so it was not checked';

export const showcaseMark = (showcase: Pick<ShowcaseEntry, 'kind' | 'name' | 'view'>[]) => shortHash(JSON.stringify(showcase.map((e) => [e.kind, e.name, e.view])));

export const itemDrawKey = (spec: Pick<Spec, 'examples' | 'states' | 'approvedFrom' | 'builtAgainst'>, shellKey = '') => `${previewKey(spec)}${shellKey}-${shortHash(JSON.stringify([spec.approvedFrom ?? null, spec.builtAgainst?.at ?? null]))}`;

export function marksOf(showcase: ShowcaseEntry[], keys: DrawKeys): Marks {
  return { tokens: keys.tokens, showcase: showcaseMark(showcase), drawn: shortHash(showcase.map(keys.drawnOf).join('\n')) };
}

const writtenOf = (v: VariantLike) => v.writtenAt || v.finishedAt || 0;

export function needsTokenCheck(v: VariantLike, marks?: Marks): boolean {
  if (v.status !== 'ready' || !v.vars) return false;
  const c = v.tokenChecks;
  if (!c || c.at < writtenOf(v)) return true;
  if (!marks) return false;
  return c.writtenAt !== writtenOf(v) || c.tokens !== marks.tokens || c.showcase !== marks.showcase || c.drawn !== marks.drawn;
}

const varsMark = (vars: Vars | undefined) => {
  let h = 0;
  for (const ch of JSON.stringify(vars || {})) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36);
};

export const tokenCheckKey = (runId: string, v: VariantLike, marks: Marks) => `tokens/${runId}/${v.id}/${writtenOf(v)}/${varsMark(v.vars)}/${marks.tokens}/${marks.showcase}/${marks.drawn}`;

export function pendingTokenChecks(runs: RunLike[], taken: Set<string>, keys: DrawKeys): TokenJob[] {
  const out: TokenJob[] = [];
  for (const run of runs) {
    if (run.kind !== 'tokens' || run.approved || !run.showcase?.length) continue;
    const marks = marksOf(run.showcase, keys);
    const variants = run.variants
      .filter((v) => needsTokenCheck(v, marks) && !taken.has(tokenCheckKey(run.id, v, marks)))
      .map((v) => ({ id: v.id, key: tokenCheckKey(run.id, v, marks), writtenAt: writtenOf(v), vars: v.vars!, dark: Boolean(v.tokens?.dark && Object.keys(v.tokens.dark).length) }));
    if (!variants.length) continue;
    const versions = run.showcase.map((e) => `${keys.tokens}-tokens-${run.id}-${keys.drawnOf(e)}`);
    out.push({ runId: run.id, key: variants.map((v) => v.key).join('+'), showcase: run.showcase, versions, marks, variants });
  }
  return out;
}

export function checkBody(job: TokenJob, result: TokenResult): TokenCheckBody {
  const v = job.variants.find((x) => x.id === result.variant);
  return { ...result, writtenAt: v ? v.writtenAt : 0, ...job.marks };
}

export const themesFor = (workspaceDark: boolean, variants: { dark: boolean }[]): Theme[] => (workspaceDark || variants.some((v) => v.dark) ? ['light', 'dark'] : ['light']);

export type Look = { vars: Record<string, string>; theme: Theme };

export function looksFor(job: TokenJob, themes: Theme[]): Look[] {
  const today = themes.map((theme) => ({ vars: {}, theme }));
  return [...today, ...job.variants.flatMap((v) => themes.map((theme) => ({ vars: v.vars[theme], theme })))];
}

export const LOOK_PROPS = [
  'color',
  'backgroundColor',
  'backgroundImage',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderTopStyle',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomRightRadius',
  'borderBottomLeftRadius',
  'boxShadow',
  'outlineColor',
  'outlineWidth',
  'outlineStyle',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'rowGap',
  'columnGap',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'lineHeight',
  'letterSpacing',
  'textDecorationColor',
  'opacity',
  'fill',
  'stroke',
  'filter',
] as const;

const tenth = (n: number) => Math.round(n * 10) / 10;
const half = (n: number) => Math.round(n * 2) / 2;
export const steadyValue = (value: string) => value.replace(/-?\d*\.\d+(?=px\b)/g, (n) => String(tenth(parseFloat(n))));

export function lookLine(tag: string, box: { x: number; y: number; w: number; h: number }, values: string[]): string {
  return `${tag}@${half(box.x)},${half(box.y)} ${half(box.w)}x${half(box.h)} ${values.map(steadyValue).join('|')}`;
}

export const sameLook = (a: string[], b: string[]) => a.length === b.length && a.every((line, i) => line === b[i]);

export function findingKey(rule: string, text: string): string {
  return `${rule}\n${text.split(/("[^"]*")/).map((part, i) => (i % 2 ? part : part.replace(/\d+(\.\d+)?/g, '#'))).join('')}`;
}

const worse = (before: Seen, after: Seen) => typeof before.ratio === 'number' && typeof after.ratio === 'number' && after.ratio < before.ratio - 0.1;

export function newFindings(today: Seen[], variant: Seen[]): Seen[] {
  const had = new Map(today.map((f) => [`${f.rule}\n${f.key}`, f]));
  const out: Seen[] = [];
  const said = new Set<string>();
  for (const f of variant) {
    const id = `${f.rule}\n${f.key}`;
    const before = had.get(id);
    if (said.has(id) || (before && !worse(before, f))) continue;
    said.add(id);
    out.push(f);
  }
  return out;
}

export function plainFinding(text: string): string {
  const out = text
    .replace(/^In "Default"( in a narrow frame)?, (.)/, (_m, _n, c: string) => c.toUpperCase())
    .replace(/ in "Default"/g, '')
    .replace(/^"Default" /, 'It ');
  const parts = out.split(/("[^"]*")/);
  let cut = -1;
  let at = 0;
  for (let i = 0; i < parts.length && cut < 0; i++) {
    if (i % 2 === 0) {
      const j = parts[i].indexOf(': ');
      if (j >= 0) cut = at + j;
    }
    at += parts[i].length;
  }
  return (cut >= 0 ? out.slice(0, cut) : out).trim();
}

export function tokenResult(variant: string, themes: Theme[], entries: { today: Partial<Record<Theme, Reading>>; variant: Partial<Record<Theme, Reading>>; failed?: boolean }[]): TokenResult {
  const unchanged: number[] = [];
  const findings: TokenFinding[] = [];
  entries.forEach((e, entry) => {
    if (e.failed) {
      findings.push({ entry, theme: themes[0] || 'light', rule: 'render-error', text: NOT_DRAWN });
      return;
    }
    const pairs = themes.map((theme) => ({ theme, today: e.today[theme], after: e.variant[theme] }));
    if (pairs.every((p) => p.today && p.after && sameLook(p.today.look, p.after.look))) unchanged.push(entry);
    for (const p of pairs) {
      if (!p.today || !p.after) continue;
      for (const f of newFindings(p.today.findings, p.after.findings).slice(0, PER_ENTRY)) findings.push({ entry, theme: p.theme, rule: f.rule, text: f.text });
    }
  });
  return { variant, unchanged, findings };
}

export function resultsOf(job: TokenJob, themes: Theme[], readings: (Reading[] | null)[]): TokenResult[] {
  const at = (list: Reading[] | null, i: number) => list?.[i];
  return job.variants.map((v, vi) =>
    tokenResult(
      v.id,
      themes,
      job.showcase.map((_entry, ei) => {
        const list = readings[ei] ?? null;
        if (!list) return { today: {}, variant: {}, failed: true };
        const today: Partial<Record<Theme, Reading>> = {};
        const after: Partial<Record<Theme, Reading>> = {};
        themes.forEach((theme, ti) => {
          const t = at(list, ti);
          const a = at(list, themes.length * (vi + 1) + ti);
          if (t) today[theme] = t;
          if (a) after[theme] = a;
        });
        return { today, variant: after };
      }),
    ),
  );
}

export const ratioLine = (sample: string, ratio: string, need: number, icon: boolean, note = '') => `${icon ? `The icon of ${sample}` : `Text ${sample}`} is ${ratio}:1 on its background, needs ${need}:1${note ? `: ${note}` : ''}`;
