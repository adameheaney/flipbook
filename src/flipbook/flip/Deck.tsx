import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { liveOnes, type Card } from './cards';
import { designIn } from '../../designs/client';
import { deckFit } from './fitting';
import { TUCK, goesBack, tuck } from './tuck';

const REST = 400;
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const pagesIn = (layer: Element | undefined) => [...(layer?.querySelectorAll('iframe') ?? [])].map(designIn);

export function Deck({ cards, at, width, tall = 0, both, quick, draw }: { cards: Card[]; at: string; width: number; tall?: number; both: boolean; quick?: boolean; draw: (card: Card) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const last = useRef(at);
  const trail = useRef({ at, was: '' });
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set([at]));
  const ids = cards.map((c) => c.id);
  const all = ids.join();
  useEffect(() => {
    if (trail.current.at !== at) trail.current = { at, was: trail.current.at };
    const t = setTimeout(() => setSeen(new Set(liveOnes(all.split(','), at, trail.current.was))), REST);
    return () => clearTimeout(t);
  }, [all, at]);
  useLayoutEffect(() => {
    const from = last.current;
    last.current = at;
    if (from === at) return;
    const layers = [...box.current!.querySelectorAll<HTMLElement>(':scope > .fb-layer')];
    const on = layers.find((l) => l.dataset.id === at);
    const was = layers.find((l) => l.dataset.id === from);
    const before = pagesIn(was);
    pagesIn(on).forEach((page, i) => {
      if (page && before[i]) page.scrollTo(before[i].top());
    });
    if (on?.firstElementChild && was?.firstElementChild) on.firstElementChild.scrollTop = was.firstElementChild.scrollTop;
    for (const l of layers) for (const a of l.getAnimations()) if (a.id === 'tuck') a.cancel();
    for (const l of layers) {
      delete l.dataset.moving;
      delete l.dataset.held;
    }
    if (!on || !was || quick || calm()) return;
    const back = goesBack(ids, from, at);
    const card = back ? on : was;
    const still = back ? was : on;
    card.dataset.moving = '';
    still.dataset.held = '';
    const frames = tuck(card.offsetWidth);
    const move = card.animate(back ? frames.reverse() : frames, { id: 'tuck', duration: TUCK });
    move.onfinish = () => {
      delete card.dataset.moving;
      delete still.dataset.held;
    };
  }, [at]);
  return (
    <div className="fb-deck" ref={box} style={deckFit(width, tall, both)} data-device={deckFit(width, tall, both)?.aspectRatio ? '' : undefined} data-stack={ids.length > 1 || undefined} data-both={both || undefined}>
      {cards.map((c) => (
        <div key={c.id} className="fb-layer" data-id={c.id} data-on={c.id === at || undefined} inert={c.id !== at}>
          {(seen.has(c.id) || c.id === at) && draw(c)}
        </div>
      ))}
    </div>
  );
}
