import type { PackedDesigns } from '../preview/packed';
import type { Theme } from '../types';

export type SharedDesign = { dir: string; name: string; tag: string; label: string; idea: string; wide: boolean; vars: Record<string, string> };
export type ShareFile = PackedDesigns & { title: string; designs: SharedDesign[]; at: number; state: string; theme: Theme; width: number };

export const FIT = 0;

export function placeIn(room: { w: number; h: number }, width: number): { w: number; h: number; scale: number } {
  const scale = width > room.w && room.w > 0 ? room.w / width : 1;
  return { w: width || room.w, h: Math.round(room.h / scale), scale };
}

export const stepIn = (at: number, by: number, count: number) => (at + by + count) % count;
