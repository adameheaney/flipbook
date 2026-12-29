import { stepOf as pageOf, type Kept, type Walking } from '../flowSteps.ts';
import type { PackedDesigns } from '../preview/packed';
import type { Theme } from '../types';

export type SharedDesign = { dir: string; name: string; tag: string; label: string; wide: boolean; vars: Record<string, string> };
export type SharedPage = { path: string; label: string; state: string; design: number };
export type SharedFlow = { pages: SharedPage[]; remembers: Kept };
export type ShareFile = PackedDesigns & { title: string; designs: SharedDesign[]; at: number; state: string; theme: Theme; width: number; credit: boolean; flow?: SharedFlow };

export const FIT = 0;

export function placeIn(room: { w: number; h: number }, width: number): { w: number; h: number; scale: number } {
  const scale = width > room.w && room.w > 0 ? room.w / width : 1;
  return { w: width || room.w, h: Math.round(room.h / scale), scale };
}

const TAKES_ARROWS = 'input, textarea, select, [contenteditable], [role="slider"], [role="tab"], [role="radio"], [role^="menuitem"], [role="option"], [role="listbox"], [role="grid"], [role="treeitem"], video, audio';

export function stepOf(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'defaultPrevented' | 'target'>): number {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return 0;
  if ((e.target as Element | null)?.closest?.(TAKES_ARROWS)) return 0;
  return e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
}

export const pageOn = (walk: Walking, pages: SharedPage[]) => pages.find((p) => p.path === pageOf(walk).path) ?? pages[0];

export function walkSays(walk: Walking, pages: SharedPage[]): string {
  const { word } = walk;
  if (word) return 'missing' in word ? `Nothing is designed for ${word.missing} yet.` : `That link leaves these pages, for ${word.outside}`;
  const page = pageOn(walk, pages);
  return page.design < 0 ? `${page.label} isn’t in this file.` : '';
}

export const shownState = (ids: string[], wanted: string) => (ids.includes(wanted) ? wanted : ids[0]);

export const stepIn = (at: number, by: number, count: number) => (at + by + count) % count;
