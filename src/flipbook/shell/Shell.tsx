import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Toaster } from '../ui';
import { Setup } from '../setup/Setup';
import { useBegin, useFull } from '../setup/useSetup';
import { ROOM_NAMES, addressOf, parsePlace, placeOf, placeOfTarget, toldOf, type Place, type Room } from './address';
import { NARROW, ToolsContext, useLive, useNarrow, useShortcuts, useTools, type Tools } from './context';
import { List, NoList, listsPages } from './Lists';
import { Main } from './Pages';
import { createTrail, kindOfPlace, sameShown, shownAt, spoken, titleOf, type Data, type Shown } from './places';
import { Rail } from './Rail';
import type { Feature } from '../search/features';
import { Search } from '../search/Search';
import { Closed, DocWait, FolderGone, ListWait, Lost, MainWait, Safe, StopBar, UnreadBar } from './States';
import { SyncDialog, useSyncNews } from '../sync/Sync';
import { comesUpItself } from './started';
import { ofProject, placeInside } from '../system/inside';
import { InsideBar } from '../system/InsideBar';
import { TitleBar } from './TitleBar';
import { go, useAddress, useHash } from './useAddress';

const ROOMS: Room[] = ['activity', 'scenes', 'system', 'direction'];

function useAgentNews(full: boolean, looks: boolean) {
  const { live, toasts } = useTools();
  useEffect(
    () =>
      live.onAgent(({ open, started }) => {
        const to = placeOfTarget(open);
        if (to) go(to);
        const begun = started as { name?: unknown; screen?: unknown } | undefined;
        const at = placeOfTarget(begun);
        if (!at) return;
        const { project, runs } = live.get();
        const { place } = parsePlace(window.location.hash);
        if (full ? looks && begun?.screen === 'tokens' : place.round === at.round) return;
        const itself = !full && comesUpItself(place, at, project && { project, runs });
        const name = begun?.screen === 'tokens' ? 'Tokens' : spoken(String(begun?.name));
        toasts.show({ text: `${name}: your agent started a round`, ...(itself ? {} : { action: { label: 'Open', run: () => go(at) } }) });
      }),
    [live, toasts, full, looks],
  );
}

function useBack() {
  const { toasts } = useTools();
  const { stopped, phase } = useLive();
  const was = useRef(false);
  useEffect(() => {
    const down = stopped || phase === 'closed';
    if (was.current && !down && phase === 'ready') toasts.show({ text: 'Flipbook is back' });
    if (down || phase === 'ready') was.current = down;
  }, [stopped, phase, toasts]);
}

function useTold() {
  const { setup, toasts } = useTools();
  const { phase } = useLive();
  const { told, bad } = useBegin();
  useEffect(() => {
    if (phase !== 'ready' || !told) return;
    setup.set({ told: '', bad: false });
    toasts.show({ text: told, bad, stays: true });
  }, [phase, told, bad, setup, toasts]);
}

function Frame() {
  const { toasts, live, teller, undoing, look, doors } = useTools();
  const { phase, project, runs, workspace } = useLive();
  const narrow = useNarrow();
  const [drawer, setDrawer] = useState(false);
  const [wallOn, setWall] = useState(false);
  const wall = useMemo(() => ({ on: wallOn, set: setWall }), [wallOn]);
  const [trail] = useState(createTrail);
  const [seeking, setSeeking] = useState(false);
  const [, setFinds] = useState(0);
  const list = useRef<HTMLElement>(null);
  const main = useRef<HTMLElement>(null);
  const finding = useRef(false);
  const leaving = useRef(false);
  const settling = useRef('');
  const listing = useRef(false);
  const close = useCallback(() => {
    if (list.current?.contains(document.activeElement) && matchMedia(NARROW).matches) leaving.current = true;
    setDrawer(false);
    setWall(false);
  }, []);
  const openList = useCallback(() => setDrawer(true), []);
  const unknown = useCallback((what: string, at: Place) => toasts.show({ text: `There is no page called ${what}. This is ${ROOM_NAMES[at.room]}.` }), [toasts]);
  const asked = useAddress(unknown);
  const inside = Boolean(workspace?.current.saved);
  const place = useMemo(() => (inside ? placeInside(asked, project) : asked), [inside, asked, project]);
  const address = addressOf(place);
  const data = useMemo<Data | null>(() => (project ? { project, runs } : null), [project, runs]);
  const last = useRef<Shown | null>(null);
  const shown = useMemo(() => (last.current = data ? sameShown(last.current, shownAt(place, data)) : null), [place, data]);
  const title = shown ? titleOf(shown) : ROOM_NAMES[place.room];
  const ready = phase === 'ready' && data && shown;
  useBack();
  useSyncNews();

  useEffect(() => {
    if (place === asked || !ready) return;
    if (ofProject(asked)) toasts.show({ text: `${ROOM_NAMES[asked.room]} is not part of a saved design system. Go back to your project to open it.` });
    go(place, { replace: true });
  }, [place, asked, ready, toasts]);
  useEffect(() => {
    trail.note(place);
    if (settling.current === address) settling.current = '';
    else if (!finding.current && !listing.current) close();
    listing.current = false;
  }, [trail, address, narrow, close]);
  const settled = ready && !shown.lost && !shown.empty ? addressOf(shown.place) : '';
  useEffect(() => {
    if (!settled || settled === address) return;
    settling.current = settled;
    go(shown!.place, { replace: true });
  }, [settled, address]);
  useEffect(() => {
    if (!finding.current) return;
    const input = list.current?.querySelector('input');
    if (!input || input.closest('[inert]')) return;
    finding.current = false;
    input.focus();
  });
  useEffect(() => {
    if (!leaving.current || main.current?.inert) return;
    leaving.current = false;
    main.current?.focus();
  });
  const held = useRef<Element | null>(null);
  useEffect(() => {
    const note = (e: FocusEvent) => void (held.current = e.target as Element);
    document.addEventListener('focusin', note);
    return () => document.removeEventListener('focusin', note);
  }, []);
  useEffect(() => {
    const lost = () => Boolean(held.current) && !held.current!.isConnected && document.activeElement === document.body;
    if (!lost()) return;
    requestAnimationFrame(() => requestAnimationFrame(() => lost() && main.current?.focus({ preventScroll: true })));
  });
  useEffect(() => {
    document.title = [title, workspace?.current.name, 'Flipbook'].filter(Boolean).join(' · ');
  }, [title, workspace?.current.name]);
  const told = ready ? JSON.stringify(shown.lost ? null : toldOf(shown.place, shown.run)) : '';
  useEffect(() => {
    if (told) teller.tell(JSON.parse(told));
  }, [teller, told]);
  useEffect(() => {
    const again = () => {
      teller.again();
      const { phase: at, stopped } = live.get();
      if (at !== 'ready' && at !== 'opening') void live.retry();
      else if (stopped) void live.retry();
    };
    const offAgent = live.onAgent(({ open }) => void (open && teller.again()));
    const offConnect = live.onConnect(teller.again);
    window.addEventListener('focus', again);
    return () => {
      offAgent();
      offConnect();
      window.removeEventListener('focus', again);
    };
  }, [teller, live]);

  const doFeature = (feature: Feature) => {
    close();
    if (feature.list) {
      listing.current = addressOf(feature.place) !== address;
      setDrawer(true);
    }
    go(feature.place);
    if (feature.look) look.set(feature.look);
    if (feature.told) toasts.show({ text: feature.told });
    if (feature.door) doors.ask(feature.door);
  };

  const hrefOf = (room: Room) => trail.hrefOf(room, data);
  const alone = place.room === 'saved' || (inside && place.room === 'direction');
  const open = !narrow || drawer;
  const spread = wallOn && open && Boolean(shown && kindOfPlace(shown.place)) && Boolean(ready);
  const keys = useMemo(
    () => [
      ...(inside ? [] : [{ keys: 'Ctrl+K', label: 'Search everything', typing: true, run: () => setSeeking(true) }]),
      { keys: 'Ctrl+Z', label: 'Undo the last change', run: () => void undoing.undo() },
      { keys: 'Ctrl+Shift+Z', label: 'Redo it', run: () => void undoing.redo() },
      { keys: 'Ctrl+Y', label: '', run: () => void undoing.redo() },
      ...(inside ? [] : ROOMS).map((room, i) => ({ keys: `Alt+${i + 1}`, label: `Go to ${ROOM_NAMES[room]}`, run: () => void (window.location.hash = trail.hrefOf(room, live.get().project ? { project: live.get().project!, runs: live.get().runs } : null)) })),
      { keys: '/', label: 'Find a component', run: () => { finding.current = true; setDrawer(true); setFinds((n) => n + 1); if (!list.current?.querySelector('input')) go(placeOf('system')); } },
      ...(inside ? [] : [{ keys: '?', label: 'See every key', run: () => go(placeOf('help', { tab: 'keys' })) }]),
      { keys: 'Escape', label: 'Close what is open', run: close },
    ],
    [trail, live, close, undoing, inside],
  );
  useShortcuts(keys);

  return (
    <>
      <StopBar />
      <UnreadBar off={place.tab === 'tokens' ? ['tokens.json'] : place.tab === 'mood' ? ['board.json'] : []} />
      {inside && <InsideBar place={place} />}
      <SyncDialog key={workspace?.current.root} />
      {seeking && <Search shown={ready ? shown : null} onFeature={doFeature} onClose={() => setSeeking(false)} />}
      <div className="fb-win" data-drawer={(narrow && drawer) || undefined} data-wall={spread || undefined} data-alone={alone || undefined} data-inside={inside || undefined}>
        {!spread && <button type="button" className="fb-skip" onClick={() => { close(); main.current?.focus(); }}>Skip to the page</button>}
        {!inside && <Rail room={place.room} hrefOf={hrefOf} onSame={() => (shown?.lost ? go(placeOf(place.room, { tab: place.tab })) : setDrawer(narrow && !drawer))} onSearch={() => setSeeking(true)} />}
        {!alone && (
          <section ref={list} aria-label={`${ROOM_NAMES[place.room]} list`} className="fb-list" data-ground="panel" inert={!open} key={place.room} onKeyDown={(e) => { if (e.key === 'Escape' && narrow && !e.defaultPrevented && !list.current?.querySelector(':popover-open')) close(); }}>
            <Safe name="The list" at={address}>
              {ready ? <List shown={shown} data={data} wall={wall} /> : phase === 'opening' ? <ListWait title={ROOM_NAMES[place.room]} rows={listsPages(place.room)} small={place.room === 'system'} /> : <NoList room={place.room} line={phase === 'gone' ? 'Your designs show up again once the folder is found.' : 'Your designs show up here once they can be read.'} />}
            </Safe>
          </section>
        )}
        <main ref={main} tabIndex={-1} aria-label={title} className="fb-main" inert={spread} data-ground="gray" onPointerDown={() => drawer && close()}>
          <Safe at={address} name={title}>
            {ready ? <Main key={`${place.room}/${place.tab}/${shown.place.flow || shown.place.item}`} shown={shown} onList={narrow ? openList : undefined} /> : phase === 'gone' ? <FolderGone key={workspace?.missing?.path ?? workspace?.current.path} /> : phase === 'lost' ? <Lost /> : listsPages(place.room) ? <DocWait /> : <MainWait />}
          </Safe>
        </main>
      </div>
    </>
  );
}

export function Shell({ tools }: { tools: Tools }) {
  return (
    <ToolsContext value={tools}>
      <div className="fb-shell">
        <Safe name="Flipbook">
          <Body />
        </Safe>
        <Toaster toasts={tools.toasts} />
      </div>
    </ToolsContext>
  );
}

function FirstOfAll() {
  const { teller } = useTools();
  useEffect(() => {
    document.title = 'Setup · Flipbook';
    teller.tell({ screen: 'home' });
  }, [teller]);
  return (
    <>
      <StopBar />
      <main className="fb-setup-all">
        <Safe name="Setup">
          <Setup full />
        </Safe>
      </main>
    </>
  );
}

function Body() {
  const { phase, workspace } = useLive();
  const hash = useHash();
  const { path } = useBegin();
  const { place } = parsePlace(hash);
  const full = useFull(workspace) && !workspace?.current.saved && phase === 'ready' && place.room === 'activity' && !place.round;
  useAgentNews(full, path === 'new');
  useTold();
  useEffect(() => {
    if (phase !== 'opening') document.documentElement.dataset.opened = '';
  }, [phase]);
  return (
    <>
      <TitleBar plain={full || phase === 'closed'} />
      {full ? <FirstOfAll /> : phase === 'closed' ? <Closed /> : <Frame />}
    </>
  );
}

