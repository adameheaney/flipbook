import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { FRAME_ALLOW, FRAME_SANDBOX, frameUrl } from '../designs/address';
import { mountDesign, nextFrameName, whileUnopened, type Design } from '../designs/client';
import type { KeptValue, Theme } from '../types';
import { cropFrame, fillFrame, frameLook, frameOn, frameThumb, nextFraming, rebase, restartFraming, screenFor, startFraming, thumbFrame, type Framing } from './frameFit';
import type { Crash, LoadFailure } from './loadProblem';
import { useShellHidden } from '../shellView';
import { forceKey, overrideKey as keyOfOverride, type Force } from './previewLayers';

type Props = {
  dir: string;
  name: string;
  mode?: 'grid' | 'single';
  state?: string;
  props?: Record<string, unknown>;
  override?: Record<string, unknown>;
  force?: Force;
  vars?: Record<string, string>;
  spotlight?: string;
  theme: Theme;
  version: string;
  minHeight?: number;
  fill?: boolean;
  thumb?: boolean;
  still?: boolean;
  restart?: boolean;
  plays?: 'shown' | 'cued';
  frameWidth?: number;
  onWait?: (waiting: boolean) => void;
  onFail?: (failure: LoadFailure | null) => void;
  onCrash?: (crash: Crash) => void;
  remembers?: Record<string, KeptValue>;
  onKeep?: (key: string, value: KeptValue) => void;
  onLead?: (to: string) => void;
};

export const TokensAtContext = createContext<string | undefined>(undefined);

const lastHeights = new Map<string, number>();
const lastFramings = new Map<string, Framing>();
const PLACE_MOST_MS = 700;

export function Preview({ dir, name, mode = 'grid', state, props, override, force, vars, spotlight = '', theme, version, minHeight = 64, fill, thumb, still, restart, plays, frameWidth = 0, onWait, onFail, onCrash, remembers, onKeep, onLead }: Props) {
  const tokensAt = useContext(TokensAtContext);
  const passive = Boolean(still || thumb);
  const cues = plays === 'cued' && !fill;
  const [waits, setWaits] = useState(true);
  const [held, setHeld] = useState(cues);
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const handle = useRef<Design | null>(null);
  const [frameName] = useState(nextFrameName);
  const opened = useRef(false);
  const onOpen = useRef(() => {});
  const latest = useRef({ state, props, override, force, vars, spotlight, plays, frameWidth, onWait, onFail, onCrash, remembers, onKeep, onLead });
  latest.current = { state, props, override, force, vars, spotlight, plays, frameWidth, onWait, onFail, onCrash, remembers, onKeep, onLead };
  const varsKey = JSON.stringify(vars || {});
  const propsKey = JSON.stringify(props || {});
  const overrideKey = keyOfOverride(override);
  const forceNow = forceKey(force);
  const remembersKey = JSON.stringify(remembers ?? null);

  const [room, setRoom] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => {
      const [w, h] = [el.clientWidth, fill ? el.clientHeight : 0];
      if (w) setRoom((was) => (was.w === w && was.h === h ? was : { w, h }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fill]);

  const base = fill ? { w: frameWidth || room.w, h: room.h } : screenFor(room.w, frameWidth);
  const [framing, setFraming] = useState(() => startFraming(base));
  useLayoutEffect(() => {
    setFraming((f) => {
      if (thumb) return startFraming(base);
      const next = rebase(f, base);
      return next !== f && f.draw < 0 ? again(next) : next;
    });
  }, [base.w, base.h, thumb]);

  const heightKey = `${name}|${mode}|${mode === 'single' ? state || '' : ''}|${frameWidth}|${passive}`;
  const again = (f: Framing) => (thumb || fill ? restartFraming(f) : nextFraming(f, lastFramings.get(`${heightKey}|${f.base.w}`)));
  useEffect(() => {
    if (thumb || fill || framing.draw < 1 || framing.placing || !framing.seen) return;
    if (lastFramings.size > 2000) lastFramings.clear();
    lastFramings.set(`${heightKey}|${framing.base.w}`, framing);
  }, [framing]);
  useEffect(() => {
    if (!framing.placing) return;
    const late = setTimeout(() => setFraming((f) => ({ ...f, placing: false })), PLACE_MOST_MS);
    return () => clearTimeout(late);
  }, [framing.placing]);

  useEffect(() => {
    if (!cues || !held || waits || framing.placing) return;
    let gone = false;
    void handle.current?.cue().then(() => !gone && setHeld(false));
    return () => {
      gone = true;
    };
  }, [cues, held, waits, framing.placing]);

  const [shellOff] = useShellHidden();
  const shellKey = /^(pages\/|runs\/|versions\/\.view\/(pages|tried)\/)/.test(dir) && shellOff;
  const used = useRef(false);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let mounted: Design | null = null;
    let gone = false;
    setFraming(again);
    let opens = () => {};
    const start = () => {
      if (gone || mounted) return;
      opens();
      mounted = mountDesign(el, {
        dir,
        name,
        mode,
        state: latest.current.state,
        props: latest.current.props,
        override: latest.current.override,
        force: latest.current.force,
        vars: latest.current.vars,
        spotlight: latest.current.spotlight,
        tokensAt,
        theme,
        version,
        fill,
        thumb,
        framed: Boolean(latest.current.frameWidth),
        shell: !shellKey,
        reset: used.current,
        restart,
        plays: latest.current.plays,
        remembers: latest.current.remembers,
        leads: Boolean(latest.current.onLead),
        onKeep: (key, value) => latest.current.onKeep?.(key, value),
        onLead: (to) => latest.current.onLead?.(to),
        onSize: (seen) => setFraming((f) => (thumb ? frameThumb(f, seen, latest.current.frameWidth) : frameOn(f, seen, { tight: passive, grid: mode === 'grid' }))),
        onFail: (failure) => latest.current.onFail?.(failure),
        onCrash: (crash) => latest.current.onCrash?.(crash),
        onWait: (waiting) => {
          if (cues) setHeld(waiting || Boolean(mounted?.moves()));
          setWaits(waiting);
          latest.current.onWait?.(waiting);
        },
      });
      used.current = true;
      handle.current = mounted;
    };
    if (opened.current) start();
    else {
      onOpen.current = start;
      opens = whileUnopened({ name, onFail: (failure) => latest.current.onFail?.(failure) });
    }
    return () => {
      gone = true;
      opens();
      onOpen.current = () => {};
      handle.current = null;
      mounted?.destroy();
    };
  }, [dir, name, mode, version, fill, thumb, passive, tokensAt, theme, shellKey]);

  useEffect(() => {
    setFraming(again);
    if (mode === 'single' && state) handle.current?.set({ state });
  }, [state, mode]);
  useEffect(() => {
    handle.current?.set({ props: props || {} });
  }, [propsKey]);
  useEffect(() => {
    handle.current?.set({ override: override || {} });
  }, [overrideKey]);
  useEffect(() => {
    handle.current?.set({ force: force || {} });
  }, [forceNow]);
  useEffect(() => {
    handle.current?.set({ vars: vars || {} });
  }, [varsKey]);
  useEffect(() => {
    if (remembers) handle.current?.set({ remembers });
  }, [remembersKey]);
  useEffect(() => {
    handle.current?.set({ spotlight });
  }, [spotlight]);
  useEffect(() => {
    handle.current?.set({ framed: Boolean(frameWidth) });
  }, [Boolean(frameWidth)]);
  useEffect(() => {
    handle.current?.set({ over: framing.over });
  }, [framing.over]);

  const lastBox = useRef(0);
  const crop = fill ? null : cropFrame(room.w, framing, minHeight);
  const own = crop && !framing.crop ? Math.max(crop.boxHeight, lastHeights.get(heightKey) || 0) : crop?.boxHeight;
  const boxHeight = framing.placing && lastBox.current ? lastBox.current : own;
  useEffect(() => {
    if (!crop || !framing.crop || framing.placing) return;
    lastBox.current = crop.boxHeight;
    if (lastHeights.size > 2000) lastHeights.clear();
    lastHeights.set(heightKey, crop.boxHeight);
  }, [heightKey, crop?.boxHeight, framing.crop, framing.placing]);

  const placed = crop ?? (thumb && framing.high ? thumbFrame(room, framing) : fillFrame({ box: room, device: frameWidth, need: framing.wide }));
  const frameStyle: CSSProperties = {
    ...(placed.width ? { inlineSize: placed.width } : null),
    ...(placed.height ? { blockSize: placed.height } : null),
    ...frameLook(placed, passive, window.devicePixelRatio),
    ...(passive ? { pointerEvents: 'none' } : null),
  };
  const windowStyle: CSSProperties | undefined = crop ? { insetBlockStart: crop.window.y, insetInlineStart: crop.window.x, inlineSize: crop.window.w, blockSize: crop.window.h, ...(crop.cut ? { clipPath: crop.cut, zIndex: 3 } : null) } : undefined;
  return (
    <div ref={box} className="preview-box" data-fill={fill || undefined} style={crop ? { blockSize: boxHeight } : undefined}>
      <div className="preview-window" data-placing={framing.placing || undefined} data-held={held || undefined} style={windowStyle}>
        <iframe
          ref={frame}
          name={frameName}
          sandbox={FRAME_SANDBOX}
          allow={FRAME_ALLOW}
          className="preview"
          data-wait=""
          title={`${name} preview`}
          style={frameStyle}
          src={frameUrl()}
          onLoad={() => {
            opened.current = true;
            onOpen.current();
          }}
          inert={passive || undefined}
          tabIndex={passive ? -1 : undefined}
        />
      </div>
    </div>
  );
}
