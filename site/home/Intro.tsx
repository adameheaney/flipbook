import { useEffect, useRef, useState, type RefObject } from 'react';
import { Flippy, type FlippyHandle } from '../shared/Flippy';
import './Intro.css';

export function Intro({ guide, onDone }: { guide: RefObject<FlippyHandle | null>; onDone: () => void }) {
  const cover = useRef<HTMLDivElement>(null);
  const mover = useRef<HTMLDivElement>(null);
  const flippy = useRef<FlippyHandle>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    let live = true;
    const end = () => {
      if (!live) return;
      live = false;
      onDone();
      setGone(true);
    };
    const run = async () => {
      const seen = document.documentElement.hasAttribute('data-arrived');
      try {
        sessionStorage.setItem('flipbook-arrived', '');
      } catch {}
      if (seen || matchMedia('(prefers-reduced-motion: reduce)').matches) return end();
      await mover.current!.animate([{ opacity: 0, transform: 'scale(0.86) translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' }).finished;
      await flippy.current!.trade();
      if (!live) return;
      const from = mover.current!.getBoundingClientRect();
      const to = guide.current!.box().getBoundingClientRect();
      const size = to.width / from.width;
      const [x, y] = [to.left - from.left, to.top - from.top];
      const flight = Array.from({ length: 33 }, (_, n) => {
        const t = n / 32;
        const p = t * t * (3 - 2 * t);
        const lift = Math.sin(Math.PI * t) * 90;
        return { transform: `translate(${x * p + lift * 0.9}px, ${y * p - lift}px) rotate(${12 * Math.sin(2 * Math.PI * t)}deg) scale(${1 + (size - 1) * p})` };
      });
      const rail = document.querySelector('.site-top > nav')?.getBoundingClientRect();
      const all = cover.current!.getBoundingClientRect();
      const left = rail?.width ? `inset(${rail.top}px ${all.width - rail.right}px ${Math.max(0, all.height - rail.bottom)}px ${rail.left}px round 1rem)` : 'inset(0 0 100% 0)';
      await Promise.all([
        mover.current!.animate(flight, { duration: 680, fill: 'forwards' }).finished,
        cover.current!.animate([{ clipPath: 'inset(0px 0px 0px 0px round 0rem)' }, { clipPath: left }], { duration: 620, easing: 'cubic-bezier(0.6, 0, 0.2, 1)', fill: 'forwards' }).finished,
      ]);
      end();
    };
    run().catch(end);
    return () => { live = false; };
  }, []);
  if (gone) return null;
  return (
    <div className="site-intro-cover" aria-hidden="true" onClick={() => { onDone(); setGone(true); }}>
      <div ref={cover} />
      <span ref={mover}><Flippy ref={flippy} awake={false} /></span>
    </div>
  );
}
