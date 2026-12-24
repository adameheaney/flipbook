import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import './Pile.css';

const STEPS = 32;
const TUCK = 400;

function tuck(width: number) {
  const reach = Math.min(width * 0.36, 380);
  return Array.from({ length: STEPS + 1 }, (_, n) => {
    const p = (1 - Math.cos((Math.PI * n) / STEPS)) / 2;
    const x = reach * Math.sin(Math.PI * p);
    const c = Math.min(1, 2 * p);
    const hidden = width * c * c * (3 - 2 * c) - x;
    const front = p < 0.5;
    return { transform: `translate(${-x}px, ${-12 * Math.sin(2 * Math.PI * p)}px)`, clipPath: `inset(-80px ${front && hidden > 0 ? hidden : -80}px -80px -80px)`, zIndex: front ? 3 : 1 };
  });
}

function goesBack(ids: string[], from: string, to: string) {
  const i = ids.indexOf(from);
  const j = ids.indexOf(to);
  const end = ids.length - 1;
  if (end > 1 && i === 0 && j === end) return true;
  if (end > 1 && i === end && j === 0) return false;
  return j < i;
}

export const beside = <T extends string>(ids: T[], at: T, by: number) => ids[(ids.indexOf(at) + by + ids.length) % ids.length];

export function byArrows<T extends string>(ids: T[], at: T, go: (id: T) => void) {
  return (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    e.preventDefault();
    go(beside(ids, at, e.key === 'ArrowRight' ? 1 : -1));
  };
}

export function Pile<T extends string>({ ids, at, draw }: { ids: T[]; at: T; draw: (id: T) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const last = useRef(at);
  useLayoutEffect(() => {
    const from = last.current;
    last.current = at;
    if (from === at) return;
    const layers = [...box.current!.children] as HTMLElement[];
    for (const l of layers) {
      for (const a of l.getAnimations()) if (a.id === 'tuck') a.cancel();
      delete l.dataset.moving;
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const on = layers.find((l) => l.dataset.id === at)!;
    const was = layers.find((l) => l.dataset.id === from)!;
    const back = goesBack(ids, from, at);
    const card = back ? on : was;
    on.dataset.moving = '';
    was.dataset.moving = '';
    const frames = tuck(card.offsetWidth);
    const move = card.animate(back ? frames.reverse() : frames, { id: 'tuck', duration: TUCK });
    move.onfinish = () => {
      delete on.dataset.moving;
      delete was.dataset.moving;
    };
  }, [at]);
  return (
    <div className="site-pile" ref={box}>
      {ids.map((id) => (
        <div key={id} data-id={id} data-on={id === at || undefined} inert={id !== at}>
          {draw(id)}
        </div>
      ))}
    </div>
  );
}
