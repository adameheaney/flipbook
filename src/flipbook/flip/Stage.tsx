import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { DEVICES, deviceOf } from '../../devices';
import { isWide } from '../../kinds';
import { TokensAtContext } from '../../preview/Preview';
import { shellOf } from '../../shells';
import { useShellHidden } from '../../shellView';
import type { Kind, ScreenSize, Spec } from '../../types';
import { Columns2, Laptop, LayoutGrid, Maximize, Monitor, Moon, PanelRightOpen, Smartphone, Sun, Tablet } from '../icons';
import type { Played } from '../item/play';
import { useLive, useTools } from '../shell/context';
import { darkNote } from '../tokens/contrast';
import { IconButton, Popover, Segments, Switch } from '../ui';
import { NOW, type Ask, type Card } from './cards';
import { Deck } from './Deck';
import { Held, Sheet } from './Design';
import { paperDrawn, papersOf, pickWidth, viewSays, widthIn, type Paper } from './look';

const ICONS = { phone: Smartphone, tablet: Tablet, laptop: Laptop, monitor: Monitor };
const TIGHT = 980;

export function Room({ children, side }: { children: ReactNode; side: (hide: () => void) => ReactNode }) {
  const { look: looks } = useTools();
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  const room = useRef<HTMLDivElement>(null);
  const [tight, setTight] = useState(false);
  const [over, setOver] = useState(false);
  const panel = tight ? over : look.panel;
  const setPanel = (on: boolean) => {
    flushSync(() => (tight ? setOver(on) : looks.set({ panel: on })));
    room.current?.querySelector<HTMLElement>(`[aria-label="${on ? 'Hide' : 'Show'} panel"]`)?.focus();
  };
  useLayoutEffect(() => {
    const sizes = new ResizeObserver(([e]) => setTight(e.contentRect.width <= TIGHT));
    setTight(room.current!.clientWidth <= TIGHT);
    sizes.observe(room.current!);
    return () => sizes.disconnect();
  }, []);
  return (
    <div ref={room} className="fb-room" data-tight={tight || undefined}>
      <div className="fb-stage">{children}</div>
      {panel && side(() => setPanel(false))}
      {(tight || !panel) && (
        <div className="fb-fold" data-ground="panel">
          <IconButton label="Show panel" icon={PanelRightOpen} onClick={() => setPanel(true)} />
        </div>
      )}
    </div>
  );
}

type ViewProps = {
  kind: Kind;
  spec?: Spec;
  size?: ScreenSize;
  board?: boolean;
  one?: boolean;
  setBoard?: (on: boolean) => void;
};

export function ViewMenu({ kind, spec, size, board = false, one = board, setBoard }: ViewProps) {
  const { look: looks } = useTools();
  const { project } = useLive();
  const [shellOff, setShellOff] = useShellHidden();
  const framed = kind === 'page' && spec && shellOf(spec, project?.artifacts ?? []);
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  const part = kind === 'component';
  const width = widthIn(look, kind, size);
  const sizes = [...(part ? [{ id: 0, label: 'Fit', icon: Maximize, note: 'Its own size' }] : []), ...DEVICES.map((d) => ({ id: d.width as number, label: d.name, icon: ICONS[d.id], note: `${d.width} wide` }))];
  const face = board ? LayoutGrid : sizes.find((s) => s.id === width)!.icon;
  return (
    <Popover label="View" {...viewSays({ paper: look.paper, one, board, width })} icon={face} end>
      {(close) => (
        <>
          {setBoard && (
            <div className="fb-view-row">
              <span>Show</span>
              <Segments label="Show" value={board ? 'board' : 'one'} onChange={(v) => {
                close();
                setBoard(v === 'board');
              }} options={[{ id: 'one', label: 'One at a time' }, { id: 'board', label: 'All' }]} />
            </div>
          )}
          <ThemeRow value={paperDrawn(look.paper, one)} set={(paper) => looks.set({ paper })} both={!one} />
          {framed && (
            <div className="fb-view-row">
              <span>App shell</span>
              <Switch label="Show the app shell" on={!shellOff} onChange={(on) => setShellOff(!on)} />
            </div>
          )}
          {!board && (
            <>
              <hr />
              {sizes.map((s) => (
                <button key={s.id} type="button" aria-pressed={s.id === width} onClick={() => looks.set(pickWidth(kind, size, s.id))}>
                  <s.icon aria-hidden />
                  <span>{s.label}</span>
                  <small>{s.note}</small>
                </button>
              ))}
            </>
          )}
        </>
      )}
    </Popover>
  );
}

export function ThemeRow({ value, set, both, ownDark }: { value: Paper; set: (paper: Paper) => void; both?: boolean; ownDark?: boolean }) {
  const { project } = useLive();
  const note = ownDark ? '' : darkNote(project?.tokens.flat ?? []);
  return (
    <>
      <div className="fb-view-row">
        <span>Theme</span>
        <Segments label="Design theme" value={value} onChange={set} options={[{ id: 'light', label: 'Light', icon: Sun }, { id: 'dark', label: 'Dark', icon: Moon }, ...(both ? [{ id: 'both' as const, label: 'Light and dark together', icon: Columns2 }] : [])]} />
      </div>
      {note && <p className="fb-view-note">{note}</p>}
    </>
  );
}

type PileProps = { cards: Card[]; at: string; kind: Kind; name: string; tokens: string; example: string; epoch: number; quick?: boolean; spotOn?: boolean; part?: string; others?: (id: string) => string; ask?: (card: Card) => Ask | null; varsOf?: (card: Card) => Record<string, string>; tokensOf?: (card: Card) => string | undefined; playedOf?: (card: Card) => Played };

export function Pile({ cards, at, kind, name, tokens, example, epoch, quick, spotOn, part, others, ask, varsOf, tokensOf, playedOf }: PileProps) {
  const { look: looks } = useTools();
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  const width = widthIn(look, kind, cards.find((c) => c.id === at)?.size);
  const papers = quick && look.paper === 'both' ? papersOf('light') : papersOf(look.paper);
  const fitted = `${example}|${width}|${look.paper}`;
  const [grown, setGrown] = useState({ key: '', k: 1 });
  const grow = grown.key === fitted ? grown.k : 1;
  return (
    <Deck cards={cards} at={at} width={width} tall={isWide(kind) ? deviceOf(width).height : 0} both={papers.length > 1} quick={quick} draw={(c) =>
      c.state !== 'ready' ? (
        <Held card={c} others={others?.(c.id) ?? ''} ask={ask?.(c)} />
      ) : (
        <TokensAtContext.Provider value={tokensOf?.(c)}>
          {papers.map((p) => (
            <Sheet key={p} card={c} kind={kind} name={name} tokens={tokens} example={example} paper={p} width={width} epoch={epoch} spot={spotOn && c.id !== NOW ? part : undefined} part={part} vars={varsOf?.(c)} played={playedOf?.(c)} grow={grow} onGrow={(k) => c.id === at && setGrown((g) => (g.key === fitted ? g : { key: fitted, k }))} />
          ))}
        </TokensAtContext.Provider>
      )
    } />
  );
}
