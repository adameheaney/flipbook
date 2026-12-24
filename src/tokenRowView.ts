import type { Token } from './types';

export const ALIAS_RE = /\{([^}]+)\}/g;
export const WHOLE_ALIAS_RE = /^\{([^}]+)\}$/;

export const refsOf = (value: string) => [...value.matchAll(ALIAS_RE)].map((m) => m[1].trim());

export function hex6(value: string) {
  const v = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`.toLowerCase();
  return null;
}

export type Sample = 'space' | 'radius' | 'height' | 'square' | 'text';

export function sampleOf(path: string, value: string, byPath: Map<string, Token>, depth = 0): Sample | null {
  if (/^(space|inset|gap)\./.test(path) || path.startsWith('control.padding') || path === 'control.gap' || path.startsWith('page.') || path.startsWith('overlay.width')) return 'space';
  if (path.startsWith('radius.') || /^(control|surface|overlay)\.radius$/.test(path)) return 'radius';
  if (path.startsWith('control.height') || path === 'control.hit-min' || /(^|\.)height$/.test(path)) return 'height';
  if (path.startsWith('control.icon')) return 'square';
  if (path.startsWith('font.size') || /^text\..+\.size$/.test(path) || path.startsWith('control.font-size')) return 'text';
  const whole = WHOLE_ALIAS_RE.exec(value.trim());
  const target = whole && byPath.get(whole[1].trim());
  return target && depth < 10 ? sampleOf(target.path, target.value, byPath, depth + 1) : null;
}

export type TokenIndex = {
  byPath: Map<string, Token>;
  resolve: (value: string) => string;
  resolveDark: (value: string) => string;
  usedBy: Map<string, Token[]>;
};

export function tokenIndex(flat: Token[]): TokenIndex {
  const byPath = new Map(flat.map((t) => [t.path, t]));
  const resolve = (value: string, depth = 0): string => (depth > 10 ? value : value.replace(ALIAS_RE, (m, p) => (byPath.has(p.trim()) ? resolve(byPath.get(p.trim())!.value, depth + 1) : m)));
  const resolveDark = (value: string, depth = 0): string => (depth > 10 ? value : value.replace(ALIAS_RE, (m, p) => (byPath.has(p.trim()) ? resolveDark(byPath.get(p.trim())!.dark ?? byPath.get(p.trim())!.value, depth + 1) : m)));
  const usedBy = new Map<string, Token[]>();
  for (const t of flat) {
    for (const p of new Set(refsOf(t.value))) {
      const list = usedBy.get(p);
      if (list) list.push(t);
      else usedBy.set(p, [t]);
    }
  }
  return { byPath, resolve: (v) => resolve(v), resolveDark: (v) => resolveDark(v), usedBy };
}

export type Bucket = { key: string; label: string; tokens: Token[]; ramp: boolean };

export function bucketsOf(group: string, tokens: Token[]): Bucket[] {
  const map = new Map<string, Token[]>();
  for (const t of tokens) {
    const parts = t.path.split('.');
    const sub = parts.length >= 3 ? parts[1] : '';
    const list = map.get(sub);
    if (list) list.push(t);
    else map.set(sub, [t]);
  }
  const mixed = map.size > 1 || !map.has('');
  const order = (list: Token[]) => (group === 'layer' && list.every((t) => Number.isFinite(Number(t.value))) ? [...list].sort((a, b) => Number(a.value) - Number(b.value)) : list);
  const out = [...map.entries()].map(([key, list]) => ({
    key,
    label: key || (mixed ? 'Custom' : ''),
    tokens: order(list),
    ramp: group === 'color' && key !== '' && list.every((t) => t.type === 'color' && !refsOf(t.value).length),
  }));
  return [...out.filter((b) => b.ramp), ...out.filter((b) => !b.ramp)];
}

export const groupOf = (t: { path: string }) => t.path.split('.')[0];

export const themed = (t: { type: string; dark?: string }) => t.type === 'color' || t.type === 'shadow' || t.type === 'gradient' || t.dark !== undefined;

export function wholeBuckets(flat: Token[]): { group: string; bucket: Bucket }[] {
  return [...new Set(flat.map(groupOf))].flatMap((group) => bucketsOf(group, flat.filter((t) => groupOf(t) === group)).map((bucket) => ({ group, bucket })));
}

