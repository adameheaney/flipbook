import { shortHash } from '../hash.ts';
import type { Rect } from '../preview/rects.ts';

export type Rule = 'overflow' | 'overlap' | 'truncation' | 'clipped' | 'render-error' | 'blank';

export const ALL_BLANK = 'Nothing is drawn in any example or state';
export const ALL_BROKEN = 'It could not render in any example or state';

export const brokenLines = (errors: string[], drawn: number): string[] => (errors.length && !drawn ? [`${ALL_BROKEN}. ${errors[0]}`] : errors);

export type Finding = { rule: Rule; text: string; cells?: string[] };

export const CELL_MARK = '\u2063';
export const markCell = (id: string | null | undefined) => (id ? `${CELL_MARK}${id}${CELL_MARK}` : '');
export const inNarrowFrame = (text: string, px: number) => text.replace(new RegExp(`^In ("[^"]*"(?:${CELL_MARK}[^${CELL_MARK}]+${CELL_MARK})?),`), `In $1 in a frame ${px}px wide,`);
const MARKED = new RegExp(`${CELL_MARK}([^${CELL_MARK}]+)${CELL_MARK}`, 'g');
export function takeCells(f: Finding): Finding {
  const cells = [...new Set([...(f.cells || []), ...Array.from(f.text.matchAll(MARKED), (m) => m[1])])];
  const text = f.text.replace(MARKED, '');
  return cells.length ? { ...f, text, cells } : { rule: f.rule, text };
}

export type RGBA = [number, number, number, number];

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const channel = (text: string) => (text.endsWith('%') ? (parseFloat(text) / 100) * 255 : parseFloat(text));
const unit = (text: string) => (text.endsWith('%') ? parseFloat(text) / 100 : parseFloat(text)) * 255;

export function parseColor(input: string): RGBA | null {
  const text = input.trim().toLowerCase();
  if (text === 'transparent') return [0, 0, 0, 0];
  const hex = /^#([0-9a-f]{3,8})$/.exec(text)?.[1];
  if (hex && [3, 4, 6, 8].includes(hex.length)) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
    const n = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), full.length === 8 ? n(6) / 255 : 1];
  }
  const rgb = /^rgba?\(([^)]+)\)$/.exec(text);
  const srgb = /^color\(srgb\s+([^)]+)\)$/.exec(text);
  const body = rgb?.[1] ?? srgb?.[1];
  if (!body) return null;
  const parts = body.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.some((p) => Number.isNaN(parseFloat(p)))) return null;
  const color = parts.slice(0, 3).map((p) => clamp(srgb ? unit(p) : channel(p), 0, 255));
  const alpha = parts[3] === undefined ? 1 : clamp(parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]), 0, 1);
  return [color[0], color[1], color[2], alpha];
}

export const over = (top: RGBA, under: number[]): [number, number, number] => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])) as [number, number, number];

export function backdropOf(layers: RGBA[], base: number[]): [number, number, number] {
  let out: [number, number, number] = [base[0], base[1], base[2]];
  for (const layer of [...layers].reverse()) out = over(layer, out);
  return out;
}

export function luminance(c: number[]): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}

export function contrastRatio(a: number[], b: number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export const neededRatio = (fontSizePx: number, fontWeight: number) => (fontSizePx >= 24 || (fontSizePx >= 18.66 && fontWeight >= 700) ? 3 : 4.5);

export function textContrast(color: RGBA, opacity: number, layers: RGBA[], base: number[]): number | null {
  const alpha = color[3] * opacity;
  if (alpha < 0.1) return null;
  const bg = backdropOf(layers, base);
  return contrastRatio(over([color[0], color[1], color[2], alpha], bg), bg);
}

const TOLERANCE = 1.5;

export function pastFrame(frame: Rect, box: Rect): number {
  const past = Math.max(box.right - frame.right, frame.left - box.left);
  return past > TOLERANCE ? Math.round(past) : 0;
}

export function frameOf(stage: Rect, viewportWidth: number, margin: number): Rect {
  return { ...stage, right: Math.min(stage.right, Math.max(stage.left + 1, viewportWidth - Math.max(0, margin))) };
}

export function spills(frame: Rect, box: Rect, clips: Rect[]): number {
  const past = pastFrame(frame, box);
  if (!past) return 0;
  return clips.some((c) => pastFrame(frame, c) === 0) ? 0 : past;
}

const LAYER_GAP = 32;
export const layerNear = (layer: Rect, stage: Rect): boolean =>
  layer.left <= stage.right + LAYER_GAP && layer.right >= stage.left - LAYER_GAP && layer.top <= stage.bottom + LAYER_GAP && layer.bottom >= stage.top - LAYER_GAP;

export function layerSpill(layer: Rect, box: Rect, viewportWidth: number): number {
  const reach = Math.max(box.right - layer.left, layer.right - box.left);
  return pastFrame({ ...layer, left: 0, right: viewportWidth }, { ...box, left: 0, right: reach });
}

type Nested<T> = { parentElement: T | null };
type Style = Partial<Record<'position' | 'transform' | 'translate' | 'rotate' | 'scale' | 'perspective' | 'filter' | 'backdropFilter' | 'willChange' | 'contain' | 'transformStyle' | 'contentVisibility', string>>;
const isSet = (value?: string) => Boolean(value) && value !== 'none';
export const placesFixed = (cs: Style): boolean =>
  [cs.transform, cs.translate, cs.rotate, cs.scale, cs.perspective, cs.filter, cs.backdropFilter].some(isSet) || /\b(?:transform|translate|rotate|scale|perspective|filter)\b/.test(cs.willChange ?? '') || /\b(?:layout|paint|strict|content)\b/.test(cs.contain ?? '') || cs.transformStyle === 'preserve-3d' || cs.contentVisibility === 'auto';

export function pinnedPart<T extends Nested<T>>(el: T, stage: T, styleOf: (el: T) => Style, known = new Map<T, T | null>()): T | null {
  const inside = (n: T | null): n is T => n !== null && n !== stage;
  const passed: T[] = [];
  let n: T | null = el;
  while (inside(n) && !known.has(n) && styleOf(n).position !== 'fixed') {
    passed.push(n);
    n = n.parentElement;
  }
  let pinned: T | null = null;
  if (inside(n) && known.has(n)) pinned = known.get(n)!;
  else if (inside(n)) {
    passed.push(n);
    let holder = n.parentElement;
    while (inside(holder) && !placesFixed(styleOf(holder))) holder = holder.parentElement;
    pinned = inside(holder) ? pinnedPart(holder, stage, styleOf, known) : n;
  }
  for (const one of passed) known.set(one, pinned);
  return pinned;
}

export const roomFor = (frame: Rect, pinned: boolean, viewportWidth: number): Rect => (pinned ? { ...frame, left: 0, right: viewportWidth } : frame);

export const offScreen = (box: Rect, viewportWidth: number): boolean => box.right <= 0 || box.left >= viewportWidth;

export const slippedOff = (box: Rect, wideLeft: number | undefined, viewportWidth: number): boolean => wideLeft !== undefined && box.left >= viewportWidth && Math.abs(box.left - wideLeft) <= TOLERANCE;

export function samplePoints(box: Rect): [number, number][] {
  const y = (box.top + box.bottom) / 2;
  const w = box.right - box.left;
  return [
    [box.left + w / 2, y],
    [box.left + w / 4, y],
    [box.right - w / 4, y],
  ];
}

const SCROLLS = new Set(['auto', 'scroll']);

export function scrollCut(box: Rect, { overflowX, overflowY }: { overflowX: string; overflowY: string }): Rect {
  const across = SCROLLS.has(overflowX);
  const down = SCROLLS.has(overflowY);
  return { left: across ? box.left : -Infinity, right: across ? box.right : Infinity, top: down ? box.top : -Infinity, bottom: down ? box.bottom : Infinity };
}

export const isCutOff = (x: number, y: number, clips: Rect[]): boolean => clips.some((c) => x < c.left || x > c.right || y < c.top || y > c.bottom);

export function isCovered(hits: ('self' | 'other' | 'none')[]): boolean {
  return hits[0] === 'other' && hits.filter((h) => h === 'other').length >= 2;
}

export const MIN_SHOWN = 3;
export const SHORT_TEXT = 24;

export function shownChars(rights: number[], limit: number): number {
  let n = 0;
  while (n < rights.length && rights[n] <= limit + 0.5) n++;
  return n;
}

export const cutText = (text: string, shown: number) => `${text.slice(0, Math.max(0, shown)).trimEnd()}…`;

export function hiddenShare(clip: Rect, box: Rect): number {
  const width = box.right - box.left;
  if (width <= 0) return 0;
  const seen = Math.max(0, Math.min(box.right, clip.right) - Math.max(box.left, clip.left));
  return 1 - seen / width;
}

const FILLS_FRAME = 0.7;
const HEADLINE = 24;

export function isSqueezed(width: number, lines: number, fontSize: number, words: number, frame = Infinity): boolean {
  if (fontSize >= HEADLINE && width >= frame * FILLS_FRAME) return false;
  return words >= 5 && lines >= 4 && width < fontSize * 7 && words / lines < 2.2;
}

export function widthOfDesign(roots: number[], stage: number, inWide = 0): number {
  const alone = roots.length === 1 && roots[0] > 0;
  const leftRoom = alone && roots[0] < inWide - 1 && roots[0] < stage * FILLS_FRAME;
  return alone && !leftRoom ? roots[0] : stage;
}

export type Target = { tag: string; display: string; textBeside: boolean; inTrail: boolean; spaced?: boolean };

export function inlineTarget(t: Target): boolean {
  if (t.tag !== 'a') return false;
  return Boolean(t.inTrail && t.spaced) || (t.textBeside && /^inline/.test(t.display));
}

const TARGET = 24;

export function spacedEnough(box: Rect, others: Rect[]): boolean {
  const cx = (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  const r = TARGET / 2;
  return others.every((o) => {
    const small = o.right - o.left < TARGET - 0.5 || o.bottom - o.top < TARGET - 0.5;
    if (small) return Math.hypot((o.left + o.right) / 2 - cx, (o.top + o.bottom) / 2 - cy) >= TARGET;
    const dx = Math.max(o.left - cx, 0, cx - o.right);
    const dy = Math.max(o.top - cy, 0, cy - o.bottom);
    return Math.hypot(dx, dy) >= r;
  });
}

export type Backing = { color: RGBA; image?: boolean };
export type Under = Backing & { depth: number };

export type Layer = { color: RGBA; source: Backing };

export function backgroundTrace(ancestors: Backing[], under: Under[] = []): Layer[] | null {
  const out: Layer[] = [];
  for (let i = 0; i < ancestors.length; i++) {
    for (const layer of [...under.filter((u) => u.depth === i), ancestors[i]]) {
      if (layer.image) return null;
      if (layer.color[3] > 0) out.push({ color: layer.color, source: layer });
      if (layer.color[3] >= 1) return out;
    }
  }
  return out;
}

export const hexOf = (c: number[]) => `#${c.slice(0, 3).map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;

export const NOTE_MAX = 140;
export const FINDING_ROOM = 276;

export function contrastNote(noun: 'text' | 'icon', color: RGBA, opacity: number, back: number[], sources: string[], opaque: boolean): string {
  const alpha = color[3] * opacity;
  const colors = `${noun} ${hexOf(color)}${alpha < 0.995 ? ` at ${Math.round(alpha * 100)}% opacity` : ''} on ${hexOf(back)}`;
  const same = alpha >= 0.995 && hexOf(color) === hexOf(back) ? ', the same color' : '';
  const named = sources.filter((s, i) => s !== sources[i - 1]);
  const from = (list: string[], whole: boolean) => (!list.length ? ' from the page' : ` from ${list.join(' over ')}${whole && opaque ? '' : ' over the page'}`);
  for (const text of [`${colors}${from(named, true)}${same}`, `${colors}${from(named.slice(0, 1), named.length === 1)}${same}`]) if (text.length <= NOTE_MAX) return text;
  return `${colors}${same}`;
}

export function withNote(main: string, note: string, sep = ': ', room = FINDING_ROOM): string {
  const plain = note.replace(/ from .*?(, the same color)?$/, '$1');
  for (const n of [note, plain]) if (n && main.length + sep.length + n.length <= room) return `${main}${sep}${n}`;
  return main;
}

const STATE_ATTRS = ['aria-pressed', 'aria-selected', 'aria-checked', 'aria-current', 'aria-expanded', 'data-state'];
const SELECTOR_MAX = 80;
const rank = (c: string) => (c.includes('__') ? 0 : c.includes('--') ? 1 : 2);

export function selectorOf(tag: string, classes: string[], attr: (name: string) => string | null): string {
  const state = STATE_ATTRS.map((k) => [k, attr(k)] as const).filter(([, v]) => v && v !== 'false' && /^[\w-]{1,20}$/.test(v)).map(([k, v]) => `[${k}="${v}"]`).join('');
  const usable = [...new Set(classes)].filter((c) => c && c.length <= 40 && !/[[:/\]]/.test(c));
  const kept = new Set<string>();
  let size = tag.length + state.length;
  for (const c of [...usable].sort((a, b) => rank(a) - rank(b))) {
    if (kept.size >= 3) break;
    if (size + c.length + 1 > SELECTOR_MAX) continue;
    kept.add(c);
    size += c.length + 1;
  }
  return `${tag.toLowerCase()}${usable.filter((c) => kept.has(c)).map((c) => `.${c}`).join('')}${state}`.slice(0, SELECTOR_MAX);
}

export const controlName = (label: string | null, texts: string[]) => (label || texts.join(' ')).replace(/\s+/g, ' ').trim().slice(0, 30);

export type Source = { tag: string; classes: string[]; attr: (name: string) => string | null; control?: string; holdsMeasured: boolean };

export function sourceLabel(n: Source): string {
  const selector = selectorOf(n.tag, n.classes, n.attr);
  return n.control && !n.holdsMeasured ? `${n.control} (${selector})` : selector;
}

export const DISABLED_NEED = 3;

export const LONG_TEXT = 'Quarterly revenue forecast for the northern region, revised after review';

type SpecLike = {
  kind?: string;
  props?: { name: string; type?: string }[];
  examples?: { id: string; label?: string; props?: Record<string, unknown> }[];
  states?: { id: string; label?: string; via?: { pseudo?: string; props?: Record<string, unknown> } }[];
};

const TEXT_NAME = /^(label|children|title|text|heading|headline|message|description|caption|content|subtitle|body|helper|help|hint|helpText|helperText|error|errorText|name|value|placeholder)$/;
const TEXT_TYPE = /^(string|ReactNode|React\.ReactNode)(\s*\|\s*(undefined|null))*$/;

export function textProps(spec: SpecLike): string[] {
  const typed = new Map((spec.props || []).filter((p) => p && typeof p.name === 'string').map((p) => [p.name, (p.type || '').trim()]));
  const out = new Set<string>();
  for (const [name, type] of typed) if (TEXT_TYPE.test(type) && (TEXT_NAME.test(name) || /label|text|title|message|description/i.test(name))) out.add(name);
  const count = new Map<string, number>();
  const sets = [...(spec.examples || []).map((e) => e?.props), ...(spec.states || []).map((s) => s?.via?.props)];
  for (const props of sets) {
    for (const [name, value] of Object.entries(props || {})) {
      if (typeof value !== 'string' || !TEXT_NAME.test(name)) continue;
      const type = typed.get(name);
      if (type !== undefined && !TEXT_TYPE.test(type)) continue;
      count.set(name, (count.get(name) || 0) + 1);
    }
  }
  return [...new Set([...[...count.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name), ...out])];
}

export function longTextMapper(spec: SpecLike, text = LONG_TEXT): ((props: Record<string, unknown>) => Record<string, unknown>) | null {
  const names = textProps(spec);
  if (!names.length) return null;
  return (props) => {
    const out = { ...props };
    let any = false;
    for (const name of names) {
      if (typeof out[name] !== 'string' || !out[name]) continue;
      out[name] = text;
      any = true;
    }
    if (!any && out[names[0]] === undefined) out[names[0]] = text;
    return out;
  };
}

export function dedupeFindings(list: Finding[], max = 16): Finding[] {
  const seen = new Set<string>();
  const out: Finding[] = [];
  for (const f of list) {
    const key = `${f.rule}\n${f.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out.slice(0, max);
}

export function capped(lines: string[], keep: number): string[] {
  if (lines.length <= keep) return lines;
  return [...lines.slice(0, keep - 1), `${lines[keep - 1]} (and ${lines.length - keep} more like it)`];
}

export const ratioText = (r: number) => (Math.floor(r * 10) / 10).toFixed(1);

type RunLike = { id: string; kind: string; name: string; approved?: string; import?: unknown; variants: { id: string; status: string; checked?: number; checkedTokens?: string; finishedAt?: number; writtenAt?: number; agentWrites?: number; warnings?: { rule: string }[] }[] };
export type CheckJob = { runId: string; variant: string; name: string; kind: string; key: string; tokens: string; writes?: number; at: number; imported?: boolean; landed?: { kind: string; name: string } };

export const MAX_BACKLOG = 12;

export function wantsCheck(run: RunLike, v: RunLike['variants'][number], tokensHash: string): boolean {
  if (v.status !== 'ready') return false;
  if (run.import && run.approved === v.id) return !v.checked;
  if (v.checked && v.checkedTokens === tokensHash) return false;
  return !run.approved;
}

export function pendingChecks(runs: RunLike[], taken: Set<string>, tokensHash: string): CheckJob[] {
  const out: CheckJob[] = [];
  for (const run of runs) {
    if (run.kind === 'tokens') continue;
    for (const v of run.variants) {
      if (!wantsCheck(run, v, tokensHash)) continue;
      const landed = Boolean(run.import) && run.approved === v.id;
      const key = `${run.id}/${v.id}/${v.agentWrites ? `w${v.agentWrites}` : 'new'}${landed ? '/landed' : ''}@${tokensHash}`;
      if (taken.has(key)) continue;
      out.push({ runId: run.id, variant: v.id, name: run.name, kind: run.kind, key, tokens: tokensHash, writes: v.agentWrites || 0, at: v.writtenAt || v.finishedAt || 0, ...(run.import ? { imported: true } : {}), ...(landed ? { landed: { kind: run.kind, name: run.name } } : {}) });
    }
  }
  const newest = out.sort((a, b) => b.at - a.at);
  const design = newest.filter((j) => !j.imported).slice(0, MAX_BACKLOG);
  return newest.filter((j) => j.imported || design.includes(j));
}

export function onlyWith(tokens: string, ...kept: { keys: () => Iterable<string>; delete: (key: string) => boolean }[]) {
  for (const keys of kept) for (const key of [...keys.keys()]) if (!key.endsWith(`@${tokens}`)) keys.delete(key);
}

export type Checked = { findings: Finding[]; shape: Record<string, unknown>[]; contentWidths?: Record<string, number>; look?: string };

export function lookKey(seen: string[][]): string {
  if (seen.some((lines) => !lines.length)) return '';
  const lines = seen.flat();
  return `${lines.length.toString(36)}-${shortHash(lines.join('\n'))}`;
}

export function checksBody(job: CheckJob, found: Checked) {
  return { runId: job.runId, variant: job.variant, writes: job.writes, findings: found.findings, shape: found.shape, contentWidths: found.contentWidths, tokens: job.tokens, ...(job.landed ? { kind: job.landed.kind, name: job.landed.name } : {}) };
}

export const withoutAddress = (line: string, address: string) => (address ? line.replaceAll(address, '') : line).replace(/([?&])v=[^"'()&|\s]*/g, '$1');
