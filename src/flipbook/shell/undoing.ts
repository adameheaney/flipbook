import { renamedTo } from '../../names.ts';
import type { Toasts } from '../ui/toasts';
import { spoken } from './places.ts';

export type HistoryNow = { canUndo: boolean; canRedo: boolean; undoId: string; undoLabel: string; redoLabel: string };
type Way = 'undo' | 'redo';
type Env = {
  get: <T>(path: string) => Promise<T>;
  post: <T>(path: string, body: unknown) => Promise<T>;
  toasts: Toasts;
  names: () => string[];
  refresh: () => Promise<unknown>;
  renamed: (from: string, to: string) => void;
};

export const inWords = (label: string, names: string[]) =>
  label.replace(/\bvariant ([1-6]?[A-H])\b/g, 'option $1').replace(/[A-Z][A-Za-z0-9]*/g, (word) => (names.includes(word) ? spoken(word) : word));

export const undoSaid = (e: unknown) => (e instanceof TypeError ? 'Flipbook didn’t answer, so that may not have happened.' : (e instanceof Error ? e.message : String(e)).replace(/ Use Undo at the top.*$/, ' So this can’t be undone from here any more.'));

export function createUndoing({ get, post, toasts, names, refresh, renamed }: Env) {
  const first = new Set<() => Promise<boolean>>();
  let working = false;

  async function step(way: Way) {
    if ((await Promise.all([...first].map((fn) => fn()))).includes(false)) return;
    const now = await get<HistoryNow>('history');
    if (!(way === 'undo' ? now.canUndo : now.canRedo)) return toasts.show({ text: `There is nothing to ${way}` });
    const before = names();
    const words = (label: string) => `${way === 'undo' ? 'Undid' : 'Redid'}: ${inWords(label, [...before, ...names()])}`;
    const up = toasts.get()?.action;
    if (way === 'undo' && up?.step && up.step === now.undoId) {
      toasts.close();
      if (await up.run()) toasts.show({ text: words(now.undoLabel), action: { label: 'Redo', run: () => go('redo') } });
      return;
    }
    const { did } = await post<{ did: string }>(`history/${way}`, way === 'undo' ? { step: now.undoId } : {});
    await refresh();
    const moved = renamedTo(did, way);
    if (moved) renamed(moved.from, moved.to);
    toasts.show({ text: words(did), action: way === 'undo' ? { label: 'Redo', run: () => go('redo') } : { label: 'Undo', run: () => go('undo') } });
  }

  async function go(way: Way): Promise<void> {
    if (working) return;
    working = true;
    try {
      await step(way);
    } catch (e) {
      toasts.show({ text: undoSaid(e), bad: true });
    } finally {
      working = false;
    }
  }

  return {
    undo: () => go('undo'),
    redo: () => go('redo'),
    now: () => get<HistoryNow>('history'),
    before(fn: () => Promise<boolean>) {
      first.add(fn);
      return () => {
        first.delete(fn);
      };
    },
  };
}
export type Undoing = ReturnType<typeof createUndoing>;
