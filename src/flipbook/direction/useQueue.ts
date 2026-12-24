import { useRef, useState } from 'react';
import { useTools } from '../shell/context';
import { failed } from '../ui/failed';

export function useQueue() {
  const { toasts } = useTools();
  const [waiting, setWaiting] = useState<string[]>([]);
  const line = useRef({ ids: new Set<string>(), last: Promise.resolve() });
  const add = (id: string, act: () => Promise<void>): void => {
    const { ids } = line.current;
    if (ids.has(id)) return;
    ids.add(id);
    setWaiting([...ids]);
    line.current.last = line.current.last.then(act).catch((e) => toasts.show(failed(e, () => add(id, act)))).finally(() => {
      ids.delete(id);
      setWaiting([...ids]);
    });
  };
  return { add, waits: (id: string) => waiting.includes(id) };
}
