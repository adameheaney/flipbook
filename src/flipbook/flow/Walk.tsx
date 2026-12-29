import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';
import { Preview } from '../../preview/Preview';
import type { Flow, KeptValue } from '../../types';
import { Cover, useDrawing } from '../flip/Cover';
import type { Card } from '../flip/cards';
import { ArrowLeft, RotateCcw, X } from '../icons';
import { ForAgent, useToAgent } from '../shell/ForAgent';
import { Modal } from '../ui';
import { drawAsk, missingAsk } from './asks';
import type { Shown } from './pages';
import { deviceFor } from './plan';
import { leadTo, openPage, startWalk, stepBack, stepOf, type Kept, type Step } from '../../flowSteps';

const SLOW_MS = 4000;

type SheetProps = { flow: Flow; memory: RefObject<Kept>; shown: Shown; card: Card; tokens: string; paper: 'light' | 'dark'; on: boolean; onUp: () => void; onKeep: (key: string, value: KeptValue) => void; onLead: (to: string) => void };

function Sheet({ flow, memory, shown, card, tokens, paper, on, onUp, onKeep, onLead }: SheetProps) {
  const { width } = deviceFor(flow.size);
  const box = useRef<HTMLDivElement>(null);
  const [grow, setGrow] = useState(1);
  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setGrow(Math.max(1, el.clientWidth / width));
    read();
    const sizes = new ResizeObserver(read);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [width]);
  const drawing = useDrawing(card.dir, shown.page.scene, shown.example);
  const { waiting, failed } = drawing;
  const version = `${tokens}-walk-${card.mark}`;
  const remembers = useMemo(() => memory.current, [drawing.turn, version]);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const late = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(late);
  }, []);
  const up = !waiting || Boolean(failed) || slow;
  useEffect(() => {
    if (up) onUp();
  }, [up]);
  return (
    <div ref={box} className="fb-walk-sheet" data-paper={paper} data-up={up || undefined} inert={!on}>
      <Cover name={shown.page.scene} dir={card.dir} drawing={drawing} />
      <div inert={Boolean(failed)} style={grow > 1 ? { width, height: `${100 / grow}%`, transform: `scale(${grow})` } : undefined}>
        <Preview key={drawing.turn} dir={card.dir} name={shown.page.scene} mode="single" state={shown.example} version={version} theme={paper} fill restart plays="shown" frameWidth={width} remembers={remembers} onKeep={(key, value) => on && onKeep(key, value)} onLead={(to) => on && onLead(to)} onWait={drawing.onWait} onFail={drawing.onFail} onCrash={drawing.onCrash} />
      </div>
    </div>
  );
}

type WalkProps = { flow: Flow; pages: Shown[]; tokens: string; paper: 'light' | 'dark'; from: string; kept: Kept; setKept: (kept: Kept) => void; onClose: () => void };

export function Walk({ flow, pages, tokens, paper, from, kept, setKept, onClose }: WalkProps) {
  const toAgent = useToAgent();
  const memory = useRef(kept);
  const [walk, setWalk] = useState(() => startWalk(from, kept));
  const [upTo, setUpTo] = useState(1);
  const pilot = useRef<HTMLDivElement>(null);
  const [last, setLast] = useState<Step | null>(null);
  const room = useRef<HTMLDivElement>(null);
  const follow = useRef(false);
  const step = stepOf(walk);
  const shownOf = (path: string) => pages.find((s) => s.page.path === path);
  const shown = shownOf(step.path) ?? pages[0];
  const { width, height } = deviceFor(flow.size);
  const move = (next: typeof walk) => {
    if (stepOf(next) !== step) {
      if (upTo === step.n) setLast(step);
      follow.current ||= room.current!.contains(document.activeElement);
    }
    setWalk(next);
  };
  const arrived = (n: number) => {
    setUpTo(n);
    if (!follow.current) return;
    follow.current = false;
    if (!pilot.current!.contains(document.activeElement)) room.current!.querySelector<HTMLElement>('.fb-walk-sheet:last-child iframe')?.focus();
  };
  const gone = !shownOf(step.path);
  useEffect(() => {
    if (gone) move(openPage({ ...walk, trail: [] }, pages[0].page.path, memory.current));
  }, [gone]);
  const keep = (key: string, value: KeptValue) => {
    memory.current = { ...memory.current, [key]: value };
    setKept(memory.current);
  };
  const again = () => {
    memory.current = {};
    setKept({});
    move(openPage({ ...walk, trail: [] }, flow.pages[0].path, {}));
  };
  const steps = upTo === step.n || !last || last.n === step.n ? [step] : [last, step];
  const { word } = walk;
  const missing = shown.card ? '' : shown.state === 'drawing' ? `${shown.label} is still being drawn. It shows here when it’s ready.` : `${shown.label} isn’t drawn yet.`;
  return (
    <Modal open label={`Walking through ${flow.name}`} className="fb-walk" onClose={onClose}>
      <div
        ref={room}
        className="fb-walk-room"
        data-wide={width > height || undefined}
        style={{ '--fb-walk-w': `${width}px`, '--fb-walk-h': `${height}px`, '--fb-walk-shape': `${width} / ${height}` } as CSSProperties}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || e.defaultPrevented) return;
          e.stopPropagation();
          onClose();
        }}
      >
        {steps.map((s) => {
          const one = shownOf(s.path);
          return one?.card ? <Sheet key={s.n} flow={flow} memory={memory} shown={one} card={one.card} tokens={tokens} paper={paper} on={s === step} onUp={() => s === step && arrived(s.n)} onKeep={keep} onLead={(to) => move(leadTo(walk, flow.pages, to, memory.current))} /> : <div key={s.n} className="fb-walk-sheet fb-flow-blank" data-up data-drawing={one?.state === 'drawing' || undefined}><i /><i /><i /></div>;
        })}
      </div>
      <p className="fb-walk-said" role="status">{shown.n}. {shown.label}</p>
      <div ref={pilot} className="fb-walk-pilot">
        {word && 'missing' in word && (
          <div className="fb-walk-word" role="status">
            <p>Nothing is designed for <b>{word.missing}</b> yet.</p>
            <ForAgent onClick={() => void toAgent(missingAsk(flow, shown, word.missing))} />
          </div>
        )}
        {word && 'outside' in word && <div className="fb-walk-word" role="status"><p>That link leaves these pages, for <b>{word.outside}</b></p></div>}
        {!word && missing && (
          <div className="fb-walk-word" role="status">
            <p>{missing}</p>
            {shown.state === 'missing' && <ForAgent onClick={() => void toAgent(drawAsk(flow, shown))} />}
          </div>
        )}
        <div role="group" aria-label="Walk through">
          <button type="button" aria-label="Back a page" title="Back a page" disabled={walk.trail.length < 2} onClick={() => move(stepBack(walk, memory.current))}><ArrowLeft aria-hidden /></button>
          <button type="button" aria-label="Start over" title="Start over, with nothing remembered" onClick={again}><RotateCcw aria-hidden /></button>
          <select aria-label="Page" value={shown.page.path} onChange={(e) => move(openPage(walk, e.target.value, memory.current))}>
            {pages.map((s) => <option key={s.page.path} value={s.page.path}>{s.n}. {s.label}</option>)}
          </select>
          <button type="button" onClick={onClose}><X aria-hidden />All pages</button>
        </div>
      </div>
    </Modal>
  );
}
