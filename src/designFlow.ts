import { useCallback, useContext, useState, useSyncExternalStore } from 'react';
import { FlowContext } from './flowMemory.ts';
import type { KeptValue } from './types';

type Change<T> = (next: T | ((was: T) => T)) => void;
type UseFlow = {
  (key: string, start: string): [string, Change<string>];
  (key: string, start: number): [number, Change<number>];
  (key: string, start: boolean): [boolean, Change<boolean>];
  <T extends KeptValue>(key: string, start: T): [T, Change<T>];
};

const alone = () => () => {};

const useFlow = (<T extends KeptValue>(key: string, start: T): [T, Change<T>] => {
  const memory = useContext(FlowContext);
  const [own, setOwn] = useState(start);
  const read = () => memory?.read(key);
  const kept = useSyncExternalStore(memory?.subscribe ?? alone, read, read);
  const change = useCallback<Change<T>>(
    (next) => {
      if (!memory) return setOwn(next);
      const now = memory.read(key);
      const was = (typeof now === typeof start ? now : start) as T;
      memory.keep(key, typeof next === 'function' ? next(was) : next);
    },
    [memory, key, start],
  );
  if (!memory) return [own, change];
  return [(typeof kept === typeof start ? kept : start) as T, change];
}) as UseFlow;

const useGo = (): ((to: string) => void) => {
  const memory = useContext(FlowContext);
  return useCallback((to) => memory?.go(String(to)), [memory]);
};

export { useFlow, useGo };
