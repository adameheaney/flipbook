import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Flow } from '../../types';
import { Canvas } from '../flip/Canvas';
import { Thumb } from '../flip/Design';
import { Check, LoaderCircle, Pencil, Play, TriangleAlert, Frame } from '../icons';
import { addressOf, itemPlace } from '../shell/address';
import { ForAgent, useToAgent } from '../shell/ForAgent';
import type { Icon } from '../ui';
import { drawAsk } from './asks';
import type { PageState, Shown } from './pages';
import { deviceFor, planOf, type Room } from './plan';
import type { Kept } from '../../flowSteps';

const FACES: Record<PageState, Icon> = { approved: Check, waiting: Pencil, drawing: LoaderCircle, broken: TriangleAlert, missing: Frame };

type MapProps = { flow: Flow; pages: Shown[]; tokens: string; paper: 'light' | 'dark'; remembers: Kept; onWalk: (path: string) => void };

export function FlowMap({ flow, pages, tokens, paper, remembers, onWalk }: MapProps) {
  const box = useRef<HTMLDivElement>(null);
  const toAgent = useToAgent();
  const [room, setRoom] = useState<Room | null>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    read();
    const sizes = new ResizeObserver(read);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, []);
  const plan = useMemo(() => room && planOf(flow, room), [flow, room]);
  const whole = plan ? `whole ${plan.cols} ${pages.length}` : '';
  const { width } = deviceFor(flow.size);
  return (
    <div ref={box} className="fb-flow-map">
      {plan && (
        <Canvas aim={null} first={whole}>
          <div className="fb-flow-world" data-aim={whole} style={{ width: plan.w, height: plan.h }}>
            <svg width={plan.w} height={plan.h} aria-hidden="true">
              {plan.lines.map(({ d, end: [x, y, turn] }) => (
                <g key={d}>
                  <path d={d} />
                  <path d="M-7 -5L0 0L-7 5" style={{ transform: `translate(${x}px, ${y}px) rotate(${turn}deg) scale(var(--fb-u))` }} data-tip />
                </g>
              ))}
            </svg>
            {plan.lines.map((l) => l.words && <span key={l.d} className="fb-flow-when" style={{ left: l.x, top: l.y }}>{l.words}</span>)}
            {plan.boxes.map((at, i) => {
              const s = pages[i];
              const Face = FACES[s.state];
              const name = (
                <>
                  <b>{s.n}. {s.label}</b>
                  <small><Face aria-hidden />{s.said}</small>
                </>
              );
              return (
                <article key={at.path} className="fb-flow-page" data-aim={at.path} data-state={s.state} style={{ left: at.x, top: at.y, width: plan.pw, '--fb-tall': `${plan.ph}px` } as CSSProperties}>
                  <div className="fb-flow-sheet">
                    {s.card ? <Thumb card={s.card} kind="page" name={s.page.scene} tokens={tokens} example={s.example} paper={paper} width={width} remembers={remembers} /> : <div className="fb-flow-blank" data-drawing={s.state === 'drawing' || undefined}><i /><i /><i /></div>}
                    {s.card && (
                      <button type="button" className="fb-flow-from" aria-label={`Walk through from ${s.label}`} onClick={() => onWalk(at.path)}>
                        <span><Play aria-hidden />From here</span>
                      </button>
                    )}
                    {s.state === 'missing' && <div className="fb-flow-ask"><ForAgent onClick={() => void toAgent(drawAsk(flow, s))} /></div>}
                  </div>
                  {s.artifact ? <a className="fb-flow-name" href={addressOf(itemPlace('page', s.page.scene)!)} aria-label={`Open ${s.label}. ${s.said}`} draggable={false}>{name}</a> : <div className="fb-flow-name">{name}</div>}
                </article>
              );
            })}
          </div>
        </Canvas>
      )}
    </div>
  );
}
