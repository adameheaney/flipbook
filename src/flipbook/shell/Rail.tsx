import { useState } from 'react';
import { useAgents } from '../agents/Agents';
import { noAgent, whyAlone } from '../agents/connect';
import { FolderDialog } from '../setup/FolderDialog';
import { useSpaces } from '../setup/useSetup';
import { Bell, CircleHelp, Compass, FolderOpen, Frame, Plug, Plus, Save, Search, Settings, SwatchBook } from '../icons';
import { Dot, Menu, type Icon, type MenuItem } from '../ui';
import { ROOM_NAMES, addressOf, placeOf, type Room } from './address';
import { useLive, useTools } from './context';
import { Flippy } from './Flippy';
import { initialsOf, shortPath, waitingRounds } from './places';
import { go } from './useAddress';

const MAIN: [Room, Icon][] = [['activity', Bell], ['scenes', Frame], ['system', SwatchBook], ['direction', Compass]];
const REST: [Room, Icon][] = [['help', CircleHelp], ['settings', Settings]];

function Spaces() {
  const { live, toasts, setup } = useTools();
  const { workspace } = useLive();
  const spaces = useSpaces();
  const [browsing, setBrowsing] = useState(false);
  if (!workspace) return null;
  const { current, recent } = workspace;
  const open = (path: string | null, name: string) => {
    setup.stay();
    return live.switchTo(path).catch((e: Error) => toasts.show({ text: e instanceof TypeError ? `Couldn’t open ${name}. Flipbook didn’t answer.` : e.message, bad: true }));
  };
  const others = recent.filter((x) => x.path !== current.path);
  const items: MenuItem[] = [
    { id: 'now', label: current.name, sub: current.path ? shortPath(current.path) : 'The sample', face: initialsOf(current.name), checked: true, run: () => {} },
    ...others.map((x) => ({ id: x.path!, label: x.name, sub: x.exists === false ? 'Its folder isn’t there' : shortPath(x.path!), face: initialsOf(x.name), checked: false, disabled: x.exists === false, run: () => open(x.path, x.name) })),
    ...(current.path === null ? [] : [{ id: 'sample', label: 'Sample workspace', sub: 'A small store to look around in', face: initialsOf('Sample workspace'), checked: false, run: () => open(null, 'the sample') }]),
    { id: 'new', label: 'Start something new', icon: Plus, run: () => void spaces.startNew().then(() => go(placeOf('activity'))) },
    { id: 'saved', label: 'Saved design systems', icon: Save, run: () => go(placeOf('saved')) },
    { id: 'more', label: 'Open another folder', icon: FolderOpen, run: () => setBrowsing(true) },
  ];
  return (
    <>
      <Menu label={`${current.name}, switch workspace`} face={<b>{initialsOf(current.name)}</b>} beside title="Workspaces" ticks items={items} />
      <FolderDialog
        open={browsing}
        title="Open a folder"
        line="Flipbook keeps its files in a .flipbook folder inside the one you open. Your agent’s designs run on this computer, so open folders you trust."
        action="Open this folder"
        start={current.path || workspace.newIn || ''}
        onClose={() => setBrowsing(false)}
        onPick={async (path) => {
          const problem = await spaces.open(path);
          if (!problem) setBrowsing(false);
          return problem;
        }}
      />
    </>
  );
}

type RailProps = { room: Room; hrefOf: (room: Room) => string; onSame: () => void; onSearch: () => void };

export function Rail({ room, hrefOf, onSame, onSearch }: RailProps) {
  const { runs, phase } = useLive();
  const agents = useAgents(true, false).data;
  const alone = agents && noAgent(agents) ? whyAlone(agents) : '';
  const waiting = phase === 'ready' ? waitingRounds(runs).length : 0;
  const link = ([id, Face]: [Room, Icon]) => (
    <a
      key={id}
      href={hrefOf(id)}
      aria-current={room === id ? 'page' : undefined}
      onClick={(e) => {
        if (room !== id || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        onSame();
      }}
    >
      <Face aria-hidden />
      {ROOM_NAMES[id]}
      {id === 'activity' && waiting > 0 && <Dot label={`${waiting} waiting`} />}
    </a>
  );
  return (
    <nav className="fb-rail" aria-label="Rooms">
      <Flippy />
      <button type="button" title="Search (Ctrl+K)" aria-haspopup="dialog" onClick={onSearch}>
        <Search aria-hidden />
        Search
      </button>
      {MAIN.map(link)}
      <span />
      {alone && (
        <a className="fb-rail-alone" href={addressOf(placeOf('settings', { tab: 'agent' }))} title={alone} aria-label={`Connect your agent. ${alone}`}>
          <Plug aria-hidden />
          Connect
          <i className="fb-dot" aria-hidden="true" />
        </a>
      )}
      {REST.map(link)}
      <Spaces />
    </nav>
  );
}
