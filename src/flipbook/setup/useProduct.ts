import { useRef, useState } from 'react';
import { writeOver } from '../direction/writeOver';
import { useLive, useTools } from '../shell/context';
import { undoSaid } from '../shell/undoing';
import { readSaid } from '../ui/failed';
import type { Listing } from './folders';
import { introOf, withIntro, type Intro } from './product';
import { useBegin, useSpaces } from './useSetup';

export function useProduct(making: boolean) {
  const tools = useTools();
  const { api, setup } = tools;
  const { make } = useSpaces();
  const { project, workspace } = useLive();
  const begin = useBegin();
  const kept = making ? { name: '', words: '' } : introOf(project!.product);
  const [typed, setTyped] = useState<Partial<Intro>>(() => ({ ...(begin.name && { name: begin.name }), ...(begin.words && { words: begin.words }) }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const system = making ? begin.system : '';
  const parent = begin.parent || workspace!.newIn || '';
  const name = typed.name ?? kept.name;
  const words = typed.words ?? kept.words;

  const send = async (): Promise<string> => {
    if (making) {
      if (!name.trim()) return 'Give it a name first. You can change it later.';
      return make(parent, name, words, system);
    }
    if (name === kept.name && words === kept.words) return '';
    if (kept.name && !name.trim()) return 'It needs a name. You can change it later.';
    const sent = typed;
    await writeOver(tools, 'product', 'product', (now) => withIntro(now, { ...introOf(now), ...sent }));
    setTyped((t) => (t === sent ? {} : t));
    if (setup.get().name === (sent.name ?? '') && setup.get().words === (sent.words ?? '')) setup.set({ name: '', words: '' });
    return '';
  };
  return {
    name,
    words,
    parent,
    system,
    error,
    busy,
    any: Boolean(name.trim() || words.trim()),
    kept: Boolean(kept.name || kept.words),
    set(more: Partial<Intro>) {
      setTyped((t) => ({ ...t, ...more }));
      setup.set(more);
      setError('');
    },
    startFrom(id: string) {
      setup.set({ system: id });
      setError('');
    },
    async place(path: string) {
      try {
        const { path: at } = await api.get<Listing>(`folders?path=${encodeURIComponent(path)}`);
        setup.set({ parent: at });
        setError('');
        return '';
      } catch (e) {
        return readSaid(e);
      }
    },
    async save() {
      if (working.current) return false;
      working.current = true;
      setBusy(true);
      const problem = await send().catch(undoSaid);
      working.current = false;
      setBusy(false);
      setError(problem);
      return !problem && !making;
    },
  };
}
export type Product = ReturnType<typeof useProduct>;
