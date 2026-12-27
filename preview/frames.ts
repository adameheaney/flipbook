import { nextFrameName, type Design } from '../src/designs/client';
import { FRAME_ALLOW, FRAME_SANDBOX, frameUrl } from '../src/designs/address';
import type { Settled } from '../src/designs/wire';
import { cropFrame, frameOn, rebase, startFraming, viewOf, type Extent, type Framing } from '../src/preview/frameFit';
import { dsImports, filesUrl, printOf, type FilesBody } from '../src/viewScreens';

const SETTLE_MOST_MS = 90_000;
const DEPTH = 3;
const NOTHING: Settled = { drawn: false, failure: '', height: 0 };
export const NOT_DRAWN = 'The design did not draw within 25 seconds.';

export function newFrame(title: string): HTMLIFrameElement {
  const el = document.createElement('iframe');
  el.name = nextFrameName();
  el.title = title;
  el.setAttribute('sandbox', FRAME_SANDBOX);
  el.allow = FRAME_ALLOW;
  return el;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const frames = (n: number) =>
  new Promise<void>((r) => {
    const step = () => (n-- <= 0 ? r() : requestAnimationFrame(step));
    step();
  });

export const loaded = (el: HTMLIFrameElement) =>
  new Promise<void>((r) => {
    el.addEventListener('load', () => r(), { once: true });
    el.src = frameUrl();
  });

export async function settle(design: Design | null, going: () => boolean): Promise<Settled> {
  const until = Date.now() + SETTLE_MOST_MS;
  while (design && going() && Date.now() < until) {
    const now = await design.settled().catch(() => null);
    if (now) return now;
    await sleep(1000);
  }
  return NOTHING;
}

type Fit = { grid: boolean; set: (look: { over: Framing['over'] }) => void; grew?: () => void };

export function fitter(frame: HTMLIFrameElement, box: HTMLElement, base: { w: number; h: number }, { grid, set, grew }: Fit) {
  let framing = startFraming(base);
  const place = () => {
    const { crop, float, over } = framing;
    const shown = crop && float ? { ...framing, float: null, crop: { ...crop, top: Math.min(crop.top, float.top), bottom: Math.max(crop.bottom, float.bottom) } } : framing;
    const { y, boxHeight } = cropFrame(framing.base.w, shown);
    frame.style.blockSize = `${viewOf(framing).h}px`;
    if (framing.high) grew?.();
    if (!crop) return;
    frame.style.marginBlockStart = `${y}px`;
    box.style.blockSize = `${boxHeight}px`;
    if ((frame.dataset.over ?? '') !== over) set({ over });
    frame.dataset.over = over;
  };
  delete frame.dataset.over;
  place();
  return (seen: Extent) => {
    framing = frameOn(rebase(framing, { w: seen.view.w, h: base.h }), seen, { grid, fixed: true });
    place();
  };
}

export async function readFiles(url: string): Promise<FilesBody> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const body = await res.json();
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
}

export async function fingerprint(dir: string, name: string): Promise<string> {
  const own = await readFiles(filesUrl(dir, name));
  if (!own) return '';
  const parts: Record<string, string> = { own: printOf(own) };
  const shell = own.shell && typeof own.shell === 'object' ? String((own.shell as { name?: unknown }).name || '') : '';
  const queue: { depth: number; files: unknown }[] = [{ depth: 0, files: own.files }];
  if (shell) {
    const body = await readFiles(`/api/files?kind=shell&name=${encodeURIComponent(shell)}`);
    parts[`shell:${shell}`] = printOf(body);
    queue.push({ depth: 1, files: body?.files });
  }
  const seen = new Set<string>();
  while (queue.length) {
    const next = queue.shift()!;
    if (next.depth >= DEPTH) continue;
    for (const used of dsImports(next.files)) {
      if (seen.has(used)) continue;
      seen.add(used);
      const body = await readFiles(`/api/files?kind=component&name=${encodeURIComponent(used)}`);
      parts[`component:${used}`] = printOf(body);
      queue.push({ depth: next.depth + 1, files: body?.files });
    }
  }
  return JSON.stringify(parts);
}
