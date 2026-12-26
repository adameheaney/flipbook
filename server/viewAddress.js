import { KINDS } from './kinds.js';

export const VIEW_PREFIX = '/view/';

let origin = '';

export function setViewOrigin(url) {
  origin = String(url || '').replace(/\/$/, '');
}

export const viewOrigin = () => origin;

export const MIN_VIEW_WIDTH = 200;
export const MAX_VIEW_WIDTH = 3000;

export const MIN_VIEW_HEIGHT = 200;
export const MAX_VIEW_HEIGHT = 4000;

const clampTo = (min, max) => (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, n)) : undefined;
};
export const clampWidth = clampTo(MIN_VIEW_WIDTH, MAX_VIEW_WIDTH);
export const clampHeight = clampTo(MIN_VIEW_HEIGHT, MAX_VIEW_HEIGHT);

export const KNOB_PREFIX = '--knob-';
export const MAX_VIEW_VARS = 24;
export const KNOB_ID = /^[\w-]{1,40}$/;
export const KNOB_VALUE = /^(?!.*(?:\/\*|\*\/))[^;{}<>\\\n\r'"`]{1,64}$/;

export function packVars(vars) {
  if (!vars || typeof vars !== 'object') return '';
  const out = [];
  for (const name of Object.keys(vars).sort()) {
    const id = name.startsWith(KNOB_PREFIX) ? name.slice(KNOB_PREFIX.length) : '';
    const value = String(vars[name] ?? '').trim();
    if (!KNOB_ID.test(id) || !KNOB_VALUE.test(value)) continue;
    out.push(`${id}:${value}`);
    if (out.length >= MAX_VIEW_VARS) break;
  }
  return out.join(';');
}

const enc = encodeURIComponent;

export function viewPath(a) {
  const base = a.kind === 'tokens' ? `${VIEW_PREFIX}tokens` : `${VIEW_PREFIX}${KINDS[a.kind].section}/${enc(a.name)}`;
  const path = a.runId ? `${base}/round/${enc(a.runId)}/${enc(String(a.variant || 'a').toLowerCase())}` : base;
  const q = new URLSearchParams();
  if (a.theme === 'dark') q.set('theme', 'dark');
  const width = clampWidth(a.width);
  if (width) q.set('width', String(width));
  const height = clampHeight(a.height);
  if (height) q.set('height', String(height));
  if (a.state) q.set('state', a.state);
  if (a.shell === false) q.set('shell', '0');
  if (a.live === false) q.set('live', '0');
  if (a.dir) q.set('dir', a.dir);
  const tune = packVars(a.vars);
  if (tune) q.set('tune', tune);
  const query = q.toString();
  return query ? `${path}?${query}` : path;
}
