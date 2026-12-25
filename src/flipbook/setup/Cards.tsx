import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { calm } from '../flip/Deck';
import { TUCK, tuck } from '../flip/tuck';

const mayTake = (from: Element | null) => !from || from.matches('body, .fb-main') || Boolean(from.closest('.fb-setup') && !from.closest('.fb-look-frames'));

export function Cards({ at, order, wide, named, children }: { at: string; order: string[]; wide: boolean; named: (id: string) => string; children: (id: string) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const last = useRef(at);
  const [trail, setTrail] = useState({ at, was: '' });
  if (trail.at !== at) setTrail({ at, was: trail.at });
  const was = trail.at === at ? trail.was : trail.at;
  useLayoutEffect(() => {
    if (at !== order[0] && document.activeElement === document.body) box.current!.querySelector<HTMLElement>('[data-on]')?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    const from = last.current;
    last.current = at;
    if (from === at) return;
    const layers = [...box.current!.children] as HTMLElement[];
    const on = layers.find((l) => l.dataset.id === at);
    const old = layers.find((l) => l.dataset.id === from);
    if (mayTake(document.activeElement)) on?.focus({ preventScroll: true });
    for (const l of layers) {
      for (const a of l.getAnimations()) if (a.id === 'tuck') a.cancel();
      delete l.dataset.moving;
      delete l.dataset.held;
    }
    const drop = () => setTrail((t) => (t.at === at ? { at, was: '' } : t));
    if (!on || !old || calm()) return drop();
    const back = order.indexOf(at) < order.indexOf(from);
    const card = back ? on : old;
    const still = back ? old : on;
    card.dataset.moving = '';
    still.dataset.held = '';
    const frames = tuck(card.offsetWidth);
    const move = card.animate(back ? frames.reverse() : frames, { id: 'tuck', duration: TUCK });
    move.onfinish = () => {
      delete card.dataset.moving;
      delete still.dataset.held;
      drop();
    };
  }, [at]);
  return (
    <div className="fb-setup-pile" ref={box} data-wide={wide || undefined}>
      {[...new Set([at, was])].filter(Boolean).map((id) => (
        <div key={id} className="fb-setup-card" role="group" aria-label={named(id)} data-id={id} data-on={id === at || undefined} data-ground="panel" inert={id !== at} tabIndex={-1}>
          {children(id)}
        </div>
      ))}
    </div>
  );
}
