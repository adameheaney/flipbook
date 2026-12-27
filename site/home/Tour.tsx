import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Bell, Check, ChevronLeft, ChevronRight, CircleHelp, Compass, CornerDownLeft, FileCode2, Frame, LoaderCircle, MessageSquare, Pin, Search, Settings as Cog, SwatchBook, ThumbsUp } from 'lucide-react';
import { Mark } from '../../.flipbook/components/FlipbookSymbol/FlipbookSymbol';
import { PICKS, PLANS, Posts, Settings } from '../shared/Example';
import { Flippy, type FlippyHandle } from '../shared/Flippy';
import { Back } from '../shared/Back';
import { Logo, Say } from '../shared/Logos';
import { Pile } from '../shared/Pile';
import { LAST, NOTE, ASK, blend, ease, flightOf, frameAt, pressAt, type Moment } from './Story';
import './Tour.css';

const TOLD = [
  ['See it all in one place', 'Your screens, colors and components are drawn live from your project’s own files.'],
  ['Pick a direction', 'Pin a look you like. Your agent reads the mood board before it designs, so every design follows it.'],
  ['Change a color once', 'Every screen that uses the accent changes with it.'],
  ['Ask in your own agent', 'You ask from your agent’s own window, outside Flipbook. Here it’s Claude Code.'],
  ['Watch it design', 'Each design appears in Flipbook as your agent writes it.'],
  ['Compare them', 'Flip through the designs. Your agent says which one it would pick.'],
  ['Comment on anything', 'Click what you want changed and say how. Your agent makes the change.'],
  ['Approve one', 'The design is now code in your project, ready for your agent to build in.'],
];
const LONG = [55, 110, 110, 100, 130, 110, 130, 140];
const ACCENTS = [['Blue', '#2f5bd8'], ['Green', '#0f7a5f'], ['Red', '#b4372f'], ['Plum', '#8a2f6b'], ['Orange', '#a85400']];
const COLORS = [['Page', '#ffffff'], ['Panel', '#f3f5f7'], ['Text', '#1c2430'], ['Quiet text', '#525c69'], ['Line', '#e3e6ea']];
const ROOMS = [[Search, 'Search'], [Bell, 'Activity'], [Frame, 'Scenes'], [SwatchBook, 'System'], [Compass, 'Direction']] as const;
const LOOKS = [['soft', 'Soft and round', 'Friendly, with full corners'], ['paper', 'Like a newspaper', 'Serif headings, square corners'], ['bold', 'Big and plain', 'Heavy headings, thick lines']];
const LOG = [['flipbook', 'start a round: Settings, 3 designs'], ['Read', 'design-brief.md, board.json, tokens.css'], ['Write', 'a/Settings.tsx'], ['Write', 'b/Settings.tsx'], ['Write', 'c/Settings.tsx'], ['flipbook', 'check: no problems found']];
const BITS = ':is(.site-ex-nav > *, h4, h5, .site-ex-field, .site-ex-switch, .site-ex-button, .site-ex-split > nav > *, figure)';
const HEADER = 64;
const SHEETS = ['board', 'color', 'make', 'done'];
const sheetOf = (step: number) => (step < 2 ? 0 : step < 3 ? 1 : step < 6 ? 2 : 3);

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const on = (yes: boolean) => yes || undefined;
const Shot = ({ children }: { children: ReactNode }) => <span className="site-shot"><span>{children}</span></span>;
const LookCard = ({ look }: { look: string }) => <span className="site-lookcard" data-look={look}><b>Aa</b><i>Save</i><u /></span>;

type Box = { x: number; y: number; w: number; h: number };

function App({ now }: { now: Moment }) {
  const { step, pinned, accent, typed, lines, drawn, at, noting, noted, wide, approved } = now;
  const [name, value] = ACCENTS[accent];
  const view = step === 1 ? 'direction' : step === 2 || step === 3 ? 'tokens' : 'round';
  const room = view === 'direction' ? 'Direction' : view === 'tokens' ? 'System' : 'Scenes';
  const stage = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<Box | null>(null);
  useLayoutEffect(() => {
    const s = stage.current;
    const save = s?.querySelector(`[data-id="${at}"] [data-at="save"]`)?.getBoundingClientRect();
    if (!s || !save || !noting) return setSpot(null);
    const all = s.getBoundingClientRect();
    const k = all.width / s.offsetWidth;
    setSpot({ x: (save.left - all.left) / k, y: (save.top - all.top) / k, w: save.width / k, h: save.height / k });
  }, [at, noting, wide]);
  const design = (id: typeof at) => <Settings of={id} wide={wide && id === 'b'} />;
  return (
    <>
      <div className="site-win" data-view={view} data-away={on(step === 3)}>
        <div className="site-rail">
          <Mark />
          {ROOMS.map(([Icon, label]) => <span key={label} data-on={on(label === room)}><Icon />{label}</span>)}
          <i />
          <span><CircleHelp />Help</span>
          <span><Cog />Settings</span>
        </div>

        <div className="site-list">
          <strong>{room}</strong>
          {view === 'direction' && <div className="site-sheets">{['Product', 'Design brief', 'Rules', 'Mood board'].map((x) => <p key={x} data-on={on(x === 'Mood board')}>{x}</p>)}</div>}
          {view === 'tokens' && <div className="site-sheets">{['Color', 'Type', 'Shape and space', 'Motion and depth'].map((x) => <p key={x} data-on={on(x === 'Color')}>{x}</p>)}</div>}
          {view === 'round' && (
            <div className="site-tiles">
              <small>{approved ? 'Approved' : 'In play'}</small>
              <div data-on data-look="paper"><Shot>{design(at)}</Shot>Settings</div>
              {!approved && <small>Approved</small>}
              <div><Shot><Posts /></Shot>Posts</div>
            </div>
          )}
        </div>

        <div className="site-main">
          {view === 'direction' && (
            <>
              <strong>Mood board</strong>
              <div className="site-board">
                <figure data-pin="shop"><span><i /><i /><i /></span>The shop’s own front</figure>
                <figure data-pin="stamp"><span><i>10c</i></span>Old postage stamps</figure>
                <figure data-empty={on(!pinned)}>{pinned ? <><span data-to="slot"><LookCard look="paper" /></span>Like a newspaper</> : <span data-to="slot"><Pin />Pin a look here</span>}</figure>
              </div>
            </>
          )}
          {view === 'tokens' && (
            <>
              <strong>Color</strong>
              <div className="site-colors">{[['Accent', value], ...COLORS].map(([label, hex]) => <p key={label}><i style={{ background: hex }} /><b>{label}</b>{hex}</p>)}</div>
              <small>Posts, one of the screens that uses them</small>
              <div className="site-live"><Shot><Posts /></Shot></div>
            </>
          )}
          {view === 'round' && (
            <>
              <div className="site-main-head"><strong>Settings</strong><span>{PLANS[at].name}</span>{step === 6 && !noting && <em><MessageSquare />Click what you want to change</em>}</div>
              <div className="site-stage" ref={stage} data-to="stage" data-look="paper" data-blank={on(step === 4 && !drawn)}>
                <Pile ids={PICKS} at={at} draw={(id) => <Shot>{design(id)}</Shot>} />
                {step === 4 && !drawn && <p><LoaderCircle />Waiting for the first design</p>}
                {step === 6 && noting && spot && <i className="site-spot" style={{ insetInlineStart: spot.x, insetBlockStart: spot.y, inlineSize: spot.w, blockSize: spot.h }} />}
                {step === 6 && noting && spot && (
                  <div className="site-note" style={{ insetInlineStart: `min(${spot.x}px, 100% - 17rem)`, insetBlockEnd: `calc(100% - ${spot.y}px + 0.75rem)` }}>
                    <p>{NOTE.slice(0, noted)}{noting === 'open' && <i />}</p>
                    {noting === 'done' ? <span><Check />Done. It fills the column now.</span> : <b data-to="send">{noting === 'sent' ? <><LoaderCircle />Working</> : 'Send'}</b>}
                  </div>
                )}
                {approved && <span className="site-stamp"><Check />Approved</span>}
              </div>
              <div className="site-strip">
                <span data-to="prev"><ChevronLeft /></span>
                <span data-to="next"><ChevronRight /></span>
                {PICKS.map((id, i) => <span key={id} data-thumb data-look="paper" data-away={on(i >= drawn)} data-on={on(id === at)}><Shot>{design(id)}</Shot><b>{id === 'a' && <ThumbsUp />}{id.toUpperCase()}</b></span>)}
                <span data-approve data-to="approve"><Check />{approved ? 'Approved' : `Approve ${at.toUpperCase()}`}</span>
              </div>
            </>
          )}
        </div>

        <div className="site-side">
          {view === 'direction' && (
            <>
              <strong>Explore ideas</strong>
              <div className="site-looks">{LOOKS.map(([id, label, about]) => <div key={id} data-on={on(pinned && id === 'paper')}><span data-to={id === 'paper' ? 'look' : undefined}><LookCard look={id} /></span><b>{label}</b><small>{about}</small></div>)}</div>
            </>
          )}
          {view === 'tokens' && (
            <>
              <strong>Accent</strong>
              <p>The main button, a switch that is on, the active tab.</p>
              <div className="site-now"><i /><b>{value}<small>{name}</small></b></div>
              <div className="site-swatches">{ACCENTS.map(([label, hex], i) => <i key={label} data-to={`color${i}`} data-on={on(i === accent)} style={{ background: hex }} />)}</div>
            </>
          )}
          {view === 'round' && (
            <>
              <strong>{PLANS[at].name}</strong>
              <p>{PLANS[at].about}</p>
              {approved ? <><small>Saved in your project</small><p><FileCode2 />.flipbook/pages/Settings</p></> : at === 'a' && <p data-best><ThumbsUp /><span><b>Your agent would pick this one.</b> With four settings, one page is enough.</span></p>}
              <small>From your mood board</small>
              <p>Like a newspaper</p>
            </>
          )}
        </div>
      </div>

      {(step === 3 || step === 4) && (
        <div className="site-term" data-aside={on(step === 4)} data-to="term">
          <header><i /><i /><i /><Logo of="Claude Code" /><b>Claude Code</b></header>
          <div>
            <p><b>&gt;</b> {ASK.slice(0, typed)}{step === 3 && <i />}</p>
            {LOG.slice(0, lines).map(([tool, what]) => <p key={what}><u /><b>{tool}</b> {what}</p>)}
            {lines > LOG.length && <p>Three designs ready. I’d pick A.</p>}
          </div>
          {step === 3 && <footer><b data-to="enter" data-on={on(typed === ASK.length)}>Enter<CornerDownLeft /></b></footer>}
        </div>
      )}
      <span className="site-fly" data-fly><LookCard look="paper" /></span>
    </>
  );
}

export function Tour({ at, flippy }: { at?: number; flippy: RefObject<FlippyHandle | null> }) {
  const [now, setNow] = useState(() => frameAt(at ?? 0));
  const [size, setSize] = useState({ zoom: 0.8, small: false, column: false, high: 499, pad: 36, top: HEADER, stick: 300 });
  const track = useRef<HTMLOListElement>(null);
  const whole = useRef<HTMLDivElement>(null);
  const desk = useRef<HTMLDivElement>(null);
  const mover = useRef<HTMLDivElement>(null);
  const seen = useRef<Record<string, Box>>({});
  const sized = useRef(size);
  sized.current = size;

  const progress = useCallback(() => {
    if (at !== undefined) return at;
    const line = sized.current.stick + 24;
    const parts = [...track.current!.children].map((el) => el.getBoundingClientRect());
    const i = parts.findLastIndex((r) => r.top <= line);
    return i < 0 ? 0 : Math.min(LAST, i + Math.min(0.999, (line - parts[i].top) / parts[i].height));
  }, [at]);

  const paint = useCallback(() => {
    const el = desk.current;
    if (!el) return;
    const p = progress();
    const next = frameAt(p);
    setNow((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));

    const all = el.getBoundingClientRect();
    const k = all.width / (sized.current.small ? 400 : 1152);
    for (const to of el.querySelectorAll<HTMLElement>('[data-to], [data-id="b"] [data-at="save"]')) {
      const r = to.getBoundingClientRect();
      seen.current[to.dataset.to ?? 'save'] = { x: (r.left - all.left) / k, y: (r.top - all.top) / k, w: r.width / k, h: r.height / k };
    }

    const { from, to, t } = flightOf(p);
    const place = (key: string, scale: number) => {
      const b = seen.current[key];
      if (!b) return null;
      const [w, h] = [all.width / k, all.height / k];
      const s = 72 * (sized.current.small ? Math.min(1.1, scale) : scale);
      if (key === 'term') return { x: b.x + b.w - s - 24, y: b.y - s * 0.86, s };
      if (key === 'stage') return { x: b.x + b.w - s * 1.1, y: b.y + b.h - s * 0.72, s };
      return { x: Math.min(w - s * 0.9, b.x + b.w - s * 0.2), y: Math.min(h - s * 0.8, b.y + b.h - s * 0.3), s };
    };
    const b = place(to[0], to[1]) ?? place(from[0], from[1]);
    const a = place(from[0], from[1]) ?? b;
    if (a && b) {
      const u = calm() ? Math.round(t) : ease(t);
      const far = Math.hypot(b.x - a.x, b.y - a.y);
      const up = calm() || far < 4 ? 0 : (18 + far * 0.2) * Math.sin(Math.PI * t);
      const push = calm() ? 0 : pressAt(p);
      const turn = calm() || far < 4 ? 0 : Math.sign(b.x - a.x) * 10 * Math.sin(2 * Math.PI * t);
      mover.current!.style.transform = `translate(${blend(a.x, b.x, u)}px, ${blend(a.y, b.y, u) - up}px) scale(${blend(a.s, b.s, u) / 72}) translate(36px, 72px) rotate(${turn}deg) scale(${1 + push * 0.1}, ${1 - push * 0.18}) translate(-36px, -72px)`;
    }

    const fly = el.querySelector<HTMLElement>('[data-fly]')!;
    const [look, slot] = [seen.current.look, seen.current.slot];
    const carried = p >= 1.32 && p < 1.72 && look && slot;
    fly.toggleAttribute('data-up', !!carried);
    if (carried) {
      const raw = (p - 1.32) / 0.4;
      const u = calm() ? Math.round(raw) : ease(raw);
      const far = Math.hypot(slot.x - look.x, slot.y - look.y);
      const lift = calm() ? 0 : (18 + far * 0.2) * Math.sin(Math.PI * raw);
      fly.style.transform = `translate(${blend(look.x, slot.x, u)}px, ${blend(look.y, slot.y, u) - lift}px) rotate(${calm() ? 0 : -7 * Math.sin(Math.PI * raw)}deg)`;
      fly.style.inlineSize = `${blend(look.w, slot.w, u)}px`;
      fly.style.blockSize = `${blend(look.h, slot.h, u)}px`;
    }

    for (const layer of el.querySelectorAll<HTMLElement>('.site-stage .site-pile > div')) {
      const coming = next.step === 4 && layer.dataset.id === next.at && next.drawn > 0;
      const bits = [...layer.querySelectorAll<HTMLElement>(BITS)];
      bits.forEach((bit, i) => {
        const seenBy = coming ? Math.min(1, Math.max(0, next.reveal * (bits.length + 3) - i) / 3) : 1;
        bit.style.opacity = seenBy < 1 ? String(seenBy) : '';
        bit.style.translate = seenBy < 1 && !calm() ? `0 ${(1 - ease(seenBy)) * 18}px` : '';
      });
    }
  }, [progress]);

  useLayoutEffect(() => {
    const view = whole.current!.ownerDocument.defaultView! as Window & typeof globalThis;
    const ruler = view.document.body.appendChild(view.document.createElement('div'));
    ruler.style.cssText = 'position: absolute; inset: 0 auto auto 0; inline-size: 0; block-size: 100svh; visibility: hidden; pointer-events: none;';
    const fit = () => {
      const all = whole.current!.clientWidth;
      const column = all < 1000;
      const width = (desk.current!.parentElement as HTMLElement).clientWidth;
      const tall = Math.min(ruler.offsetHeight, 1088);
      const small = column && width < 700;
      const [w, h] = small ? [400, 528] : [1152, 624];
      const room = column ? Math.max(300, tall - HEADER - 230) : tall - HEADER - 72;
      const pad = small ? 14 : width * 0.05;
      const zoom = Math.min((width - pad * 2) / w, (room - pad * 2.6) / h);
      const high = h * zoom + pad * 2.6;
      const next = { zoom, small, column, high, pad, top: column ? HEADER : HEADER + Math.max(8, (tall - HEADER - high - 28) / 2), stick: column ? HEADER + 12 + high + 52 : HEADER + (tall - HEADER) / 2 - 96 };
      setSize((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    fit();
    const sizes = new view.ResizeObserver(fit);
    sizes.observe(whole.current!);
    sizes.observe(desk.current!.parentElement!);
    view.addEventListener('resize', fit);
    return () => {
      sizes.disconnect();
      ruler.remove();
      view.removeEventListener('resize', fit);
    };
  }, []);

  useLayoutEffect(() => {
    seen.current = {};
    const view = whole.current!.ownerDocument.defaultView!;
    paint();
    view.addEventListener('scroll', paint, { capture: true, passive: true });
    return () => view.removeEventListener('scroll', paint, { capture: true });
  }, [paint, size]);

  useLayoutEffect(() => {
    paint();
    const view = whole.current!.ownerDocument.defaultView!;
    const until = performance.now() + 480;
    let frame = 0;
    const settle = () => {
      paint();
      if (performance.now() < until) frame = view.requestAnimationFrame(settle);
    };
    frame = view.requestAnimationFrame(settle);
    return () => view.cancelAnimationFrame(frame);
  }, [now.step, now.at, now.noting, now.pinned, now.approved, paint]);

  const still = at !== undefined;
  const sheet = sheetOf(now.step);
  return (
    <section className="site-tour" ref={whole} data-part="walkthrough" data-small={on(size.small)} data-column={on(size.column)} data-still={on(still)} aria-label="How it works" style={{ '--ds-stick': `${size.stick}px`, '--ds-top': `${size.top}px`, '--ds-high': `${size.high}px` } as CSSProperties}>
      <ol className="site-steps" ref={track}>
        {TOLD.map(([title, about], i) => (still && i !== now.step ? null : (
          <li key={title} data-side={i % 2 ? 'end' : 'start'} data-on={on(i === now.step)} style={still ? undefined : { '--ds-long': LONG[i] / 100 } as CSSProperties}>
            <div>
              <h2>{title}</h2>
              <p><Say>{about}</Say></p>
            </div>
          </li>
        )))}
      </ol>
      <div className="site-pin">
        <div className="site-room">
          <div className="site-sheaf">{SHEETS.map((of, i) => <div key={of} data-gone={on(i < sheet)} style={{ zIndex: 4 - i, '--ds-under': Math.max(0, i - sheet) } as CSSProperties}><Back of={of} /></div>)}</div>
          <div className="site-desk" ref={desk} inert aria-hidden="true" data-step={now.step} style={{ zoom: size.zoom, '--ds-ex-accent': ACCENTS[now.accent][1] } as CSSProperties}>
            <App now={now} />
            <div className="site-guide"><div ref={mover}><Flippy ref={flippy} /></div></div>
          </div>
        </div>
      </div>
    </section>
  );
}
