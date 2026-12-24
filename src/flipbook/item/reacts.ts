import { useSyncExternalStore } from 'react';
import type { Reaction } from '../../../preview/pseudo.ts';

const known = new Map<string, readonly Reaction[]>();
const hearing = new Set<() => void>();

export function setReacts(dir: string, reacts: readonly Reaction[]) {
  if (known.get(dir)?.join() === reacts.join()) return;
  known.set(dir, reacts);
  for (const hear of hearing) hear();
}

const subscribe = (hear: () => void) => {
  hearing.add(hear);
  return () => void hearing.delete(hear);
};
export const useReacts = (dir: string) => useSyncExternalStore(subscribe, () => known.get(dir));
