import { flowPath, pageAt } from '../../../server/flowPath.js';
import type { FlowPage, KeptValue } from '../../types';

export type Kept = Record<string, KeptValue>;
export type Step = { n: number; path: string; at: string; remembers: Kept };
export type Word = { missing: string } | { outside: string } | null;
export type Walking = { trail: Step[]; next: number; word: Word };

export const stepOf = (w: Walking) => w.trail[w.trail.length - 1];

export const startWalk = (path: string, remembers: Kept, n = 1): Walking => ({ trail: [{ n, path, at: path, remembers }], next: n + 1, word: null });

export function openPage(w: Walking, path: string, remembers: Kept, at = path): Walking {
  return { trail: [...w.trail, { n: w.next, path, at, remembers }], next: w.next + 1, word: null };
}

export function leadTo(w: Walking, pages: FlowPage[], to: string, remembers: Kept): Walking {
  const here = stepOf(w);
  const at = flowPath(to, here.at);
  if (at === null) return { ...w, word: { outside: to } };
  const page = pageAt(pages, at);
  if (!page) return { ...w, word: { missing: at } };
  if (at === here.at) return w.word ? { ...w, word: null } : w;
  return openPage(w, page.path, remembers, at);
}

export function stepBack(w: Walking, remembers: Kept): Walking {
  if (w.trail.length < 2) return w;
  const { path, at } = w.trail[w.trail.length - 2];
  return { trail: [...w.trail.slice(0, -2), { n: w.next, path, at, remembers }], next: w.next + 1, word: null };
}
