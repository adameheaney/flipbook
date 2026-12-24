import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as Press, ReactNode } from 'react';
import { Maximize, Minus, Plus } from '../icons';
import { useShortcuts } from '../shell/context';
import { IconButton } from '../ui';
import { calm } from './Deck';
import { STEP, around, viewOn, wheelZoom, zoomBy, type View } from './view';

export type Aim = { to: string; how: 'fit' | 'center'; n: number } | null;
const FAR = 0.2;
const MOVED = 5;

export function Canvas({ children, aim, first }: { children: ReactNode; aim: Aim; first: string }) {
  const box = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View & { smooth: boolean }>({ x: 0, y: 0, k: 0.3, smooth: false });
  const now = useRef(view);
  now.current = view;
  const dragged = useRef(false);
  const taken = useRef(false);

  const look = (to: string, how: 'fit' | 'center', smooth = true) => {
    const all = world.current;
    const room = box.current;
    const el = to === 'all' ? all : [...(all?.querySelectorAll<HTMLElement>('[data-aim]') ?? [])].find((e) => e.dataset.aim === to);
    if (!el || !all || !room?.clientWidth) return;
    const boxes = (el.offsetWidth ? [el] : ([...el.children] as HTMLElement[])).map((e) => {
      let x = 0;
      let y = 0;
      for (let n: HTMLElement | null = e; n && n !== all; n = n.offsetParent as HTMLElement | null) {
        x += n.offsetLeft;
        y += n.offsetTop;
      }
      return { x, y, w: e.offsetWidth, h: e.offsetHeight };
    });
    setView({ ...viewOn(around(boxes), { w: room.clientWidth, h: room.clientHeight }, how, now.current.k), smooth: smooth && !calm() });
  };
  const zoom = (by: number, at?: { x: number; y: number }) => {
    taken.current = true;
    const room = box.current!;
    setView((v) => ({ ...zoomBy(v, by, at ?? { x: room.clientWidth / 2, y: room.clientHeight / 2 }), smooth: !at && !calm() }));
  };
  const everything = () => {
    taken.current = false;
    look('all', 'fit');
  };
  const run = useRef({ look, zoom, everything });
  run.current = { look, zoom, everything };

  useLayoutEffect(() => look(first, 'fit', false), []);
  useEffect(() => {
    if (!aim) return;
    taken.current = true;
    look(aim.to, aim.how);
  }, [aim?.n]);
  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) return run.current.zoom(wheelZoom(e.deltaY), { x: e.clientX - r.left, y: e.clientY - r.top });
      taken.current = true;
      const unit = e.deltaMode === 1 ? 16 : 1;
      const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
      setView((v) => ({ ...v, x: v.x - dx * unit, y: v.y - dy * unit, smooth: false }));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    const sizes = new ResizeObserver(() => !taken.current && run.current.look(first, 'fit', false));
    sizes.observe(el);
    return () => {
      el.removeEventListener('wheel', wheel);
      sizes.disconnect();
    };
  }, [first]);
  const [keys] = useState(() => [
    { keys: '=', label: 'Zoom in', run: () => run.current.zoom(STEP) },
    { keys: '+', label: 'Zoom in', run: () => run.current.zoom(STEP) },
    { keys: '-', label: 'Zoom out', run: () => run.current.zoom(1 / STEP) },
    { keys: '0', label: 'Fit everything', run: () => run.current.everything() },
  ]);
  useShortcuts(keys);

  const down = (e: Press) => {
    dragged.current = false;
    if (e.button || (e.target as Element).closest('.fb-zoom')) return;
    const from = { x: e.clientX, y: e.clientY, at: now.current };
    const move = (m: PointerEvent) => {
      const dx = m.clientX - from.x;
      const dy = m.clientY - from.y;
      if (!dragged.current && Math.hypot(dx, dy) < MOVED) return;
      dragged.current = taken.current = true;
      setView((v) => ({ ...v, x: from.at.x + dx, y: from.at.y + dy, smooth: false }));
    };
    const stop = new AbortController();
    window.addEventListener('pointermove', move, { signal: stop.signal });
    for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, () => stop.abort(), { signal: stop.signal });
  };
  return (
    <div
      ref={box}
      className="fb-canvas"
      onPointerDown={down}
      onDragStart={(e) => e.preventDefault()}
      onFocus={(e) => {
        const aimed = e.target.matches(':focus-visible') && e.target.closest<HTMLElement>('[data-aim], [data-near]');
        if (aimed) look((aimed.dataset.aim ?? aimed.dataset.near)!, 'center');
      }}
      onScroll={(e) => e.currentTarget.scrollTo(0, 0)}
      onClickCapture={(e) => {
        if (!dragged.current) return;
        dragged.current = false;
        e.stopPropagation();
        e.preventDefault();
      }}
    >
      <div ref={world} className="fb-world" data-smooth={view.smooth || undefined} data-far={view.k < FAR || undefined} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, '--fb-u': Math.min(3.4, 1 / view.k) } as CSSProperties}>
        {children}
      </div>
      <div className="fb-zoom" role="group" aria-label="Zoom" data-ground="panel">
        <IconButton label="Zoom out" hint="-" icon={Minus} onClick={() => zoom(1 / STEP)} />
        <button type="button" aria-label={`Zoom is ${Math.round(view.k * 100)}%. Go to 100%`} onClick={() => zoom(1 / now.current.k)}>{Math.round(view.k * 100)}%</button>
        <IconButton label="Zoom in" hint="=" icon={Plus} onClick={() => zoom(STEP)} />
        <IconButton label="Fit everything" hint="0" icon={Maximize} onClick={everything} />
      </div>
    </div>
  );
}
