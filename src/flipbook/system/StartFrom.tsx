import { Menu } from '../ui';
import { countsLine } from './saved';
import { useSystems } from './useSystems';

export function StartFrom({ id, onPick }: { id: string; onPick: (id: string) => void }) {
  const systems = (useSystems().data?.systems ?? []).filter((s) => !s.broken);
  const at = systems.find((s) => s.id === id);
  if (!systems.length && !id) return null;
  return (
    <div className="fb-start-from">
      <b>Start from a saved design system (optional)</b>
      <Menu
        label="Start from"
        text={at?.name ?? (id ? 'No longer saved' : 'None, start fresh')}
        ticks
        items={[
          { id: '', label: 'None, start fresh', checked: !id, run: () => onPick('') },
          ...systems.map((s) => ({ id: s.id, label: s.name, sub: countsLine(s), checked: s.id === id, run: () => onPick(s.id) })),
        ]}
      />
      {at && <small>{at.tokens || at.items.length ? 'What it holds comes along, so there is no look to pick.' : 'Its rules come along.'}</small>}
    </div>
  );
}
