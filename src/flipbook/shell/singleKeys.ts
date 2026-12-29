import { createKeptSwitch } from './keptSwitch.ts';

export const isSingle = (keys: string) => keys.length === 1;

export const createSingleKeys = (store: Pick<Storage, 'getItem' | 'setItem'>) => createKeptSwitch(store, 'flipbook.singleKeys', 'single-key shortcuts');
export type SingleKeys = ReturnType<typeof createSingleKeys>;
