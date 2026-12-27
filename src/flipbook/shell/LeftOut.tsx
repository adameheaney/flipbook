import { useState } from 'react';
import { Plus } from '../icons';
import { addedText, leftOutGroups, pickLine, type LeftOut as Item, type LeftOutGroup, type Linked } from '../item/linked';
import { useDoing } from '../item/useDoing';
import { Button } from '../ui';
import { useTools } from './context';
import { Group, None } from './ListParts';
import { spoken } from './places';

export function LeftOut({ linked, again, find }: { linked: Linked | null; again: () => Promise<void>; find: string }) {
  const { api, live } = useTools();
  const { busy, doing, back, undoStep } = useDoing(again);
  const [open, setOpen] = useState(false);
  const [folds, setFolds] = useState<Record<string, boolean>>({});
  const toggled = (title: string, on: boolean) => setFolds((was) => ({ ...was, [title]: on }));
  const all = linked?.ready ? linked.leftOut : [];
  const finding = Boolean(find.trim());
  const groups = leftOutGroups(all, find);
  if (!groups.length) return null;
  const line = finding ? '' : pickLine(linked);
  if (line) {
    return (
      <div className="fb-left-out">
        <h3>Left out <span>{all.length}</span></h3>
        <None>{line}</None>
      </div>
    );
  }
  const shown = open || finding;
  const add = (item: Item) =>
    doing(item.id, async () => {
      const { step, unstyled } = await api.post<{ step?: string; unstyled?: boolean }>('library/add', { id: item.id });
      await live.retry();
      await again();
      back(addedText(spoken(item.name), unstyled), undoStep(step));
    });
  const rows = (items: Item[]) =>
    items.map((c) => (
      <div key={c.id} className="fb-left-row">
        <span className="fb-row-text">
          <b>{spoken(c.name)}</b>
          <small title={c.file}>{c.fresh ? 'New, ' : ''}{c.file.split('/').slice(-2).join('/')}</small>
        </span>
        <Button icon={Plus} busy={busy === c.id} aria-label={`Add ${spoken(c.name)}`} onClick={() => void add(c)}>Add</Button>
      </div>
    ));
  const fold = ({ title, items, fresh, open: start }: LeftOutGroup) => {
    const on = finding || (folds[title] ?? start);
    return (
      <details key={title} open={on} onToggle={(e) => !finding && toggled(title, e.currentTarget.open)}>
        <summary>{title} <span>{items.length}{fresh > 0 && `, ${fresh} new`}</span></summary>
        {on && <Group>{rows(items)}</Group>}
      </details>
    );
  };
  return (
    <details className="fb-left-out" open={shown} onToggle={(e) => !finding && setOpen(e.currentTarget.open)}>
      <summary>Left out <span>{groups.reduce((n, g) => n + g.items.length, 0)}</span></summary>
      {shown && groups.map((g) => (g.title ? fold(g) : <Group key="all">{rows(g.items)}</Group>))}
    </details>
  );
}
