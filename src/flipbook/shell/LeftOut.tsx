import { useState } from 'react';
import { Plus } from '../icons';
import { leftOutGroups, type LeftOut as Item, type Linked } from '../item/linked';
import { useDoing } from '../item/useDoing';
import { Button } from '../ui';
import { useTools } from './context';
import { Group } from './ListParts';
import { spoken } from './places';

export function LeftOut({ linked, again, find }: { linked: Linked | null; again: () => Promise<void>; find: string }) {
  const { api, live } = useTools();
  const { busy, doing, back, undoStep } = useDoing(again);
  const [open, setOpen] = useState(false);
  const all = linked?.ready ? linked.leftOut : [];
  const groups = leftOutGroups(all, find);
  if (!groups.length) return null;
  const shown = open || Boolean(find.trim());
  const add = (item: Item) =>
    doing(item.id, async () => {
      const { step } = await api.post<{ step?: string }>('library/add', { id: item.id });
      await live.retry();
      await again();
      back(`${spoken(item.name)} added`, undoStep(step));
    });
  return (
    <details className="fb-left-out" open={shown} onToggle={(e) => !find.trim() && setOpen(e.currentTarget.open)}>
      <summary>Left out <span>{groups.reduce((n, g) => n + g.items.length, 0)}</span></summary>
      {shown &&
        groups.map(({ title, items }) => (
          <Group key={title} title={title} count={title ? items.length : undefined}>
            {items.map((c) => (
              <div key={c.id} className="fb-left-row">
                <span className="fb-row-text">
                  <b>{spoken(c.name)}</b>
                  <small title={c.file}>{c.fresh ? 'New, ' : ''}{c.file.split('/').slice(-2).join('/')}</small>
                </span>
                <Button icon={Plus} busy={busy === c.id} aria-label={`Add ${spoken(c.name)}`} onClick={() => void add(c)}>Add</Button>
              </div>
            ))}
          </Group>
        ))}
    </details>
  );
}
