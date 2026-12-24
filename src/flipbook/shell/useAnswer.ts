import { useEffect, useState } from 'react';
import type { Topic } from '../../liveTopics';
import { useKept } from '../direction/useKept';
import { useTools } from './context';
import { createKept } from './kept';

export function useAnswer<T>(path: string, ...topics: Topic[]) {
  const { api, live } = useTools();
  const [store] = useState(() => createKept(() => api.get<T>(path).catch((e) => Promise.reject(e instanceof TypeError ? new Error('Flipbook didn’t answer.') : e))));
  const now = useKept(store);
  useEffect(() => {
    const again = () => void store.load();
    window.addEventListener('focus', again);
    const off = live.onTopics((changed) => void (topics.some((t) => changed.has(t)) && again()));
    return () => {
      window.removeEventListener('focus', again);
      off();
    };
  }, [store, live, topics.join()]);
  return { ...now, load: store.load };
}
