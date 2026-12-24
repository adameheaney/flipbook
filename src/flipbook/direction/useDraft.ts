import { useSyncExternalStore } from 'react';
import { useTools } from '../shell/context';

export function useDraft<T>(key: string) {
  const { drafts, toasts } = useTools();
  const now = () => drafts.get<T>(key);
  const set = (draft: T | null) => drafts.set(key, draft);
  const bring = (draft: T) => {
    const other = now();
    set(draft);
    if (other) toasts.show({ text: 'What you were writing made way for it', action: { label: 'Undo', run: () => bring(other) } });
  };
  return { draft: useSyncExternalStore(drafts.subscribe, now), now, set, bring };
}
