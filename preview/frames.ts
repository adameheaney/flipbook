import { nextFrameName, type Design } from '../src/designs/client';
import { FRAME_ALLOW, FRAME_SANDBOX, frameUrl } from '../src/designs/address';
import type { Settled } from '../src/designs/wire';

const SETTLE_MOST_MS = 90_000;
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
