import { ArrowLeft } from '../icons';
import type { Place } from '../shell/address';
import { useLive } from '../shell/context';
import { go } from '../shell/useAddress';
import { Button, Segments } from '../ui';
import { tabAt, tabsInside } from './inside';
import { useEntered } from './useEntered';

export function InsideBar({ place }: { place: Place }) {
  const { workspace, project } = useLive();
  const { out, busy, leave } = useEntered();
  if (!workspace || !out) return null;
  const tabs = project ? tabsInside(project) : [];
  return (
    <header className="fb-inside-bar" data-ground="panel">
      <Button icon={ArrowLeft} busy={busy === 'leave'} onClick={leave}>Back to {out.name}</Button>
      <div>
        <h1>{workspace.current.name}</h1>
        <p>Saved design system. Changes here change the saved one.</p>
      </div>
      {tabs.length > 0 && <Segments label="What it has" value={tabAt(place)} options={tabs} onChange={(id) => go(tabs.find((t) => t.id === id)!.place)} />}
    </header>
  );
}
