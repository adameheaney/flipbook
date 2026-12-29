import { memo, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { DEFAULT_DEVICE } from '../../devices';
import { isWide } from '../../kinds';
import { createAhead } from '../../ahead';
import { nearOptions, watchFar } from '../../nearView';
import { useTools } from '../shell/context';
import { Sheets, Torn } from '../shell/States';
import { Preview } from '../../preview/Preview';
import { designIn } from '../../designs/client';
import type { KeptValue, Kind } from '../../types';
import type { Played } from '../item/play';
import { sameThumb, type Ask, type Card, type ThumbCard } from './cards';
import { cutOff, growIn, nextWide, zoomToFit, type Wide } from './fitting';
import { setReacts } from '../item/reacts';
import { firstLayer, layerFails, layerWaits, layersOf, nextLayers, type Layers } from './layers';
import { Pins } from './Comments';
import { Cover, useCrashes, useDrawing, useFailure, useTurn } from './Cover';
import { ForAgent, useToAgent } from '../shell/ForAgent';

export type Drawn = { card: Card; name: string; kind: Kind; tokens: string; example: string; paper: 'light' | 'dark'; vars?: Record<string, string>; played?: Played };

const versionOf = ({ tokens, card }: { tokens: string; card: ThumbCard }, what: string) => `${tokens}-${what}-${card.mark}`;

const AHEAD_PX = 320;
const ahead = createAhead((run) => setTimeout(run, 0));

export function useNear(early = false) {
  const box = useRef<HTMLDivElement>(null);
  const blank = useRef(false);
  const [near, setNear] = useState(false);
  const [seen, setSeen] = useState(false);
  const [tall, setTall] = useState(0);
  useEffect(() => {
    const el = box.current!;
    const inView = new IntersectionObserver((entries) => {
      const here = entries[entries.length - 1].isIntersecting;
      setSeen(here);
      if (!here) return;
      if (blank.current) ahead.waits(el);
      setNear(true);
    });
    inView.observe(el);
    const coming = new IntersectionObserver((entries) => {
      if (!entries[entries.length - 1].isIntersecting) return ahead.leaves(el);
      ahead.hold(el, () => setNear(true));
    }, nearOptions(el, AHEAD_PX));
    if (early) coming.observe(el);
    const off = watchFar(el, (far) => {
      if (!far) return;
      setTall(el.offsetHeight);
      setNear(false);
    });
    return () => {
      inView.disconnect();
      coming.disconnect();
      ahead.leaves(el);
      off();
    };
  }, []);
  return { box, near, seen, tall, blank };
}

export type ThumbProps = Omit<Drawn, 'card' | 'played'> & { card: ThumbCard; spot?: string; part?: string; width?: number; remembers?: Record<string, KeptValue> };

export const Thumb = memo(function Thumb(p: ThumbProps) {
  const { failures } = useTools();
  const { box, near, seen, blank } = useNear(true);
  const { card, kind, name, example, paper, spot, part, vars, width, remembers } = p;
  const unloaded = useFailure(card.dir);
  const crashed = useCrashes(card.dir).has(example);
  const failed = unloaded || crashed;
  const turn = useTurn(card.dir);
  const drawn = versionOf(p, 'thumb');
  const place = `${card.dir}|${name}|${paper}|${Boolean(spot)}|${turn}`;
  const [layers, setLayers] = useState<Layers>(() => firstLayer(place, drawn));
  const now = nextLayers(layers, place, drawn);
  if (now !== layers) setLayers(now);
  const { shown } = now;
  const waiting = !shown;
  useEffect(() => {
    if (shown && part) designIn(box.current?.querySelector('iframe'))?.bring(part);
  }, [shown, part, example]);
  const [up, setUp] = useState(false);
  if (up && !near) setUp(false);
  const loading = (waiting || !up) && !failed && card.state === 'ready';
  useLayoutEffect(() => {
    blank.current = loading;
  }, [loading]);
  useLayoutEffect(() => {
    const el = box.current!;
    if (seen && loading) ahead.waits(el);
    else ahead.settles(el);
  }, [seen, loading]);
  const wide = kind !== 'component';
  return (
    <div ref={box} className="fb-thumb" data-paper={paper} data-state={card.state} data-wide={wide || undefined} aria-hidden="true">
      {card.state !== 'ready' ? (
        <Blank card={card} far={!seen} />
      ) : (
        <>
          {near &&
            layersOf(now).map((version) => (
              <div key={`${place}|${version}`} className="fb-thumb-layer">
                <Preview
                  dir={card.dir} name={name} mode="single" state={example} version={version} theme={paper} minHeight={40} fill thumb={!spot} still spotlight={spot} vars={vars} remembers={remembers} frameWidth={width ?? (wide ? DEFAULT_DEVICE : undefined)}
                  onWait={(on) => {
                    if (!on) setUp(true);
                    setLayers((l) => layerWaits(l, place, version, on));
                  }}
                  onFail={(f) => {
                    if (f) setLayers((l) => layerFails(l, place, version));
                    if (version === now.wanted) failures.set(card.dir, f);
                  }}
                  onCrash={(crash) => version === now.wanted && failures.crash(card.dir, crash)}
                />
              </div>
            ))}
          {(failed || waiting) && <Blank card={{ ...card, state: failed ? 'broken' : 'drawing' }} far={!seen} />}
        </>
      )}
    </div>
  );
}, sameThumb);

export const Blank = ({ card, far }: { card: ThumbCard; far?: boolean }) => (
  <div className="fb-blank" data-state={card.state} data-far={far || undefined}>
    {card.state === 'drawing' || !card.dir ? (
      <>
        <i />
        <i />
        <i />
      </>
    ) : (
      <Torn />
    )}
  </div>
);

const REST_MS = 100;
const SETTLE_MS = 50;
const SHOW_MOST_MS = 1000;

function useRoom(box: RefObject<HTMLElement | null>) {
  const [room, setRoom] = useState(0);
  useEffect(() => {
    let later: ReturnType<typeof setTimeout> | undefined;
    const read = () => setRoom(box.current?.clientWidth ?? 0);
    const sizes = new ResizeObserver(() => {
      clearTimeout(later);
      later = setTimeout(read, REST_MS);
    });
    read();
    sizes.observe(box.current!);
    return () => {
      clearTimeout(later);
      sizes.disconnect();
    };
  }, []);
  return room;
}

type SheetProps = Drawn & { width: number; epoch: number; spot?: string; part?: string; grow: number; onGrow: (k: number) => void };

export function Sheet({ width, epoch, spot, part, grow, onGrow, ...p }: SheetProps) {
  const { card, name, kind, example, paper, vars, played } = p;
  const box = useRef<HTMLDivElement>(null);
  const drawing = useDrawing(card.dir, name, example, played?.override);
  const { waiting, failed } = drawing;
  const small = kind === 'component' && !width;
  const room = useRoom(box);
  const drawn = `${versionOf(p, 'sheet')}|${example}|${small}`;
  const [wide, setWide] = useState<Wide>({ of: '', w: 0 });
  const zoom = Math.min(grow, zoomToFit(room, wide.w));
  const [placed, setPlaced] = useState(false);
  useEffect(() => {
    if (waiting) setPlaced(false);
  }, [waiting]);
  useEffect(() => {
    if (!waiting && !failed && part) designIn(box.current?.querySelector('iframe'))?.bring(part);
  }, [waiting, failed, part, example]);
  useEffect(() => {
    if (waiting || failed || kind !== 'component') return;
    const sheet = box.current;
    const design = designIn(sheet?.querySelector('iframe'));
    if (!sheet || !design) return setPlaced(true);
    let gone = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const after = (ms: number, act: () => void) => void timers.push(setTimeout(() => !gone && act(), ms));
    const show = () => void design.cue().then(() => !gone && setPlaced(true));
    const measure = () => design.measure().then((seen) => {
      if (gone) return;
      if (seen.count) setReacts(card.dir, seen.reacts);
      if (!small) return void design.cue();
      onGrow(growIn({ w: sheet.clientWidth, h: sheet.clientHeight }, seen));
      const next = nextWide(wide, drawn, seen.w, cutOff(sheet.clientWidth, zoom, seen.w));
      if (next === wide) return after(SETTLE_MS, show);
      if (next.w !== wide.w) setPlaced(false);
      setWide(next);
    }, () => !gone && show());
    after(wide.of === drawn ? REST_MS : 0, () => void measure());
    after(SHOW_MOST_MS, show);
    return () => {
      gone = true;
      timers.forEach(clearTimeout);
    };
  }, [waiting, failed, drawn, room, grow, wide]);
  useEffect(() => {
    if (waiting || failed || !drawing.tried.current) return;
    drawing.tried.current = false;
    if (document.activeElement?.matches('body, .fb-main')) box.current?.focus();
  }, [waiting, failed]);
  return (
    <div ref={box} tabIndex={-1} className="fb-sheet" data-paper={paper} data-waiting={waiting || Boolean(failed) || undefined} data-placing={(small && !placed) || undefined}>
      <Cover name={name} dir={card.dir} drawing={drawing} />
      <div inert={Boolean(failed)} style={small ? { zoom } : undefined}>
        <Preview key={`${paper}|${epoch}|${drawing.turn}`} dir={card.dir} name={name} mode="single" state={example} version={versionOf(p, 'sheet')} theme={paper} fill restart={isWide(kind)} plays={small ? 'cued' : 'shown'} spotlight={spot} vars={vars} override={played?.override} force={played?.force} frameWidth={width || undefined} onWait={drawing.onWait} onFail={drawing.onFail} onCrash={drawing.onCrash} />
      </div>
      <Pins card={card} name={name} example={example} paper={paper} width={width} waiting={waiting} failed={Boolean(failed)} box={box} drawn={`${epoch}|${drawing.turn}|${placed}|${wide.w}|${grow}`} />
    </div>
  );
}

const SAID = {
  drawing: ['Your agent is still drawing this one', 'It shows up here by itself.'],
  quiet: ['Your agent went quiet', 'Nothing has come in for a while. Check its chat first, it may be waiting for an answer from you.'],
  broken: ['This one didn’t work out', 'Ask your agent to draw it again.'],
  cut: ['This one never got finished', 'Your agent stopped partway, or Flipbook restarted. If it is still working, this shows up by itself.'],
};

export function Held({ card, others, ask }: { card: Card; others: string; ask?: Ask | null }) {
  const toAgent = useToAgent();
  if (card.state === 'ready') return null;
  const [title, line] = SAID[card.state === 'drawing' && ask ? 'quiet' : card.state];
  return (
    <div className="fb-held" role="status">
      {card.state === 'drawing' && !ask ? <Sheets /> : <Torn />}
      <h2>{title}</h2>
      {card.idea && <p>{card.idea}</p>}
      <p>
        {line} {others}
      </p>
      {ask && <ForAgent look="main" onClick={() => void toAgent(ask.text)}>{ask.label}</ForAgent>}
      {card.error && (
        <details>
          <summary>What went wrong</summary>
          <pre>{card.error}</pre>
        </details>
      )}
    </div>
  );
}
