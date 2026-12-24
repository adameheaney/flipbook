import type { Pin } from '../../board';
import { pinnedPick } from '../../board';
import { useDoing } from '../item/useDoing';
import { useTools } from '../shell/context';
import { useKept } from './useKept';
import { useQueue } from './useQueue';

export type PinDraft = { id?: string; title?: string; note?: string; link?: string; image?: string; pick?: string };

export function useBoard({ quiet = false } = {}) {
  const { api, board } = useTools();
  const { data, error } = useKept(board);
  const doer = useDoing(board.load);
  const { back, undoStep } = doer;
  const line = useQueue();
  const pins = data?.pins ?? [];
  const save = async (draft: PinDraft, text: string) => {
    const { step } = await api.put<{ pin: Pin; step?: string }>('board', draft);
    await board.load();
    if (step && !quiet) back(text, undoStep(step), undefined, true);
  };
  const remove = (pin: Pin) =>
    line.add(pin.pick ?? pin.id, async () => {
      const { step } = await api.post<{ step?: string }>('board/remove', { id: pin.id });
      await board.load();
      if (!quiet) back(`Took ${pin.title} off your board`, undoStep(step), undefined, true);
    });
  const toggle = (idea: { id: string; name: string }) => {
    const on = pinnedPick(pins, idea.id);
    return on ? remove(on) : line.add(idea.id, () => save({ pick: idea.id }, `Added ${idea.name} to your board`));
  };
  return { waits: line.waits, again: board.load, data, error, pins, save, remove, toggle, has: (id: string) => Boolean(pinnedPick(pins, id)) };
}
export type BoardTools = ReturnType<typeof useBoard>;
