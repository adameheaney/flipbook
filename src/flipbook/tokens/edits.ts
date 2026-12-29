import type { Artifact, Token } from '../../types';
import { ALIAS_RE, WHOLE_ALIAS_RE, refsOf } from '../../tokenRowView.ts';
import { linkable } from '../../tokenSuggest.ts';
import { withDark } from '../../tokenValue.ts';
import { roleOf } from '../../../server/tokenRoles.js';
import { leafAt, setAt } from '../../tokenLeaf.ts';
import { indexOf, linksOf } from './perFlat.ts';

export type Mode = 'light' | 'dark';
export type Draft = { path: string; type: string; mode: Mode; value: string; keepDark?: string };
type Raw = Record<string, unknown>;

export const ownValue = (t: Pick<Token, 'value' | 'dark'> | undefined, mode: Mode) => (!t ? '' : mode === 'dark' ? (t.dark ?? t.value) : t.value);
export const followed = (value: string) => WHOLE_ALIAS_RE.exec(value.trim())?.[1].trim() ?? '';

export function withDrafts(flat: Token[], drafts: Draft[]): Token[] {
  if (!drafts.length) return flat;
  const next = [...flat];
  for (const d of drafts) {
    const at = next.findIndex((x) => x.path === d.path);
    if (at < 0) {
      if (d.mode === 'light' && d.value) next.push({ path: d.path, name: d.path.replaceAll('.', '-'), type: d.type, value: d.value, description: '' });
      continue;
    }
    const t = (next[at] = { ...next[at] });
    if (d.mode === 'light') Object.assign(t, { value: d.value, dark: t.dark ?? d.keepDark });
    else if (d.value) t.dark = d.value;
    else delete t.dark;
  }
  return next;
}

export function keepingDark(flat: Token[], d: Draft): Draft {
  const t = flat.find((x) => x.path === d.path);
  if (!t || d.mode !== 'light' || t.dark !== undefined || !refsOf(t.value).length || refsOf(d.value).length) return d;
  const { resolve, resolveDark } = indexOf(flat);
  return resolveDark(t.value) === resolve(t.value) ? d : { ...d, keepDark: t.value };
}

export function setValue(raw: Raw, { path, type, mode, value, keepDark }: Draft): Raw {
  const leaf = leafAt(raw, path);
  const typed = '$type' in leaf || type === 'other' ? {} : { $type: type };
  if (mode === 'dark') return setAt(raw, path, withDark({ ...leaf, ...typed }, value));
  const number = typeof leaf.$value === 'number' && /^-?\d*\.?\d+$/.test(value.trim());
  const next = { ...leaf, $value: number ? Number(value) : value.trim(), ...typed };
  return setAt(raw, path, keepDark && darkIn(leaf) === undefined ? withDark(next, keepDark) : next);
}

export function followersOf(flat: Token[], path: string): Token[] {
  const names = new Set([path]);
  for (let size = 0; size !== names.size; ) {
    size = names.size;
    for (const { path: from, to } of linksOf(flat)) if (to.some((p) => names.has(p))) names.add(from);
  }
  names.delete(path);
  return flat.filter((t) => names.has(t.path));
}

export function couldFollow(flat: Token[], path: string, type: string): Token[] {
  const not = new Set([path, ...followersOf(flat, path).map((t) => t.path)]);
  return (linkable(flat, type, new Map(flat.map((t) => [t.path, t]))) as Token[]).filter((t) => !not.has(t.path));
}

export type Hit = { artifact: Artifact; direct: boolean };
const KIND_ORDER = { page: 0, shell: 1, component: 2 };

export function designsWith(flat: Token[], path: string, artifacts: Artifact[]): Hit[] {
  const own = flat.find((t) => t.path === path)?.name ?? path.replaceAll('.', '-');
  const names = new Set([own, ...followersOf(flat, path).map((t) => t.name)]);
  const uses = (a: Artifact, any: Iterable<string>) => [...any].some((n) => n in (a.spec.builtAgainst?.tokens ?? {}));
  const drawn = artifacts.filter((a) => a.hasCode);
  const hit = new Set(drawn.filter((a) => uses(a, names)).map((a) => `${a.kind}/${a.name}`));
  for (let size = -1; size !== hit.size; ) {
    size = hit.size;
    for (const a of drawn) if ((a.spec.uses?.components ?? []).some((c) => hit.has(`component/${c}`))) hit.add(`${a.kind}/${a.name}`);
  }
  return drawn
    .filter((a) => hit.has(`${a.kind}/${a.name}`))
    .map((artifact) => ({ artifact, direct: uses(artifact, [own]) }))
    .sort((a, b) => KIND_ORDER[a.artifact.kind] - KIND_ORDER[b.artifact.kind] || Number(b.direct) - Number(a.direct) || a.artifact.name.localeCompare(b.artifact.name));
}

const isLeaf = (node: unknown): node is Raw => Boolean(node) && typeof node === 'object' && '$value' in (node as Raw);

function mapLeaves(node: unknown, change: (leaf: Raw) => Raw): unknown {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return node;
  if (isLeaf(node)) return change(node);
  return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, k.startsWith('$') ? v : mapLeaves(v, change)]));
}

const darkIn = (leaf: Raw) => (leaf.$extensions as { mode?: { dark?: unknown } } | undefined)?.mode?.dark;
const points = (value: unknown, path: string) => typeof value === 'string' && refsOf(value).includes(path);
const swap = (value: string, path: string, to: string) => value.replace(ALIAS_RE, (whole, p: string) => (p.trim() === path ? to : whole));

function prune(raw: Raw, path: string): Raw {
  const parent = path.split('.').slice(0, -1);
  if (!parent.length) return raw;
  const node = leafAt(raw, parent.join('.'));
  return Object.keys(node).length ? raw : prune(setAt(raw, parent.join('.'), undefined), parent.join('.'));
}

export function removeToken(raw: Raw, t: Token): Raw {
  const gone = prune(setAt(raw, t.path, undefined), t.path);
  return mapLeaves(gone, (leaf) => {
    const light = String(leaf.$value);
    const dark = darkIn(leaf);
    if (!points(light, t.path) && !points(dark, t.path)) return leaf;
    const next = { ...leaf, $value: points(light, t.path) ? swap(light, t.path, t.value) : leaf.$value };
    if (points(dark, t.path)) return withDark(next, swap(String(dark), t.path, t.dark ?? t.value));
    return points(light, t.path) && dark === undefined && t.dark !== undefined ? withDark(next, swap(light, t.path, t.dark)) : next;
  }) as Raw;
}

function renameKey(raw: Raw, from: string, to: string): Raw {
  const [a, b] = [from, to].map((p) => p.split('.'));
  const parent = a.slice(0, -1).join('.');
  if (parent !== b.slice(0, -1).join('.')) return prune(setAt(setAt(raw, to, leafAt(raw, from)), from, undefined), from);
  const move = (node: Raw) => Object.fromEntries(Object.entries(node).map(([k, v]) => [k === a.at(-1) ? b.at(-1)! : k, v]));
  return parent ? setAt(raw, parent, move(leafAt(raw, parent))) : move(raw);
}

export const draftOf = (t: { path: string; type: string }, mode: Mode, value: string): Draft => ({ path: t.path, type: t.type, mode, value });
export const isAsBefore = (t: Token | undefined, was: Token | undefined) => ownValue(t, 'light') === ownValue(was, 'light') && t?.dark === was?.dark;
export type Before = Map<string, Token | null>;

export function putBack(raw: Raw, flat: Token[], before: Before, paths: string[]): Raw {
  const added = flat.filter((t) => paths.includes(t.path) && !before.get(t.path));
  const kept = paths.flatMap((p) => before.get(p) ?? []);
  return kept.reduce((next, t) => setValue(setValue(next, draftOf(t, 'light', t.value)), draftOf(t, 'dark', t.dark ?? '')), added.reduce(removeToken, raw));
}

export const changedSince = (flat: Token[], before: Before) => flat.filter((t) => before.has(t.path) && !isAsBefore(t, before.get(t.path) ?? undefined)).map((t) => t.path);

export function renameToken(raw: Raw, from: string, to: string): Raw {
  if (from === to) return raw;
  const point = (v: string) => swap(v, from, `{${to}}`);
  return mapLeaves(renameKey(raw, from, to), (leaf) => {
    const dark = darkIn(leaf);
    const next = points(leaf.$value, from) ? { ...leaf, $value: point(String(leaf.$value)) } : leaf;
    return points(dark, from) ? withDark(next, point(String(dark))) : next;
  }) as Raw;
}

export function describeToken(raw: Raw, path: string, about: string): Raw {
  const { $description: _was, ...leaf } = leafAt(raw, path);
  return setAt(raw, path, about.trim() ? { ...leaf, $description: about.trim() } : leaf);
}

const near = (flat: Token[], path: string) => {
  const own = flat.find((t) => t.path === path) ?? null;
  return JSON.stringify([own, own ? [] : flat.map((t) => t.path).filter((p) => p.startsWith(`${path}.`) || path.startsWith(`${p}.`))]);
};
export const untouched = (before: Token[], now: Token[], paths: string[]) => paths.every((p) => near(before, p) === near(now, p));

type Supports = (property: string, value: string) => boolean;

export function wrongWith(flat: Token[], { path, type, mode, value }: Draft, supports: Supports): string {
  const said = value.trim();
  if (!said) return mode === 'dark' ? '' : 'Give it a value.';
  if (/[;]|\/\*/.test(said)) return 'Leave out semicolons and comments.';
  const { byPath, resolve, resolveDark } = indexOf(flat);
  const refs = refsOf(said);
  if (refs.includes(path)) return 'A token can’t follow itself.';
  const missing = refs.find((p) => !byPath.has(p));
  if (missing) return `There is no token called ${missing}.`;
  const around = new Set(followersOf(flat, path).map((t) => t.path));
  if (refs.some((p) => around.has(p))) return 'That one follows this one, so they would go around in a circle.';
  if (/[{}]/.test(said.replace(ALIAS_RE, ''))) return 'Put a token’s name in one pair of braces, like {color.text}.';
  const real = mode === 'dark' ? resolveDark(said) : resolve(said);
  if (type === 'color' && !supports('color', real)) return 'That isn’t a color. Try a hex value, like #1f4fd8.';
  if (type === 'dimension' && !supports('width', real) && !supports('letter-spacing', real)) return 'Use a length, like 8px or 0.5rem.';
  if (type === 'duration' && !/^\d*\.?\d+m?s$/.test(real)) return 'Use a time, like 200ms.';
  if (type === 'cubicBezier' && !supports('transition-timing-function', real)) return 'Use a curve, like cubic-bezier(0.2, 0, 0, 1).';
  if (type === 'shadow' && !supports('box-shadow', real)) return 'That isn’t a shadow. Try 0 2px 8px #00000033.';
  if (type === 'fontWeight' && !supports('font-weight', real)) return 'Use a weight from 1 to 1000, like 600.';
  if (type === 'fontFamily' && !supports('font-family', real)) return 'Use font names with commas between them.';
  return '';
}

export const isOwn = (path: string) => !roleOf(path);
