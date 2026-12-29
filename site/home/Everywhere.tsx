import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Posts, Settings } from '../shared/Example';

const COLORS = [
  { name: 'Orange', hex: '#c2410c' },
  { name: 'Blue', hex: '#2f5bd8' },
  { name: 'Green', hex: '#1a7a4c' },
  { name: 'Pink', hex: '#c01f7d' },
  { name: 'Purple', hex: '#7040c9' },
];
const CORNERS = [
  { name: 'Square', size: '0rem' },
  { name: 'Soft', size: '0.5rem' },
  { name: 'Round', size: '1.25rem' },
];
const Screens = [() => <Settings of="c" />, () => <Posts />, () => <Settings of="b" />, () => <Settings of="a" />];
const ROWS = [[0, 1, 2, 3, 0], [3, 2, 0, 1, 2]];

export function Everywhere({ still }: { still: boolean }) {
  const [color, setColor] = useState(0);
  const [corner, setCorner] = useState(1);
  const [touched, setTouched] = useState(still);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (touched || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer = 0;
    let left = COLORS.length;
    const next = () => {
      setColor((c) => (c + 1) % COLORS.length);
      left -= 1;
      if (!left) setTouched(true);
    };
    const sight = new IntersectionObserver(([entry]) => {
      clearInterval(timer);
      if (entry.isIntersecting) timer = window.setInterval(next, 2600);
    }, { threshold: 0.5 });
    sight.observe(box.current!);
    return () => {
      clearInterval(timer);
      sight.disconnect();
    };
  }, [touched]);
  useEffect(() => {
    const el = box.current!;
    if (still || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const move = () => {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      el.style.setProperty('--ds-went', String(Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight + r.height)))));
    };
    move();
    addEventListener('scroll', move, { capture: true, passive: true });
    addEventListener('resize', move);
    return () => {
      removeEventListener('scroll', move, { capture: true });
      removeEventListener('resize', move);
    };
  }, [still]);
  const pick = (set: (i: number) => void, i: number) => {
    setTouched(true);
    set(i);
  };
  return (
    <section className="site-home-every" ref={box} data-part="everywhere" style={{ '--ds-ex-accent': COLORS[color].hex, '--ds-ex-round': CORNERS[corner].size } as CSSProperties}>
      <h2>Change it once, and every screen follows</h2>
      <p>Your colors and corners are kept in one place. Pick some and see.</p>
      <form onSubmit={(e) => e.preventDefault()} onFocus={() => setTouched(true)}>
        <fieldset>
          <legend>Color</legend>
          {COLORS.map(({ name, hex }, i) => <label key={name} title={name}><input type="radio" name="color" checked={i === color} onChange={() => pick(setColor, i)} onClick={() => setTouched(true)} aria-label={name} /><i style={{ background: hex }} /></label>)}
        </fieldset>
        <fieldset>
          <legend>Corners</legend>
          {CORNERS.map(({ name }, i) => <label key={name}><input type="radio" name="corners" checked={i === corner} onChange={() => pick(setCorner, i)} /><span>{name}</span></label>)}
        </fieldset>
      </form>
      <div inert aria-hidden="true">
        {ROWS.map((row, y) => <div key={y}>{row.map((n, x) => {
          const Screen = Screens[n];
          return <span className="site-shot" key={x} style={{ '--wait': `${(Math.abs(x - 2) + y) * 90}ms` } as CSSProperties}><span><Screen /></span></span>;
        })}</div>)}
      </div>
    </section>
  );
}
