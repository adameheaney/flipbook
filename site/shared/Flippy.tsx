import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import './Flippy.css';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const FRONT = { x: 10.75, y: -9.09, turn: 5 };
const BEHIND = { x: -7.17, y: 11.27, turn: -9 };
const ease = (t: number) => t * t * (3 - 2 * t);

export type FlippyHandle = { trade: () => Promise<unknown>; box: () => HTMLElement };

export const Flippy = forwardRef<FlippyHandle, { awake?: boolean }>(function Flippy({ awake = true }, handle) {
  const box = useRef<HTMLSpanElement>(null);
  const white = useRef<SVGGElement>(null);
  const pink = useRef<SVGGElement>(null);
  const eyes = useRef<SVGGElement>(null);
  useImperativeHandle(handle, () => ({
    box: () => box.current!,
    trade() {
      if (calm()) return Promise.resolve();
      const swing = (el: SVGGElement, side: number) => el.animate(Array.from({ length: 41 }, (_, n) => {
        const t = n / 40;
        const p = side > 0 ? ease(t) : 1 - ease(t);
        const out = Math.sin(Math.PI * p);
        const at = (key: 'x' | 'y' | 'turn') => BEHIND[key] + (FRONT[key] - BEHIND[key]) * p;
        return { transform: `translate(${at('x') + side * 43 * out}px, ${at('y') + side * 12 * out}px) rotate(${at('turn') + side * 9 * out}deg)` };
      }), { duration: 900 }).finished;
      return Promise.all([swing(pink.current!, 1), swing(white.current!, -1)]);
    },
  }));
  useEffect(() => {
    if (!awake || calm()) return;
    const look = (e: PointerEvent) => {
      const r = box.current!.getBoundingClientRect();
      const x = e.clientX - r.left - r.width / 2;
      const y = e.clientY - r.top - r.height / 2;
      const far = Math.max(1, Math.hypot(x, y));
      const reach = Math.min(1, far / 160) * 7;
      eyes.current!.style.translate = `${(x / far) * reach}px ${(y / far) * reach}px`;
    };
    const view = box.current!.ownerDocument.defaultView!;
    view.addEventListener('pointermove', look);
    return () => view.removeEventListener('pointermove', look);
  }, [awake]);
  return (
    <span className="site-flippy" ref={box} data-awake={awake || undefined} aria-hidden="true">
      <svg viewBox="0 0 100 100">
        <g ref={white} style={{ transform: `translate(${BEHIND.x}px, ${BEHIND.y}px) rotate(${BEHIND.turn}deg)` }}><path d="M15 15H85V85H15Z" data-tone="back" /></g>
        <g ref={pink} style={{ transform: `translate(${FRONT.x}px, ${FRONT.y}px) rotate(${FRONT.turn}deg)` }}>
          <path d="M15 15H67L85 33V85H15Z" data-tone="front" />
          <g ref={eyes}><g data-tone="eyes"><path d="M30.2 62.5Q38.2 51 46.2 62.5" /><path d="M55.8 62.5Q63.8 51 71.8 62.5" /></g></g>
        </g>
      </svg>
    </span>
  );
});
