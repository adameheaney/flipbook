import { kindOfDirPath } from './kinds.ts';
import { screenHeight as deviceHeight } from './devices.ts';

export type ViewScreen = { id: string; label: string; group: '' | 'Examples' | 'States' };

type Entry = { id?: unknown; label?: unknown };
type SpecLike = { states?: unknown; examples?: unknown } | null | undefined;

export const MAX_SCREENS = 20;
export const SCREEN_SLACK = 2;

export function screenHeight(width: number, asked?: number): number {
  return asked || deviceHeight(width);
}

export function fittedHeight(screen: number, measured: number): number {
  const m = Math.ceil(Number(measured) || 0);
  if (m <= screen + SCREEN_SLACK) return screen;
  return Math.min(screen * MAX_SCREENS, m);
}

const entries = (list: unknown): { id: string; label: string }[] =>
  (Array.isArray(list) ? (list as Entry[]) : [])
    .filter((e) => e && typeof e.id === 'string' && e.id)
    .map((e) => ({ id: e.id as string, label: typeof e.label === 'string' && e.label ? e.label : (e.id as string) }));

export function screensOf(spec: SpecLike): ViewScreen[] {
  const listed = entries(spec?.states);
  const states = listed.length ? listed : [{ id: 'default', label: 'Default' }];
  const examples = entries(spec?.examples).filter((e) => !states.some((s) => s.id === e.id));
  if (!examples.length) return states.map((s) => ({ ...s, group: '' }));
  return [...examples.map((e) => ({ ...e, group: 'Examples' as const })), ...states.map((s) => ({ ...s, group: 'States' as const }))];
}

export function filesUrl(dir: string, name: string): string {
  if (dir.startsWith('versions/')) return `/api/versions/files?dir=${encodeURIComponent(dir)}`;
  if (dir.startsWith('runs/')) {
    const [, runId, variant] = dir.split('/');
    return `/api/files?runId=${encodeURIComponent(runId || '')}&variant=${encodeURIComponent(variant || '')}`;
  }
  return `/api/files?kind=${kindOfDirPath(dir) || 'component'}&name=${encodeURIComponent(name)}`;
}

const PICKED_DIR = /^versions\/\.view\/(?:(?:components|pages|shells)\/[A-Z][A-Za-z0-9]*\/v[0-9]+|tried\/[a-z0-9-]+\/[a-z0-9]+\/pages\/[A-Z][A-Za-z0-9]*)$/;

export function keptDir(value: string | null | undefined): string {
  const dir = String(value || '');
  return PICKED_DIR.test(dir) ? dir : '';
}

const DS_IMPORT = /from\s+['"]@ds\/([A-Za-z][\w-]*)\//g;

export function dsImports(files: unknown): string[] {
  const names = new Set<string>();
  if (!files || typeof files !== 'object') return [];
  for (const text of Object.values(files as Record<string, unknown>)) {
    for (const m of String(text).matchAll(DS_IMPORT)) names.add(m[1]);
  }
  return [...names].sort();
}

const LOOK_TOPICS = ['tokens', 'standards'];

export function changesLook(topics: unknown[]): boolean {
  return topics.some((t) => LOOK_TOPICS.includes(String(t)));
}

export type FilesBody = { spec?: unknown; files?: unknown; shell?: unknown } | null;

export function printOf(body: FilesBody): string {
  if (!body) return '';
  return JSON.stringify({ spec: body.spec ?? null, files: body.files ?? null, shell: body.shell ?? null });
}
