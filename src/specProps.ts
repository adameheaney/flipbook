import { shortHash } from './hash.ts';
import type { PropDef, Spec, StateDef } from './types';

export type Choice = string | number | boolean;
export type PropShape = { kind: 'choice'; options: Choice[] } | { kind: 'boolean' } | { kind: 'number' } | { kind: 'open' };
const OPEN: PropShape = { kind: 'open' };

function unionParts(type: string): string[] | null {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < type.length; i++) {
    const c = type[i];
    if (quote) {
      if (c === quote && type[i - 1] !== '\\') quote = '';
    } else if (c === "'" || c === '"' || c === '`') quote = c;
    else if ('([{<'.includes(c)) depth++;
    else if (')]}>'.includes(c)) depth--;
    else if (c === '|' && depth === 0) {
      parts.push(type.slice(start, i));
      start = i + 1;
    }
  }
  if (quote || depth !== 0) return null;
  parts.push(type.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

export function parsePropType(type: string | undefined, aliases: Record<string, string> = {}, depth = 0): PropShape {
  const parts = unionParts((type || '').trim());
  if (!parts || !parts.length) return OPEN;
  const options: Choice[] = [];
  let number = false;
  for (const part of parts) {
    if (/^(undefined|null|void)$/.test(part)) continue;
    const literal = /^(['"`])(.*)\1$/.exec(part);
    if (literal) options.push(literal[2]);
    else if (/^-?\d+(\.\d+)?$/.test(part)) options.push(Number(part));
    else if (part === 'true' || part === 'false') options.push(part === 'true');
    else if (part === 'boolean') options.push(true, false);
    else if (part === 'number') number = true;
    else if (aliases[part] && depth < 5) {
      const inner = parsePropType(aliases[part], aliases, depth + 1);
      if (inner.kind === 'choice') options.push(...inner.options);
      else if (inner.kind === 'boolean') options.push(true, false);
      else if (inner.kind === 'number') number = true;
      else return OPEN;
    } else return OPEN;
  }
  if (number) return options.length ? OPEN : { kind: 'number' };
  if (!options.length) return OPEN;
  const unique = options.filter((o, i) => options.indexOf(o) === i);
  if (unique.every((o) => typeof o === 'boolean')) return { kind: 'boolean' };
  return { kind: 'choice', options: unique };
}

export function readTsProps(source: string): { aliases: Record<string, string>; members: Record<string, string> } {
  const aliases: Record<string, string> = {};
  for (const m of source.matchAll(/\btype\s+([A-Z]\w*)\s*=\s*([^;=]+);/g)) aliases[m[1]] = m[2].replace(/\s+/g, ' ').trim();
  const members: Record<string, string> = {};
  for (const m of source.matchAll(/^\s*(?:readonly\s+)?([a-zA-Z_]\w*)\??\s*:\s*([^;\n]+);\s*(?:\/\/.*)?$/gm)) if (!(m[1] in members)) members[m[1]] = m[2].trim();
  return { aliases, members };
}

export function propShapes(props: PropDef[] | undefined, source = ''): Record<string, PropShape> {
  const { aliases, members } = readTsProps(source);
  const out: Record<string, PropShape> = {};
  for (const [name, type] of Object.entries(members)) {
    const shape = parsePropType(type, aliases);
    if (shape.kind !== 'open') out[name] = shape;
  }
  for (const p of props || []) if (p && typeof p.name === 'string') out[p.name] = parsePropType(p.type, aliases);
  return out;
}

export function previewKey(spec: Pick<Spec, 'examples' | 'states'>): string {
  const drawn = (spec.examples || []).map(({ when: _w, notFor: _n, wording: _o, ...rest }) => rest);
  return shortHash(JSON.stringify([drawn, spec.states || []]));
}

export function parseDefault(text: string | undefined): unknown {
  const t = (text ?? '').trim();
  if (!t || t === 'undefined' || t === 'null') return undefined;
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  const quoted = /^(['"`])(.*)\1$/s.exec(t);
  return quoted ? quoted[2] : undefined;
}

export type PropRow = { name: string; type: string; description?: string; shape: PropShape; editable: boolean; fallback: unknown };

function typedAsText(type: string, shape: PropShape): boolean {
  if (shape.kind !== 'open') return true;
  const t = type.trim();
  if (!t) return true;
  if (t.includes('=>') || /^\(/.test(t) || /^(Function)\b/.test(t)) return false;
  if (/\bReact(Element|\.ReactElement|\.JSX)|JSX\.Element|\b(Ref|RefObject|ForwardedRef|MutableRefObject|RefCallback)\b|\bComponentType\b|\bElementType\b|\bLucideIcon\b/.test(t)) return false;
  if (t.includes('{') || /\[\]/.test(t) || /\b(Array|Record|Map|Set)</.test(t)) return false;
  return true;
}

export function propRows(defs: PropDef[] | undefined, shapes: Record<string, PropShape>): PropRow[] {
  const rows: PropRow[] = [];
  const seen = new Set<string>();
  for (const d of defs || []) {
    if (!d || typeof d.name !== 'string' || seen.has(d.name)) continue;
    seen.add(d.name);
    const shape = shapes[d.name] || parsePropType(d.type);
    const type = d.type || '';
    rows.push({ name: d.name, type, description: d.description, shape, editable: typedAsText(type, shape) && !(/^on[A-Z]/.test(d.name) && shape.kind === 'open' && /=>|\(/.test(type)), fallback: parseDefault(d.default) });
  }
  for (const [name, shape] of Object.entries(shapes)) {
    if (seen.has(name)) continue;
    seen.add(name);
    rows.push({ name, type: '', shape, editable: !/^on[A-Z]/.test(name), fallback: undefined });
  }
  return rows;
}

export type ForceOption = { id: string; label: string; pseudo?: string; focus?: string; props?: Record<string, unknown>; generic?: boolean };

const GENERIC: ForceOption[] = [
  { id: 'hover', label: 'Hover', pseudo: 'hover', generic: true },
  { id: 'focus-visible', label: 'Focus', pseudo: 'focus-visible', generic: true },
  { id: 'active', label: 'Mouse down', pseudo: 'active', generic: true },
];

export function forceOptions(states: StateDef[]): ForceOption[] {
  const out: ForceOption[] = GENERIC.map((g) => ({ ...g }));
  const taken = new Set(out.map((o) => o.id));
  (states || []).forEach((s, i) => {
    if (i === 0 || !s || !s.id || taken.has(s.id)) return;
    const props = s.via?.props && Object.keys(s.via.props).length ? s.via.props : undefined;
    const focus = s.via?.focus || undefined;
    if (!props && !focus && (!s.via?.pseudo || GENERIC.some((g) => g.pseudo === s.via?.pseudo))) return;
    taken.add(s.id);
    out.push({ id: s.id, label: s.label || s.id, ...(s.via?.pseudo ? { pseudo: s.via.pseudo } : {}), ...(focus ? { focus } : {}), ...(props ? { props } : {}) });
  });
  const plainProps = out.filter((o) => o.props && !o.pseudo && !o.focus);
  return out.filter((o) => !(o.props && o.pseudo && GENERIC.some((g) => g.pseudo === o.pseudo) && !o.focus && plainProps.some((p) => sameProps(p.props!, o.props!))));
}

export const sameValue = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
};
const sameProps = (a: Record<string, unknown>, b: Record<string, unknown>) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => sameValue(a[k], b[k]));

export function followCall(handler: string, args: unknown[], props: string[]): { prop: string; value: unknown } | null {
  const value = args[0];
  if (value !== undefined && value !== null && typeof value === 'object') return null;
  if (typeof value === 'function') return null;
  const named = /^on([A-Z]\w*)Change$/.exec(handler);
  const prop = named ? named[1][0].toLowerCase() + named[1].slice(1) : handler === 'onChange' ? 'value' : '';
  return prop && props.includes(prop) ? { prop, value } : null;
}

export const handlerProps = (rows: PropRow[]): string[] => rows.filter((r) => /^on(?:[A-Z]\w*)?Change$/.test(r.name) && /=>|^\(|Function/.test(r.type)).map((r) => r.name);

export function forceLayers(options: ForceOption[], on: string[]): { props: Record<string, unknown>; pseudo: string[]; focus?: string } {
  const props: Record<string, unknown> = {};
  const pseudo: string[] = [];
  let focus: string | undefined;
  for (const o of options) {
    if (!on.includes(o.id)) continue;
    Object.assign(props, o.props);
    if (o.pseudo && !pseudo.includes(o.pseudo)) pseudo.push(o.pseudo);
    if (o.focus) focus = o.focus;
  }
  if (focus && !pseudo.some((p) => p.startsWith('focus'))) pseudo.push('focus-visible');
  return { props, pseudo, ...(focus ? { focus } : {}) };
}
