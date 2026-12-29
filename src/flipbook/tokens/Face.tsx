import { memo, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { fontLines } from '../../fontLines';
import { bezier } from '../../roleBoard';
import { faceOf, swingOf } from './sheets';

const ARC = 'M6 22Q28 -8 50 22';

function Pace({ time }: { time: string }) {
  const dot = useRef<SVGCircleElement>(null);
  useEffect(() => {
    const swing = swingOf(time);
    if (!swing || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const run = dot.current!.animate(
      swing.stops.map(({ offset, at }) => ({ offset, offsetDistance: `${at * 100}%`, easing: 'ease-in-out' })),
      { duration: swing.duration, iterations: Infinity },
    );
    run.startTime = 0;
    return () => run.cancel();
  }, [time]);
  return (
    <svg viewBox="0 0 56 28">
      <path d={ARC} />
      <circle ref={dot} r="5" style={{ offsetPath: `path('${ARC}')` }} />
    </svg>
  );
}

type FaceProps = { path: string; type: string; light: string; dark: string };

export const Face = memo(function Face({ path, type, light, dark }: FaceProps) {
  const kind = faceOf(path, type);
  const draw = () => {
    if (kind === 'color') return <><i style={{ background: light }} /><i style={{ background: dark || light }} /></>;
    if (kind === 'font') return <span style={{ fontFamily: light }}>Ag</span>;
    if (kind === 'size-text') return <span style={{ fontSize: light }}>Ag</span>;
    if (kind === 'weight') return <span style={{ fontWeight: light as CSSProperties['fontWeight'] }}>Ag</span>;
    if (kind === 'lines') return <span style={{ lineHeight: light }}>Good type<br />needs air</span>;
    if (kind === 'shadow') return <i style={{ boxShadow: light }} />;
    if (kind === 'corner') return <i style={{ borderStartStartRadius: light }} />;
    if (kind === 'time') return <Pace time={light} />;
    if (kind === 'ease') {
      const [x1, y1, x2, y2] = bezier(light) ?? [0.25, 0.1, 0.25, 1];
      return <svg viewBox="-4 -14 108 128"><path d={`M0 100C${x1 * 100} ${100 - y1 * 100} ${x2 * 100} ${100 - y2 * 100} 100 0`} /></svg>;
    }
    if (kind === 'state') return <i style={{ '--fb-mix': light.endsWith('%') ? light : `${Number(light) * 100 || 0}%` } as CSSProperties} />;
    if (kind === 'size') return <i style={{ width: `min(100%, max(1px, ${light}))` }} />;
    return <b>{light.slice(0, 6)}</b>;
  };
  return <span className="fb-face" data-face={kind} aria-hidden="true">{draw()}</span>;
});

export function TokenFonts({ href }: { href: string }) {
  const [faces, setFaces] = useState('');
  useEffect(() => {
    let on = true;
    fetch(href)
      .then((r) => (r.ok ? r.text() : ''))
      .then((css) => on && setFaces(fontLines(css)), () => {});
    return () => {
      on = false;
    };
  }, [href]);
  return faces ? <style>{faces}</style> : null;
}
