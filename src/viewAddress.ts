import { clampHeight, clampWidth, KNOB_ID, KNOB_PREFIX, KNOB_VALUE, MAX_VIEW_VARS, VIEW_PREFIX, viewPath, type ViewAddress } from '../server/viewAddress.js';
import { KINDS, isItemKind, kindOfSection } from './kinds.ts';

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export { VIEW_PREFIX, viewPath, type ViewAddress };

export function unpackVars(text: string | null | undefined): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  let n = 0;
  for (const part of String(text || '').split(';')) {
    const at = part.indexOf(':');
    if (at < 1) continue;
    const id = part.slice(0, at).trim();
    const value = part.slice(at + 1).trim();
    if (!KNOB_ID.test(id) || !KNOB_VALUE.test(value) || `${KNOB_PREFIX}${id}` in out) continue;
    out[`${KNOB_PREFIX}${id}`] = value;
    if (++n >= MAX_VIEW_VARS) break;
  }
  return n ? out : undefined;
}

export function parseViewAddress(pathname: string, search = ''): ViewAddress | null {
  if (!pathname.startsWith(VIEW_PREFIX)) return null;
  const [section, name, sub, runId, variant] = pathname.slice(VIEW_PREFIX.length).split('/').map(decode);
  const kind = kindOfSection(section || '');
  if (!kind || !isItemKind(kind) || !name) return null;
  if (sub && (sub !== 'round' || !runId)) return null;
  const q = new URLSearchParams(search);
  const out: ViewAddress = { kind, name, theme: q.get('theme') === 'dark' ? 'dark' : 'light' };
  if (sub === 'round') {
    out.runId = runId;
    out.variant = (variant || 'a').toLowerCase();
  }
  const width = clampWidth(q.get('width'));
  if (width) out.width = width;
  const height = clampHeight(q.get('height'));
  if (height) out.height = height;
  const state = q.get('state');
  if (state) out.state = state;
  if (q.get('shell') === '0') out.shell = false;
  if (q.get('live') === '0') out.live = false;
  const vars = unpackVars(q.get('tune'));
  if (vars) out.vars = vars;
  return out;
}

export type TokenSetAddress = { runId: string; variant: string; theme: 'light' | 'dark'; width?: number; part?: string; live: boolean };

export function parseTokenSet(pathname: string, search = ''): TokenSetAddress | null {
  if (!pathname.startsWith(VIEW_PREFIX)) return null;
  const [section, sub, runId, variant, more] = pathname.slice(VIEW_PREFIX.length).split('/').map(decode);
  if (section !== 'tokens' || sub !== 'round' || !runId || !variant || more) return null;
  const q = new URLSearchParams(search);
  return { runId, variant: variant.toLowerCase(), theme: q.get('theme') === 'dark' ? 'dark' : 'light', width: clampWidth(q.get('width')), part: q.get('state') || undefined, live: q.get('live') !== '0' };
}

export const viewDir = (a: ViewAddress) => (a.runId ? `runs/${a.runId}/${a.variant || 'a'}` : `${KINDS[a.kind].dir}/${a.name}`);

const PICTURE_PREFIX = `${VIEW_PREFIX}picture/`;
export const picturePath = (file: string, title: string) => `${PICTURE_PREFIX}${encodeURIComponent(file)}${title.trim() ? `?${new URLSearchParams({ title: title.trim() })}` : ''}`;

export function parsePicture(pathname: string, search: string): { file: string; title: string } | null {
  const file = pathname.startsWith(PICTURE_PREFIX) ? decode(pathname.slice(PICTURE_PREFIX.length)) : '';
  if (!file || /[/\\]/.test(file)) return null;
  return { file, title: new URLSearchParams(search).get('title') || file };
}
