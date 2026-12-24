import { useEffect, useSyncExternalStore } from 'react';
import type { KeptStore } from '../shell/kept';

export function useKept<T>(store: KeptStore<T>) {
  const now = useSyncExternalStore(store.subscribe, store.get);
  useEffect(() => void store.load(), [store]);
  return now;
}
