import { isSingle, type SingleKeys } from './singleKeys.ts';

export type Shortcut = { keys: string; label: string; stage?: boolean; typing?: boolean; run: () => void };
type Key = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

export function comboOf(e: Key): string {
  const digit = /^Digit(\d)$/.exec(e.code)?.[1];
  const key = digit && e.altKey ? digit : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey && (e.key.length > 1 || e.ctrlKey || e.metaKey) ? 'Shift' : '', key].filter(Boolean).join('+');
}

const TURNS: Record<string, 'undo' | 'redo'> = { 'Ctrl+Z': 'undo', 'Ctrl+Shift+Z': 'redo', 'Ctrl+Y': 'redo' };
export function turnOf(e: Key, text: string | null, saved: string) {
  const turn = TURNS[comboOf(e)];
  return text === null || (text === saved && turn === 'undo') ? turn : undefined;
}

export function pressTurn(el: EventTarget, way: 'undo' | 'redo'): boolean {
  const key = { key: way === 'undo' ? 'z' : 'y', ctrlKey: true, bubbles: true, cancelable: true };
  return !el.dispatchEvent(new KeyboardEvent('keydown', key));
}

const NOT_TYPED = /^(button|checkbox|radio|range|color|file|submit|reset)$/;
export const isTyping = (el: unknown) => {
  const x = el as { tagName?: string; type?: string; isContentEditable?: boolean } | null;
  return Boolean(x?.isContentEditable || /^(TEXTAREA|SELECT)$/.test(x?.tagName ?? '') || (x?.tagName === 'INPUT' && !NOT_TYPED.test(x.type ?? '')));
};
const moves = (e: KeyboardEvent) => (e.target as { type?: string } | null)?.type === 'range' && /^(Arrow|Home|End|Page)/.test(e.key);

export function createShortcuts(covered: () => boolean = () => false, away: () => boolean = () => false, singles?: Pick<SingleKeys, 'get' | 'subscribe'>) {
  const lists: Shortcut[][] = [];
  const listeners = new Set<() => void>();
  let known: Shortcut[] = [];
  const tell = () => {
    known = lists.flat().filter((s) => !singles || singles.get() || !isSingle(s.keys));
    listeners.forEach((fn) => fn());
  };
  singles?.subscribe(tell);
  return {
    get: () => known,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    add(list: Shortcut[]) {
      lists.push(list);
      tell();
      return () => {
        const at = lists.indexOf(list);
        if (at >= 0) lists.splice(at, 1);
        tell();
      };
    },
    press(e: KeyboardEvent): boolean {
      if (e.defaultPrevented || e.isComposing || moves(e) || covered()) return false;
      const combo = comboOf(e);
      const typing = isTyping(e.target);
      const hit = known.findLast((s) => s.keys === combo && (s.typing || !typing) && !(s.stage && away()));
      if (!hit) return false;
      e.preventDefault();
      if (!e.repeat) hit.run();
      return true;
    },
  };
}
export type Shortcuts = ReturnType<typeof createShortcuts>;
