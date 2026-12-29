import { parseAnyColor } from '../../anyColor.ts';
import { toHex } from '../../colorMath.ts';
import type { Token } from '../../types';
import { toMs } from '../../newToken.ts';
import { ROLE_GROUPS, roleOf } from '../../../server/tokenRoles.js';
import { rolesOf } from './perFlat.ts';

export type SheetId = 'color' | 'type' | 'space' | 'motion' | 'other';
type SheetInfo = { id: SheetId; title: string; groups: string[]; first: string };
export const SHEETS: SheetInfo[] = [
  { id: 'color', title: 'Color', groups: ['surfaces', 'text-colors', 'lines', 'accent', 'status'], first: 'color.bg' },
  { id: 'type', title: 'Type', groups: ['fonts', 'text-styles'], first: 'font.family.sans' },
  { id: 'space', title: 'Shape and space', groups: ['shape', 'controls', 'spacing', 'layout'], first: 'control.radius' },
  { id: 'motion', title: 'Motion and depth', groups: ['motion', 'states', 'shadows', 'layers'], first: 'state.hover' },
  { id: 'other', title: 'Other', groups: [], first: '' },
];
export const sheetInfo = (id: string) => SHEETS.find((s) => s.id === id) ?? SHEETS[0];

export const nameOf = (path: string) => path.replaceAll('.', '-');

export function sheetOf(path: string): SheetId {
  const group = roleOf(path)?.group;
  return SHEETS.find((s) => group && s.groups.includes(group))?.id ?? 'other';
}

const SAID: Record<string, string> = { 'color-bg': 'Page', 'control-radius': 'Corner of controls', 'surface-radius': 'Corner of surfaces', 'overlay-radius': 'Corner of overlays' };

export function niceName(path: string): string {
  const name = nameOf(path);
  if (SAID[name]) return SAID[name];
  const said = name
    .replace(/^(color|font-family|motion|shadow|control|layer|state)-(?=.)/, '')
    .replace(/^category-(.*)-bg$/, '$1 fill')
    .replace(/^category-(.*)-fg$/, '$1 text')
    .replaceAll('-', ' ');
  return said ? said[0].toUpperCase() + said.slice(1) : name;
}

export const PALETTE = /^color-([a-z][a-z-]*)-(\d+)$/;
const FAMILIES: { id: string; title: string; is: RegExp; ramp?: RegExp }[] = [
  { id: 'topics', title: 'Topic colors', is: /^color-(category|topic)-/, ramp: /^color-(?:category|topic)-(.+?)(?:-[^-]+)?$/ },
  { id: 'palette', title: 'Palette', is: PALETTE, ramp: PALETTE },
  { id: 'scale-space', title: 'Space steps', is: /^space-/ },
  { id: 'scale-radius', title: 'Corner steps', is: /^radius-/ },
  { id: 'scale-type', title: 'Type steps', is: /^(font|text)-/ },
  { id: 'scale-motion', title: 'Motion steps', is: /^motion-/ },
  { id: 'rest', title: 'Everything else', is: /./ },
];

export type BoardRow = { path: string; use: string; token?: Token };
export type Ramp = { name: string; rows: BoardRow[] };
export type BoardGroup = { id: string; title: string; about: string; rows: BoardRow[]; ramps: Ramp[]; missing: number };

export function boardOf(flat: Token[], sheet: string): BoardGroup[] {
  const { id, groups } = sheetInfo(sheet);
  const roles = rolesOf(flat);
  if (id !== 'other') {
    return groups.map((g) => {
      const group = ROLE_GROUPS.find((x) => x.id === g)!;
      const rows = group.roles.map((r) => {
        const token = roles.get(r.path);
        return { path: token?.path ?? r.path, use: r.use, token };
      });
      return { id: g, title: group.title, about: group.about, rows, ramps: [], missing: rows.filter((r) => !r.token).length };
    });
  }
  const taken = new Set(roles.values());
  const own = new Map<string, BoardRow[]>();
  for (const token of flat) {
    if (taken.has(token)) continue;
    const family = FAMILIES.find((f) => f.is.test(token.name))!.id;
    own.set(family, [...(own.get(family) ?? []), { path: token.path, use: token.description, token }]);
  }
  return FAMILIES.filter((f) => own.has(f.id)).map((f) => {
    const rows = own.get(f.id)!;
    if (!f.ramp) return { id: f.id, title: f.title, about: '', rows, ramps: [], missing: 0 };
    const ramps = new Map<string, BoardRow[]>();
    for (const row of rows) {
      const key = f.ramp.exec(nameOf(row.path))?.[1] ?? row.path;
      ramps.set(key, [...(ramps.get(key) ?? []), row]);
    }
    return { id: f.id, title: f.title, about: '', rows: [], ramps: [...ramps].map(([name, list]) => ({ name: niceName(name), rows: list })), missing: 0 };
  });
}

export const SHOWN = new Set(sheetInfo('color').groups);

export function finderOf(flat: Token[], say: (t: Token) => string): (words: string, keep?: string) => BoardGroup[] {
  const heard = ({ path, use, token }: BoardRow) => `${niceName(path)} ${path} ${nameOf(path)} ${use} ${token ? say(token) : ''}`.toLowerCase();
  const read = () => SHEETS.flatMap((s) => boardOf(flat, s.id)).map((group) => ({ group, rows: [...group.rows, ...group.ramps.flatMap((r) => r.rows)].map((row) => ({ row, heard: heard(row) })) }));
  let all: ReturnType<typeof read> | undefined;
  return (words, keep = '') => {
    const asked = words.trim().toLowerCase();
    return (all ??= read())
      .map(({ group, rows }) => ({ ...group, rows: rows.filter((r) => r.row.path === keep || r.heard.includes(asked)).map((r) => r.row), ramps: [], missing: 0 }))
      .filter((g) => g.rows.length);
  };
}

export function firstToken(flat: Token[], sheet: string): string {
  const { first } = sheetInfo(sheet);
  const rows = boardOf(flat, sheet).flatMap((g) => [...g.rows, ...g.ramps.flatMap((r) => r.rows)]);
  const wanted = first && rows.find((r) => r.token && nameOf(r.path) === nameOf(first));
  return (wanted || rows.find((r) => r.token) || rows[0])?.path ?? '';
}

export type FaceKind = 'color' | 'font' | 'size-text' | 'weight' | 'lines' | 'shadow' | 'corner' | 'time' | 'ease' | 'state' | 'size' | 'num';

export function faceOf(path: string, type: string): FaceKind {
  const name = nameOf(path);
  if (type === 'color') return 'color';
  if (type === 'fontFamily') return 'font';
  if (type === 'fontWeight') return 'weight';
  if (type === 'shadow') return 'shadow';
  if (type === 'duration') return 'time';
  if (type === 'cubicBezier') return 'ease';
  if (/^state-/.test(name)) return 'state';
  if (/^(text|font)-.*line/.test(name)) return 'lines';
  if (/radius/.test(name)) return 'corner';
  if (/^text-.*-size$|font-size/.test(name)) return 'size-text';
  return type === 'dimension' ? 'size' : 'num';
}

export function hexOf(value: string): string {
  const c = parseAnyColor(value);
  if (!c) return '';
  const alpha = Math.round(c[3] * 255);
  return toHex(alpha < 255 ? [...c.slice(0, 3), alpha] : c.slice(0, 3));
}

export function shortValue(type: string, value: string): string {
  if (type === 'color') return hexOf(value) || (value.length > 12 ? 'Mixed' : value);
  if (type === 'fontFamily') return value.split(',')[0].replaceAll(/['"]/g, '').trim().slice(0, 30);
  if (type === 'cubicBezier') return /^cubic-bezier\((.+)\)$/.exec(value.trim())?.[1].trim() ?? value;
  return value.length > 30 ? `${value.slice(0, 29).trimEnd()}…` : value;
}

const BEAT = 1500;
const REST = 800;

export type Swing = { duration: number; stops: { offset: number; at: 0 | 1 }[] };

export function swingOf(value: string): Swing | null {
  const ms = toMs(value);
  if (ms === null || ms < 0) return null;
  const beat = Math.max(BEAT, ms + REST);
  const duration = beat * 2;
  return {
    duration,
    stops: [
      { offset: 0, at: 0 },
      { offset: ms / duration, at: 1 },
      { offset: 0.5, at: 1 },
      { offset: (beat + ms) / duration, at: 0 },
      { offset: 1, at: 0 },
    ],
  };
}

export type Dial = { n: number; unit: string; min: number; max: number; step: number };

export function dialOf(path: string, type: string, value: string, start = value): Dial | null {
  if (['color', 'fontFamily', 'shadow', 'cubicBezier'].includes(type)) return null;
  const read = (v: string) => /^(-?\d*\.?\d+)(px|rem|em|ms|s|%|)$/.exec(v.trim());
  const now = read(value);
  if (!now) return null;
  const n = Number(now[1]);
  const unit = now[2];
  const was = read(start);
  const base = was && was[2] === unit ? Number(was[1]) : n;
  if (unit === 'px' && Math.max(base, n) >= 900) return null;
  if (type === 'fontWeight') return { n, unit, min: 100, max: 900, step: 100 };
  if (/opacity/.test(path) && unit === '') return { n, unit, min: 0, max: 1, step: 0.05 };
  const step = unit === 'ms' ? 20 : unit === 's' ? 0.05 : unit === 'rem' ? 0.0625 : unit === 'em' ? 0.01 : unit === '' ? (Math.abs(base) < 5 ? 0.05 : 1) : 1;
  const room = unit === 'ms' ? 200 : unit === 's' ? 0.5 : unit === 'rem' ? 1 : unit === 'em' ? 0.2 : unit === '' && Math.abs(base) < 5 ? 2 : 12;
  const top = Math.max(base * 2.5, base + room);
  const max = Math.ceil(top / step) * step;
  return { n, unit, min: base < 0 ? -max : 0, max: Number(max.toFixed(4)), step };
}

export function lineIn(error: string, text = ''): string {
  const said = /line (\d+)/.exec(error)?.[1];
  if (said) return `tokens.json, line ${said}`;
  const at = /position (\d+)/.exec(error)?.[1];
  return at && text ? `tokens.json, line ${text.slice(0, Number(at)).split('\n').length}` : 'tokens.json';
}
