import { createContext } from 'react';
import type { KeptValue } from './types';

export type FlowMemory = {
  read: (key: string) => KeptValue | undefined;
  keep: (key: string, value: KeptValue) => void;
  fill: (values: Record<string, KeptValue>) => void;
  sign: () => string;
  go: (to: string) => void;
  subscribe: (fn: () => void) => () => void;
};

export const KEEP = 'flow:';
const KEY = /^[A-Za-z][\w.-]{0,39}$/;
const LONGEST = 500;
const MOST = 40;
export const isKept = (value: unknown): value is KeptValue => typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value.length <= LONGEST);
export const isKey = (key: unknown): key is string => typeof key === 'string' && KEY.test(key);

export function readKept(name: unknown, value: unknown): [string, KeptValue] | null {
  if (typeof name !== 'string' || !name.startsWith(KEEP)) return null;
  const key = name.slice(KEEP.length);
  return isKey(key) && isKept(value) ? [key, value] : null;
}

export const hasRoom = (values: Record<string, KeptValue>, key: string) => key in values || Object.keys(values).length < MOST;

export function createFlowMemory(start: Record<string, KeptValue>, { kept = () => {}, go = () => {} }: { kept?: (key: string, value: KeptValue) => void; go?: (to: string) => void } = {}): FlowMemory {
  let values = new Map(Object.entries(start));
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((fn) => fn());
  return {
    read: (key) => values.get(key),
    keep(key, value) {
      if (Object.is(values.get(key), value)) return;
      values.set(key, value);
      tell();
      if (isKey(key) && isKept(value)) kept(key, value);
    },
    fill(next) {
      values = new Map(Object.entries(next));
      tell();
    },
    sign: () => JSON.stringify([...values].sort(([a], [b]) => (a < b ? -1 : 1))),
    go,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export const FlowContext = createContext<FlowMemory | null>(null);
