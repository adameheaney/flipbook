import { useEffect, useRef, useState } from 'react';
import './Notes.css';

type Who = 'flippy' | 'booky';
const FRONT = { x: 10.75, y: -9.09, turn: 5 };
const BEHIND = { x: -7.17, y: 11.27, turn: -9 };
const NAME = { flippy: 'Flippy', booky: 'Booky' };
const ease = (t: number) => t * t * (3 - 2 * t);
const rest = (at: typeof FRONT) => `translate(${at.x}%, ${at.y}%) rotate(${at.turn}deg)`;

function swing(el: HTMLElement, forward: boolean) {
  const side = forward ? 1 : -1;
  return el.animate(Array.from({ length: 41 }, (_, n) => {
    const t = n / 40;
    const p = forward ? ease(t) : 1 - ease(t);
    const out = Math.sin(Math.PI * p);
    const at = (key: 'x' | 'y' | 'turn') => BEHIND[key] + (FRONT[key] - BEHIND[key]) * p;
    return { transform: `translate(${at('x') + side * 37 * out}%, ${at('y') + side * 11 * out}%) rotate(${at('turn') + side * 8 * out}deg)`, zIndex: p > 0.5 ? 2 : 1 };
  }), { duration: 760 });
}

function Pair({ first, onFront }: { first: Who; onFront: (who: Who) => void }) {
  const [front, setFront] = useState(first);
  const flippy = useRef<HTMLSpanElement>(null);
  const booky = useRef<HTMLSpanElement>(null);
  const going = useRef<Animation[]>([]);
  const other: Who = front === 'flippy' ? 'booky' : 'flippy';
  const swap = () => {
    setFront(other);
    onFront(other);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (going.current.some((a) => a.playState === 'running')) return going.current.forEach((a) => a.reverse());
    going.current = [swing(flippy.current!, other === 'flippy'), swing(booky.current!, other === 'booky')];
  };
  const place = (who: Who) => ({ transform: rest(front === who ? FRONT : BEHIND), zIndex: front === who ? 2 : 1 });
  return (
    <button type="button" aria-label={`${NAME[front]} is in front. Swap with ${NAME[other]}`} onClick={swap}>
      <span ref={booky} data-who="booky" data-front={front === 'booky' || undefined} style={place('booky')}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <path d="M15 15H85V85H15Z" />
          <g data-tone="asleep"><path d="M30.2 59H46.2" /><path d="M55.8 59H71.8" /></g>
          <g data-tone="awake"><path d="M38.2 54V62" /><path d="M63.8 54V62" /></g>
        </svg>
      </span>
      <span ref={flippy} data-who="flippy" data-front={front === 'flippy' || undefined} style={place('flippy')}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <path d="M15 15H67L85 33V85H15Z" />
          <g data-tone="awake"><path d="M30.2 62.5Q38.2 51 46.2 62.5" /><path d="M55.8 62.5Q63.8 51 71.8 62.5" /></g>
        </svg>
      </span>
    </button>
  );
}

export function Notes({ onFront }: { onFront: (who: Who) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current!;
    const view = el.ownerDocument.defaultView!;
    const page = view.document.documentElement;
    const look = (e: PointerEvent) => {
      for (const pair of el.children as HTMLCollectionOf<HTMLElement>) {
        const r = pair.getBoundingClientRect();
        const x = e.clientX - r.left - r.width / 2;
        const y = e.clientY - r.top - r.height / 2;
        const far = Math.hypot(x, y) || 1;
        const reach = Math.min(1, far / r.width) * 6;
        const near = far < r.width * 1.3;
        pair.toggleAttribute('data-near', near);
        pair.style.setProperty('--ds-look-x', near ? `${(x / far) * reach}px` : '0px');
        pair.style.setProperty('--ds-look-y', near ? `${(y / far) * reach}px` : '0px');
      }
    };
    const leave = () => { for (const pair of el.children) pair.removeAttribute('data-near'); };
    view.addEventListener('pointermove', look);
    page.addEventListener('pointerleave', leave);
    return () => {
      view.removeEventListener('pointermove', look);
      page.removeEventListener('pointerleave', leave);
    };
  }, []);
  return (
    <div className="site-notes" ref={row} role="group" aria-label="Flippy and Booky" data-part="notes">
      <Pair first="flippy" onFront={onFront} />
    </div>
  );
}
