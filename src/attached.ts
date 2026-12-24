import type { Ref } from './types';
import { isItemKind } from './kinds.ts';

export type Extra = { kind: 'flavor' | 'library' | 'reference' | 'pattern' | 'count'; name: string };
export type Attached = Ref | Extra;

type DirectionKind = 'flavor' | 'library' | 'reference' | 'pattern';
export const MAX_DIRECTIONS = 3;

const isRef = (a: Attached): a is Ref => isItemKind(a.kind);
const isDirection = (a: Attached): boolean => a.kind === 'flavor' || a.kind === 'library' || a.kind === 'reference' || a.kind === 'pattern';

export type Split = { inspiration: Ref[]; flavors: string[]; libraries: string[]; references: string[]; patterns: string[]; directions: string[]; count: number };

export function splitAttached(attached: Attached[]): Split {
  const of = (kind: Extra['kind']) => attached.filter((a) => a.kind === kind).map((a) => a.name);
  const directions = attached.filter(isDirection).slice(0, MAX_DIRECTIONS);
  const dir = (kind: DirectionKind) => directions.filter((a) => a.kind === kind).map((a) => a.name);
  const n = Number(of('count')[0]) || 0;
  return { inspiration: attached.filter(isRef), flavors: dir('flavor'), libraries: dir('library'), references: dir('reference'), patterns: dir('pattern'), directions: directions.map((a) => a.name), count: n >= 1 && n <= 4 ? n : 0 };
}

export type ExtraNames = { flavor: (id: string) => string; library: (id: string) => string; reference: (id: string) => string; pattern: (id: string) => string };

