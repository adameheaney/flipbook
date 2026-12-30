import { useDoing } from '../item/useDoing';
import { useSpaces } from '../setup/useSetup';
import { addressOf, placeOf } from '../shell/address';
import { useLive, useTools } from '../shell/context';
import { go } from '../shell/useAddress';
import { wayOut, type System } from './saved';

const FROM = 'flipbook.enteredFrom';

function cameFrom(): string | null | undefined {
  try {
    const kept = sessionStorage.getItem(FROM);
    return kept === null ? undefined : (JSON.parse(kept) as string | null);
  } catch {
    return undefined;
  }
}
function keep(path: string | null) {
  try {
    sessionStorage.setItem(FROM, JSON.stringify(path));
  } catch {
    return;
  }
}

const none = async () => {};

export function useEntered() {
  const { live } = useTools();
  const { workspace } = useLive();
  const spaces = useSpaces();
  const { busy, doing } = useDoing(none);
  const inside = workspace?.current.saved ?? '';
  const out = workspace && inside ? wayOut(workspace, cameFrom()) : null;
  const move = (id: string, path: string | null, to: string) =>
    doing(id, async () => {
      const problem = await live.before(() => spaces.open(path), to);
      if (problem) throw new Error(problem);
    });
  return {
    inside,
    out,
    busy,
    enter(s: System) {
      const place = placeOf('system', { tab: s.items.some((x) => x.kind === 'component') ? 'components' : 'tokens' });
      if (s.open) return go(place);
      if (!inside) keep(workspace?.current.path ?? null);
      void move(`open ${s.id}`, s.path, addressOf(place));
    },
    leave: () => out && void move('leave', out.path, addressOf(placeOf('saved'))),
  };
}
