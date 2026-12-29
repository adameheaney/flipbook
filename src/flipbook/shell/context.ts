import { createContext, use, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { inDesktop } from './desktop';
import type { ToastAsk, Toasts } from '../ui';
import type { AgentAppStore } from './agentApps';
import type { LookStore } from '../flip/look';
import type { Tunes } from '../item/tunes';
import type { Env, LiveStore } from './live';
import type { Quiet } from './quiet';
import type { Board } from '../../board';
import type { Catalog } from '../../directionCatalog';
import type { RuleCatalog } from '../../ruleCatalog';
import type { AgentsNow } from '../agents/connect';
import type { SetupStore } from '../setup/begin';
import type { StartStore } from './opening';
import type { NewsStore } from './news';
import type { Drafts } from './drafts';
import type { KeptStore } from './kept';
import type { Shortcut, Shortcuts } from './shortcuts';
import type { KeptSwitch } from './keptSwitch';
import type { SingleKeys } from './singleKeys';
import type { Teller } from './teller';
import type { Failures } from '../flip/failures';
import type { Cheer } from './cheer';
import type { Door, Doors } from './doors';
import type { Undoing } from './undoing';
import type { ThemeStore } from './theme';
import type { Systems } from '../system/saved';
import type { SyncStore } from '../sync/syncing';

export type Tools = { live: LiveStore; toasts: Toasts; shortcuts: Shortcuts; singleKeys: SingleKeys; credit: KeptSwitch; theme: ThemeStore; start: StartStore; agentApp: AgentAppStore; news: NewsStore; look: LookStore; tunes: Tunes; teller: Teller; undoing: Undoing; cheer: Cheer; doors: Doors; failures: Failures; quiet: Quiet; drafts: Drafts; board: KeptStore<Board>; ideas: KeptStore<Catalog>; catalog: KeptStore<RuleCatalog>; systems: KeptStore<Systems>; agents: KeptStore<AgentsNow>; setup: SetupStore; sync: SyncStore; api: Pick<Env, 'get' | 'post' | 'put'> };
export const ToolsContext = createContext<Tools | null>(null);

export function useTools(): Tools {
  const tools = use(ToolsContext);
  if (!tools) throw new Error('This has to be inside the Flipbook shell.');
  return tools;
}

export const useLive = () => {
  const { live } = useTools();
  return useSyncExternalStore(live.subscribe, live.get);
};

export function useShortcuts(list: Shortcut[]) {
  const { shortcuts } = useTools();
  useEffect(() => shortcuts.add(list), [shortcuts, list]);
}

const none: Shortcut[] = [];
export function useReloadKey(reload: () => void) {
  const now = useRef(reload);
  now.current = reload;
  const [keys] = useState<Shortcut[]>(() => (inDesktop() ? [{ keys: 'Ctrl+R', label: '', typing: true, run: () => now.current() }] : none));
  useShortcuts(keys);
}

export function useDoor(door: Door, open: () => void) {
  const { doors } = useTools();
  const asked = useSyncExternalStore(doors.subscribe, doors.get);
  useEffect(() => {
    if (doors.take(door)) open();
  }, [doors, door, asked]);
}

export function openPopover(label: string) {
  const button = document.querySelector<HTMLButtonElement>(`button[popovertarget][aria-label="${label}"], button[popovertarget][aria-label^="${label}: "]`);
  button?.focus();
  (button?.popoverTargetElement as HTMLElement | null)?.showPopover();
}

export function useCopy() {
  const { toasts } = useTools();
  return (text: string, told = 'Copied. Paste it in your agent’s chat', action?: ToastAsk['action']) =>
    navigator.clipboard.writeText(text).then(
      () => {
        toasts.show({ text: told, detail: text, action });
        return true;
      },
      () => {
        toasts.show({ text: 'Your browser didn’t allow copying here', bad: true });
        return false;
      },
    );
}

export const NARROW = '(max-width: 1080px)';
export const useNarrow = () =>
  useSyncExternalStore(
    (fn) => {
      const query = matchMedia(NARROW);
      query.addEventListener('change', fn);
      return () => query.removeEventListener('change', fn);
    },
    () => matchMedia(NARROW).matches,
  );
