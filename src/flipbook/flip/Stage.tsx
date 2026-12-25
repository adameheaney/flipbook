import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { DEVICES } from '../../devices';
import { TokensAtContext } from '../../preview/Preview';
import type { Kind } from '../../types';
import { Columns2, ExternalLink, Focus, GalleryHorizontal, Laptop, LayoutGrid, Maximize, MessageSquarePlus, Monitor, Moon, PanelRightOpen, RefreshCw, Smartphone, Sun, Tablet } from '../icons';
import type { Played } from '../item/play';
import { useReloadKey, useTools } from '../shell/context';
import { openApart } from '../shell/desktop';
import { IconButton, Menu, Segments } from '../ui';
import { NOW, type Ask, type Card } from './cards';
import { PanelContext } from './FoundList';
import { Deck, calm } from './Deck';
import { Held, Sheet } from './Design';
import { papersOf, type Paper } from './look';

const ICONS = { phone: Smartphone, tablet: Tablet, laptop: Laptop, monitor: Monitor };
const TIGHT = 980;

export function spin(e: MouseEvent<HTMLElement>) {
  if (!calm()) e.currentTarget.querySelector('svg')?.animate({ rotate: ['0deg', '360deg'] }, { duration: 500, easing: 'ease-out' });
}

function flash(at: HTMLElement) {
  const lit = 'color-mix(in srgb, var(--color-danger-text) 16%, var(--color-surface))';
  const on = { backgroundColor: lit, boxShadow: `0 0 0 10px ${lit}` };
  at.animate([{ ...on, offset: 0 }, { ...on, offset: 0.5 }, { backgroundColor: 'transparent', boxShadow: '0 0 0 10px transparent' }], { duration: 1600, easing: 'ease-out' });
}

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
  const show = (part: string) => {
    flushSync(() => {
      if (tight) setOver(true);
      looks.set({ panel: true, tab: 'details' });
    });
    requestAnimationFrame(() => {
      const at = room.current?.querySelector<HTMLElement>(`.fb-side [data-part="${part}"]`);
      at?.focus({ preventScroll: true });
      at?.scrollIntoView({ block: 'start' });
      if (at) flash(at);
    });
  };
  useLayoutEffect(() => {
    const sizes = new ResizeObserver(([e]) => setTight(e.contentRect.width <= TIGHT));
    setTight(room.current!.clientWidth <= TIGHT);
    sizes.observe(room.current!);
    return () => sizes.disconnect();
  }, []);
  return (
    <div ref={room} className="fb-room" data-tight={tight || undefined}>
      <div className="fb-stage"><PanelContext value={show}>{children}</PanelContext></div>
      {panel && side(() => setPanel(false))}
      {(tight || !panel) && (
        <div className="fb-fold" data-ground="panel">
          <IconButton label="Show panel" icon={PanelRightOpen} onClick={() => setPanel(true)} />
        </div>
      )}
    </div>
  );
}

type ToolsProps = {
  kind: Kind;
  board?: boolean;
  one?: boolean;
  setBoard?: (on: boolean) => void;
  spot?: boolean;
  setSpot?: (on: boolean) => void;
  comment?: { on: boolean; set: (on: boolean) => void };
  reload: () => void;
  href?: string;
  share?: ReactNode;
};

export function LookTools({ kind, board = false, one = board, setBoard, spot, setSpot, comment, reload, href, share }: ToolsProps) {
  const { look: looks } = useTools();
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  useReloadKey(reload);
  const part = kind === 'component';
  const width = part ? look.part : look.scene;
  const tall = DEVICES.find((d) => d.width === width);
  const sizes = [...(part ? [{ id: 0, label: 'Fit', icon: Maximize, note: 'Its own size' }] : []), ...DEVICES.map((d) => ({ id: d.width as number, label: d.name, icon: ICONS[d.id], note: `${d.width} wide` }))];
  return (
    <div className="fb-tools">
      {setBoard && <Segments label="Layout" value={board ? 'board' : 'one'} onChange={(v) => setBoard(v === 'board')} options={[{ id: 'one', label: 'One at a time', icon: GalleryHorizontal }, { id: 'board', label: 'All side by side', icon: LayoutGrid }]} />}
      {setSpot && <IconButton label={spot ? 'Show the whole design' : 'Spotlight: fade all but the part in question'} icon={Focus} pressed={spot} onClick={() => setSpot(!spot)} />}
      {comment && <IconButton label={comment.on ? 'Stop commenting' : 'Comment on an element'} hint="M" icon={MessageSquarePlus} pressed={comment.on} onClick={() => comment.set(!comment.on)} />}
      {!board && <Menu label="Size" icon={tall ? ICONS[tall.id] : Maximize} text={tall?.name ?? 'Fit'} items={sizes.map((s) => ({ id: String(s.id), label: s.label, icon: s.icon, note: s.note, checked: s.id === width, run: () => looks.set(part ? { part: s.id } : { scene: s.id }) }))} />}
      <Segments label="Design theme" value={one && look.paper === 'both' ? 'light' : look.paper} onChange={(v: Paper) => looks.set({ paper: v })} options={[{ id: 'light', label: 'Light', icon: Sun }, { id: 'dark', label: 'Dark', icon: Moon }, ...(one ? [] : [{ id: 'both' as const, label: 'Light and dark together', icon: Columns2 }])]} />
      <IconButton label="Reload" icon={RefreshCw} onClick={(e) => {
        spin(e);
        reload();
      }} />
      {href !== undefined && <IconButton label={openApart()} icon={ExternalLink} disabled={!href} onClick={() => window.open(href, '_blank', 'noopener')} />}
      {share}
    </div>
  );
}

type PileProps = { cards: Card[]; at: string; kind: Kind; name: string; tokens: string; example: string; epoch: number; quick?: boolean; spotOn?: boolean; part?: string; others?: (id: string) => string; ask?: (card: Card) => Ask | null; varsOf?: (card: Card) => Record<string, string>; tokensOf?: (card: Card) => string | undefined; playedOf?: (card: Card) => Played };

export function Pile({ cards, at, kind, name, tokens, example, epoch, quick, spotOn, part, others, ask, varsOf, tokensOf, playedOf }: PileProps) {
  const { look: looks } = useTools();
  const look = useSyncExternalStore(looks.subscribe, looks.get);
  const width = kind === 'component' ? look.part : look.scene;
  const papers = quick && look.paper === 'both' ? papersOf('light') : papersOf(look.paper);
  const fitted = `${example}|${width}|${look.paper}`;
  const [grown, setGrown] = useState({ key: '', k: 1 });
  const grow = grown.key === fitted ? grown.k : 1;
  return (
    <Deck cards={cards} at={at} width={width} both={papers.length > 1} quick={quick} draw={(c) =>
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
