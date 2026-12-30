import { useSyncExternalStore } from 'react';
import { anyConnected } from '../agents/connect';
import { said } from '../item/useDoing';
import { useLive, useTools } from '../shell/context';
import type { Workspace } from '../shell/live';
import { afterStart, usable, type Started } from '../system/saved';
import { useSystems } from '../system/useSystems';
import { firstStart, isMaking, stepOf, type Begin } from './begin';
import { lookSettled, needsLook } from './look';

export const useBegin = () => {
  const { setup } = useTools();
  return useSyncExternalStore(setup.subscribe, setup.get);
};

export function useFull(workspace: Workspace | null) {
  const { setup } = useTools();
  const seen = useSyncExternalStore(setup.subscribe, setup.seen);
  const begin = useBegin();
  const { project, runs } = useLive();
  const over = Boolean(workspace && project && lookSettled(begin, isMaking(begin, workspace), needsLook(project, runs)));
  return Boolean(workspace && ((begin.full && !over) || firstStart(workspace, seen)));
}

export function useStep(given = false) {
  const begin = useBegin();
  const { workspace } = useLive();
  const making = !given && isMaking(begin, workspace!);
  const { data, error } = useSystems();
  const offers = making && usable(data?.systems).length > 0;
  const { id, step } = stepOf(begin, making, offers);
  return { begin, making, offers, id, step, unsure: making && begin.path === 'new' && begin.step > 1 && !data && !error };
}

type Moved = { current: { root: string } } & Started;
const AFRESH: Partial<Begin> = { linking: false, asked: 0, waited: 0, at: '', name: '', words: '', parent: '', system: '', told: '', bad: false };

export function useSpaces() {
  const { api, live, setup, agents } = useTools();
  const move = async (more: Partial<Begin> | null, path: string, body: unknown, after?: (answer: Moved) => Partial<Begin>) => {
    const from = live.get().workspace?.current.root;
    if (more) setup.carry(more);
    else setup.stay();
    let next = more;
    const send = async () => {
      const answer = await api.post<Moved>(path, body);
      if (after) setup.carry((next = after(answer)));
      return answer;
    };
    try {
      const { current } = await (after ? live.before(send) : send());
      if (current.root === from) {
        setup.stay();
        if (next) setup.set(next);
      }
      await live.retry();
      return '';
    } catch (e) {
      if (e instanceof TypeError) return 'Flipbook didn’t answer. Try again in a moment.';
      setup.stay();
      return said(e);
    }
  };
  return {
    open: (path: string | null) => move(null, 'workspace', { path }),
    openApp: (path: string) => move({ ...AFRESH, step: 2, fresh: false }, 'workspace', { path }),
    make: (parent: string, name: string, about: string, system = '') => {
      const onward = { ...AFRESH, step: 3, fresh: false };
      return move(onward, 'workspace/create', { parent, name, about, ...(system && { system }) }, system ? (answer) => afterStart(answer, onward) : undefined);
    },
    startNew: async () => {
      if (!agents.get().data) await agents.load();
      setup.set({ ...AFRESH, full: true, path: 'new', step: anyConnected(agents.get().data) ? 2 : 1, fresh: true });
    },
  };
}
