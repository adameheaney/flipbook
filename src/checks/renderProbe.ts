import type { Measured, ShapeEl } from '../bentoTypes';
import { NOT_RENDERED } from './checkHealth';
import { DEFAULT_DEVICE, DEVICE_WIDTHS } from '../devices';
import { blankIn, clippedIn, contrastIn, designWidths, drawnIn, drawnLines, errorsIn, lookLines, overflowIn, overlapIn, pinnedLefts, shapeIn, smallIn, spillText, squeezedIn, truncationIn, type Spill } from './domChecks';
import { isWide, KINDS, kindOfDirPath } from '../kinds';
import { whileProbing } from '../clipboardGuard';
import { atRest, frames, mount, sleep, STAGE_MS, stopped, sure, takeFrame, waitFor, type ProbeTarget } from './probeFrame';
import { brokenLines, capped, dedupeFindings, inNarrowFrame, longTextMapper, lookKey, ratioText, takeCells, type Finding } from './renderMath';
import { framedRect, moving, rectOf } from '../preview/reachDom';
import { findingKey, plainFinding, ratioLine, sameLook, type Look, type Reading, type Seen, type Theme } from '../tokenShowcase';
import { reduceMotion } from '../preview/stillMotion';
import type { Kind } from '../types';
import { filesUrl } from '../viewScreens';

reduceMotion(window, true);

const NATURAL = { component: 1000, page: DEFAULT_DEVICE };
const NARROW = { component: 300, page: 390 };
const RESIZED_MS = 350;
const THEMED_MS = 160;
const SAMPLE_WAITS = 10;
const LATE_MS = 2000;
const LATE_LOOK_MS = 200;

async function lateContent(blank: () => boolean, signal?: AbortSignal): Promise<void> {
  const until = Date.now() + LATE_MS;
  while (blank() && Date.now() < until && !signal?.aborted) await sleep(LATE_LOOK_MS);
}

const nothing = (seen: Record<string, unknown[]>) => Object.values(seen).every((list) => !list.length);

async function readJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', signal });
  const data = await res.json().catch(() => ({ error: `Request failed (${res.status})` }));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

export async function probeSample(signal?: AbortSignal): Promise<boolean> {
  const taken = await takeFrame(NATURAL.component, signal);
  if (!taken) return false;
  const { frame } = taken;
  const drop = () => frame.remove();
  signal?.addEventListener('abort', drop, { once: true });
  try {
    const doc = frame.contentDocument!;
    const box = doc.createElement('div');
    box.className = 'pv-stage';
    box.textContent = 'Sample';
    box.style.cssText = 'inline-size: 120px; block-size: 40px;';
    setTimeout(() => doc.body?.appendChild(box), 50);
    await waitFor(() => Boolean(doc.querySelector('.pv-stage')), doc, STAGE_MS, signal);
    await frames(frame.contentWindow!, 2);
    for (let i = 0; i < SAMPLE_WAITS; i++) await sleep(50);
    return !signal?.aborted && box.getBoundingClientRect().width > 0;
  } finally {
    signal?.removeEventListener('abort', drop);
    frame.remove();
  }
}

export const probeAll = (target: ProbeTarget, signal?: AbortSignal): Promise<{ findings: Finding[]; shape: Record<string, unknown>[]; contentWidths?: Record<string, number>; look?: string }> => whileProbing(() => probeAllNow(target, signal), signal);

async function probeAllNow(target: ProbeTarget, signal?: AbortSignal): Promise<{ findings: Finding[]; shape: Record<string, unknown>[]; contentWidths?: Record<string, number>; look?: string }> {
  const { spec } = await readJson<{ spec: any }>(filesUrl(target.dir, target.name), signal);
  if (!spec) return { findings: [], shape: [] };
  const kind: 'component' | 'page' = isWide(spec.kind) || isWide(kindOfDirPath(target.dir) || '') ? 'page' : 'component';
  const found: Finding[] = [];
  const add = (rule: Finding['rule'], lines: string[], keep: number) => found.push(...capped(lines, keep).map((text) => ({ rule, text })));

  if (signal?.aborted) throw stopped(signal);
  const grid = await mount(target, NATURAL[kind], { mode: 'grid' }, signal);
  if (!grid) return { findings: [{ rule: 'render-error', text: `${NOT_RENDERED}: nothing was drawn within 25 seconds. Open its page to see where it stops` }], shape: [] };
  let shape: Record<string, unknown>[] = [];
  let look: string | undefined;
  const wide = new Map<string, Spill>();
  const narrow = new Map<string, Spill>();
  try {
    const { doc, win, frame } = grid;
    if (target.quick) await lateContent(() => blankIn(doc, win, spec).length > 0, signal);
    const small = kind === 'component';
    const drew = await sure(win, grid.restBy, () => ({ errors: brokenLines(errorsIn(doc), drawnIn(doc, win)), blank: blankIn(doc, win, spec) }), nothing, signal);
    add('render-error', drew.errors, 2);
    add('blank', drew.blank, 2);
    if (spec.link && spec.kind !== 'shell') return { findings: dedupeFindings(found.map(takeCells)), shape: [] };
    const first = await sure(win, grid.restBy, () => ({ over: [...overflowIn(doc, win, small)], covered: overlapIn(doc, win, small), cut: truncationIn(doc, win, true), clipped: clippedIn(doc, win), squeezed: squeezedIn(doc, win) }), nothing, signal);
    shape = shapeIn(doc, win);
    for (const [cell, px] of first.over) wide.set(cell, px);
    const lefts = pinnedLefts(doc, win);
    const inWide = designWidths(doc, win);
    add('truncation', first.cut, 3);
    add('overflow', first.squeezed, 2);
    frame.style.inlineSize = `${NARROW[kind]}px`;
    const restBy = await atRest(doc, win, RESIZED_MS, signal);
    if (signal?.aborted) throw stopped(signal);
    const then = await sure(win, restBy, () => ({ over: [...overflowIn(doc, win, false, lefts)], covered: overlapIn(doc, win, small), cut: truncationIn(doc, win, false), clipped: clippedIn(doc, win), squeezed: squeezedIn(doc, win, inWide) }), nothing, signal);
    for (const [cell, px] of then.over) if (!wide.has(cell)) narrow.set(cell, px);
    add('overlap', [...new Set([...first.covered, ...then.covered])], 3);
    add('truncation', then.cut.filter((t) => !first.cut.includes(t)).map((t) => inNarrowFrame(t, NARROW[kind])), 2);
    add('clipped', [...new Set([...first.clipped, ...then.clipped])], 3);
    add('overflow', then.squeezed.filter((t) => !first.squeezed.includes(t.replace(' in a narrow frame', ''))), 2);
    if (target.look && !errorsIn(doc).length) look = await lookNow(grid, NATURAL[kind], signal);
  } finally {
    grid.remove();
  }
  add('overflow', [...wide].map(([cell, spill]) => spillText(cell, spill, 'its frame')), 3);
  add('overflow', [...narrow].map(([cell, spill]) => `${spillText(cell, spill, `a frame ${NARROW[kind]}px wide`)}: it does not wrap, truncate or shrink (a grid or flex child usually needs min-inline-size: 0, or a grid column minmax(0, 1fr))`), 3);

  const mapProps = kind === 'component' ? longTextMapper(spec) : null;
  if (mapProps) {
    const long = await mount(target, NARROW[kind], { mode: 'grid', mapProps }, signal);
    if (long) {
      try {
        const over = await sure(long.win, long.restBy, () => [...overflowIn(long.doc, long.win)], (seen) => !seen.length, signal);
        const lines = over.filter(([cell]) => !wide.has(cell) && !narrow.has(cell)).map(([cell, spill]) => `With long text, ${spillText(cell, spill, `a frame ${NARROW[kind]}px wide`)}: the text does not wrap or truncate`);
        add('overflow', lines, 2);
      } finally {
        long.remove();
      }
    }
  }

  if (signal?.aborted) throw stopped(signal);
  const contentWidths = spec.kind === 'shell' ? await contentWidthsOf(target, signal) : undefined;
  if (signal?.aborted) throw stopped(signal);
  return { findings: dedupeFindings(found.map(takeCells)), shape, ...(contentWidths ? { contentWidths } : {}), ...(look ? { look } : {}) };
}

export async function measureDesign(target: ProbeTarget, view: string, signal?: AbortSignal): Promise<Measured | null> {
  const host = await mount(target, NATURAL.component, { mode: 'single', state: view }, signal);
  if (!host) return null;
  try {
    const { doc, win } = host;
    const stage = doc.querySelector('.pv-single > .pv-stage');
    if (!stage || doc.querySelector('.pv-error')) return null;
    const all = framedRect(stage, win) || rectOf(stage);
    const r1 = (n: number) => Math.max(0, Math.round(n * 10) / 10);
    return { width: r1(all.right - all.left), height: r1(all.bottom - all.top), shape: shapeIn(doc, win) as ShapeEl[] };
  } finally {
    host.remove();
  }
}

async function contentWidthsOf(target: ProbeTarget, signal?: AbortSignal): Promise<Record<string, number> | null> {
  const out: Record<string, number> = {};
  for (const vp of DEVICE_WIDTHS) {
    const host = await mount(target, vp, { mode: 'single' }, signal);
    if (!host) continue;
    try {
      const slot = host.doc.querySelector('[data-studio-slot]');
      const w = slot ? Math.round(slot.getBoundingClientRect().width) : 0;
      if (w > 0) out[String(vp)] = Math.min(vp, w);
    } finally {
      host.remove();
    }
  }
  return Object.keys(out).length ? out : null;
}

function readShowcase(doc: Document, win: Window, kind: 'component' | 'page', theme: Theme): Reading {
  const stage = doc.querySelector('.pv-single > .pv-stage') || doc.querySelector('.pv-stage');
  const findings: Seen[] = errorsIn(doc).map((text) => ({ rule: 'render-error', key: findingKey('render-error', text), text: plainFinding(text) }));
  if (!stage) return { look: [], findings };
  for (const c of contrastIn(doc, win, kind)) findings.push({ rule: 'contrast', key: `${c.icon ? 'icon' : 'text'} ${c.sample}`, text: ratioLine(c.sample, ratioText(c.ratio), c.need, Boolean(c.icon), c.note), ratio: c.ratio });
  if (theme === 'light') {
    const plain = (rule: string, lines: string[]) => lines.forEach((text) => findings.push({ rule, key: findingKey(rule, text), text: plainFinding(text) }));
    plain('overflow', [...overflowIn(doc, win)].map(([cell, spill]) => spillText(cell, spill, 'its frame')));
    plain('truncation', truncationIn(doc, win, true));
    plain('clipped', clippedIn(doc, win));
    plain('overlap', overlapIn(doc, win));
    plain('small-target', smallIn(doc, win));
  }
  return { look: lookLines(stage, win), findings };
}

const SETTLE_MS = 2000;
const STEADY_READS = 5;

async function lookNow({ doc, win, frame, restBy }: { doc: Document; win: Window; frame: HTMLIFrameElement; restBy: number }, wide: number, signal?: AbortSignal): Promise<string> {
  const stages = () => drawnLines(doc, win);
  const steady = async () => {
    const end = Date.now() + SETTLE_MS;
    while (Date.now() < end && moving(doc)) await sleep(50);
    for (const a of doc.getAnimations().filter((x) => x.effect?.getComputedTiming().endTime === Infinity)) {
      a.pause();
      a.currentTime = 0;
    }
    let last = stages();
    for (let i = 0; i < STEADY_READS; i++) {
      await sleep(80);
      const next = stages();
      if (sameLook(last, next)) return next;
      last = next;
    }
    return last;
  };
  const live = () => {
    if (signal?.aborted) throw stopped(signal);
  };
  await sleep(Math.max(0, restBy - performance.now()));
  const seen = [await steady()];
  live();
  frame.style.inlineSize = `${wide}px`;
  await atRest(doc, win, RESIZED_MS, signal);
  seen.push(await steady());
  live();
  doc.documentElement.dataset.theme = 'dark';
  await atRest(doc, win, THEMED_MS, signal);
  seen.push(await steady());
  live();
  delete doc.documentElement.dataset.theme;
  return lookKey(seen);
}

async function settle(doc: Document, win: Window): Promise<void> {
  const end = Date.now() + SETTLE_MS;
  while (Date.now() < end && moving(doc)) await sleep(50);
  const stage = doc.querySelector('.pv-single > .pv-stage') || doc.querySelector('.pv-stage');
  if (!stage) return;
  let last = lookLines(stage, win);
  for (let i = 0; i < STEADY_READS; i++) {
    await sleep(80);
    const next = lookLines(stage, win);
    if (sameLook(last, next)) return;
    last = next;
  }
}

export async function probeShowcase(entry: { kind: Kind; name: string; view: string }, version: string, looks: Look[], signal?: AbortSignal): Promise<Reading[] | null> {
  const kind: 'component' | 'page' = isWide(entry.kind) ? 'page' : 'component';
  const host = await mount({ dir: `${KINDS[entry.kind].dir}/${entry.name}`, name: entry.name, version }, NATURAL[kind], { mode: 'single', state: entry.view }, signal);
  if (!host) return null;
  try {
    const { doc, win, mounted } = host;
    const out: Reading[] = [];
    for (const look of looks) {
      mounted.setVars(look.vars);
      if (look.theme === 'dark') doc.documentElement.dataset.theme = 'dark';
      else delete doc.documentElement.dataset.theme;
      await sleep(160);
      await settle(doc, win);
      if (signal?.aborted) throw stopped(signal);
      out.push(readShowcase(doc, win, kind, look.theme));
    }
    return out;
  } finally {
    host.remove();
  }
}
