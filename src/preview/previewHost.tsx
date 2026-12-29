import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type ComponentType, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { Boundary, Guard } from './crashGuard';
import { watchErrors } from './errorScreens';
import { MotionConfig } from 'motion/react';
import previewCss from '../../preview/preview.css?inline';
import { installPseudoStates, markFocus, clearFocus } from '../../preview/pseudo';
import { layerProps, stageClasses, focusWanted, changedFromOutside, echoedProp, plainValues, pseudosOf, stageKey, forceKey, overrideKey, type Force } from './previewLayers';
import { harnessTheme } from './previewTheme';
import { hearRules, hearSheets, holdStyles, RUNTIME_STYLES, sheetText, slashId, tokensVersion, touchesRuntimeStyle } from './previewStyles';
import { runtimeCopies, type Entry } from './runtimeCopies';
import { createDrawQueue } from './drawQueue';
import { createOpenedFirst } from './openedFirst';
import { isWide, kindOfDirPath, layoutKind } from '../kinds';
import { drawnBeside, whenShown, freezeCopy, placeSnapshot, snapshotBytes, type Frozen, type Snapshot } from './freezeDom';
import { createThumbCache, looseKey, sameRoom, thumbKey, type Room } from './thumbCache';
import { guardClipboard } from '../clipboardGuard';
import { describeLoadFailure, isFetchFailure, lookingUp, plainFailure, type Crash, type LoadFailure } from './loadProblem';
import { COMPILED_EVENT, DesignProblem, filesOfEvent, needsReload, sameModules } from './compiledDesign';
import { causeOf, forgetCompiled, importDesign, loadSource, mergeStyles, signsOf, type LoadedStyle } from './designLoader';
import { designRoom } from './designRoom';
import { packedNow } from './packed';
import { keepInside } from './keepInside';
import type { Mounted, MountHost, MountOptions } from './mountOptions';
import { spotlightIn } from './spotlight';
import { moving } from './reachDom';
import { thumbFit } from './thumbFit';
import { CUE_MOST_MS, entranceIn } from './entrance';
import { trackTimers } from './framePage';
import { createFlowMemory, FlowContext } from '../flowMemory';
import { guardNetwork } from './networkGuard';
import { drawings, type CanvasPage } from './keptDrawings';
import { reduceMotion, whileReduced } from './stillMotion';
import { followPageLook, themeOf, watchTheme } from './pageLook';

guardNetwork(window);

type State = { id: string; label?: string; via?: { pseudo?: string; focus?: string; props?: Record<string, unknown>; shell?: Record<string, unknown> } };

type Frame = { Shell: ComponentType<any>; props: Record<string, unknown> } | { slot: true };
const FrameContext = createContext<Frame | null>(null);
const ShellSlot = () => (
  <div className="pv-shell-slot" data-studio-slot="">
    Page content
  </div>
);
export type { Mounted };

type Example = { id: string; label?: string; props?: Record<string, unknown>; via?: { shell?: Record<string, unknown> } };
type Spec = { kind?: string; states?: State[]; examples?: Example[] };

const asState = (e: Example): State => ({ id: e.id, label: e.label, via: { props: e.props || {}, ...(e.via?.shell ? { shell: e.via.shell } : {}) } });

const withTheme = (Demo: ComponentType<any>, doc: Document) =>
  function Themed(props: Record<string, unknown>) {
    const theme = useSyncExternalStore((changed) => watchTheme(doc, changed), () => themeOf(doc));
    return <Demo {...props} flipbookTheme={theme} flipbookGuard={Guard} />;
  };

const nextTask = () => new Promise<void>((done) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => {
    port1.close();
    done();
  };
  port2.postMessage(0);
});

let drawnLast: Promise<void> = Promise.resolve();
function oneAtATime(tell: (on: boolean) => void, wanted: () => boolean, draw: () => void) {
  const mine = drawnLast.then(async () => {
    if (!wanted()) return;
    tell(true);
    await nextTask();
    try {
      if (wanted()) flushSync(draw);
    } finally {
      tell(false);
    }
  });
  drawnLast = mine.catch(() => {});
  return mine;
}

const { mounted, sync: syncAll, syncSoon, ruleAdded, sheetChanged } = runtimeCopies(document.head, { later: (run, ms) => setTimeout(run, ms), every: (run, ms) => window.setInterval(run, ms), stop: (id) => clearInterval(id) });
let workspaceRoot = '';

type Still = { snap: Snapshot; kind: string | null; page: boolean; pseudo: boolean; root: string; styles: LoadedStyle[]; room: Room; look?: unknown; entries: string[]; signs: string[] };
const stills = createThumbCache<Still>();
const reloaders = new Set<() => void>();
window.addEventListener(COMPILED_EVENT, (e) => {
  if (!filesOfEvent(e).length) return;
  forgetCompiled();
  stills.doubt();
  for (const reload of reloaders) reload();
});

const plain = (opts: MountOptions) => Boolean(opts.thumb && opts.mode === 'single' && !opts.probe && !opts.mapProps && !Object.keys(opts.remembers || {}).length && !Object.keys(opts.props || {}).length && overrideKey(opts.override) === overrideKey({}) && forceKey(opts.force) === forceKey({}));
const lookKey = (opts: MountOptions, state: string, root: string) =>
  thumbKey({ root, dir: opts.dir, name: opts.name, state, version: opts.version, tokensAt: opts.tokensAt || '', theme: opts.theme, vars: opts.vars || {}, mode: opts.mode, fill: Boolean(opts.fill), framed: Boolean(opts.framed), shell: opts.shell !== false });

hearRules(CSSStyleSheet.prototype, (sheet, rule, at) => ruleAdded(sheet as CSSStyleSheet, rule, at));
hearSheets(CSSStyleSheet.prototype, ['deleteRule', 'addRule', 'removeRule'], sheetChanged);
for (const { prototype } of [CSSGroupingRule, CSSStyleRule]) hearSheets(prototype, ['insertRule', 'deleteRule'], sheetChanged);
new MutationObserver((records) => {
  if (records.some(touchesRuntimeStyle)) syncSoon();
}).observe(document.head, { childList: true, subtree: true, characterData: true });

const DRAW_LATE_MS = 100;
const DRAW_SPEND_MS = 8;
const nextFrame = (fn: () => void) => {
  let done = false;
  let painted = 0;
  let late = 0;
  const go = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(painted);
    clearTimeout(late);
    fn();
  };
  painted = requestAnimationFrame(go);
  late = window.setTimeout(go, DRAW_LATE_MS);
};
const draws = createDrawQueue<MountHost>({
  schedule: nextFrame,
  distance: (host) => host.distance(),
  all: () => document.hidden,
  spend: DRAW_SPEND_MS,
});

const openedFirst = createOpenedFirst();

const pseudoOff = new WeakMap<Document, () => void>();
const forcePseudo = (doc: Document) => {
  if (!pseudoOff.has(doc)) pseudoOff.set(doc, installPseudoStates(doc));
};
const dropPseudo = (doc: Document) => {
  pseudoOff.get(doc)?.();
  pseudoOff.delete(doc);
};

function Stage({ Demo, state, base, override, force, example = '', tell }: { example?: string; tell?: (crash: Crash) => void; Demo: ComponentType<any>; state?: State; base: Record<string, unknown>; override?: Record<string, unknown>; force?: Force }) {
  const pseudo = state?.via?.pseudo;
  const { on: focusOn, named } = focusWanted(pseudo, state?.via?.focus, force);
  const ref = useRef<HTMLDivElement>(null);
  const forced = pseudosOf(pseudo, force).length > 0;
  useLayoutEffect(() => {
    const stage = ref.current;
    if (forced && stage) forcePseudo(stage.ownerDocument);
  }, [forced]);
  useEffect(() => {
    const stage = ref.current;
    if (!stage || !focusOn) return;
    const mark = () => markFocus(stage, named);
    mark();
    const Observer = (stage.ownerDocument.defaultView as unknown as { MutationObserver: typeof MutationObserver } | null)?.MutationObserver;
    const seen = Observer ? new Observer(mark) : null;
    seen?.observe(stage, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'tabindex', 'aria-disabled', 'hidden'] });
    return () => {
      seen?.disconnect();
      clearFocus(stage);
    };
  }, [focusOn, named]);
  const frame = useContext(FrameContext);
  const echoed = useRef<Record<string, unknown>>({});
  const outside = useRef<{ values: Record<string, unknown> | null; n: number }>({ values: null, n: 0 });
  const values = plainValues(override || {});
  const was = outside.current.values;
  if (was && changedFromOutside(was, values, {})) {
    if (changedFromOutside(was, values, echoed.current)) outside.current.n += 1;
    echoed.current = {};
  }
  outside.current.values = values;
  const reporting = useMemo(() => {
    const out: Record<string, unknown> = {};
    for (const [name, fn] of Object.entries(override || {})) {
      const prop = typeof fn === 'function' ? echoedProp(name) : null;
      if (prop)
        out[name] = (...args: unknown[]) => {
          echoed.current[prop] = args[0];
          return (fn as (...a: unknown[]) => unknown)(...args);
        };
    }
    return out;
  }, [override]);
  const props = { ...layerProps(base, state?.via?.props, override), ...reporting };
  const demo = (children?: ReactNode) =>
    children === undefined ? (
      <Demo key={outside.current.n} {...props} />
    ) : (
      <Demo key={outside.current.n} {...props}>
        {children}
      </Demo>
    );
  const drawn = !frame ? demo() : 'slot' in frame ? demo(<ShellSlot />) : (
    <frame.Shell {...frame.props} {...(state?.via?.shell || {})}>
      {demo()}
    </frame.Shell>
  );
  return (
    <div ref={ref} className={stageClasses(pseudo, force)} data-id={state?.id} data-shell={frame && !('slot' in frame) ? '' : undefined}>
      <Boundary example={example} tell={tell}>{drawn}</Boundary>
    </div>
  );
}

type Live = { take?: number; current: string | undefined; base: Record<string, unknown>; override?: Record<string, unknown>; force?: Force };

type Store = { get: () => Live; set: (change: Partial<Live>) => void; subscribe: (fn: () => void) => () => void };
function createStore(initial: Live): Store {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (change) => {
      value = { ...value, ...change };
      listeners.forEach((fn) => fn());
    },
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

function App({ Demo, spec, mode, store, fresh, restart, tell }: { tell?: (crash: Crash) => void; Demo: ComponentType<any>; spec: Spec; mode: 'grid' | 'single'; store: Store; fresh?: boolean; restart?: boolean }) {
  const { take = 0, current, base, override, force } = useSyncExternalStore(store.subscribe, store.get);
  const states = spec.states?.length ? spec.states : [{ id: 'default', label: 'Default' }];
  const examples = (Array.isArray(spec.examples) ? spec.examples : []).filter((e) => e && typeof e.id === 'string' && !states.some((s) => s.id === e.id)).map(asState);

  if (mode === 'single') {
    const state = states.find((s) => s.id === current) || examples.find((e) => e.id === current) || states[0];
    const own = stageKey(state.id, examples.includes(state), Boolean(restart));
    return (
      <div className="pv-single" data-kind={layoutKind(spec.kind)}>
        <Stage key={`${fresh ? current : own}|${take}`} Demo={Demo} base={base} override={override} force={force} state={state} example={current} tell={tell} />
      </div>
    );
  }
  const grid = (items: State[]) => (
    <div className="pv-grid" data-kind={layoutKind(spec.kind)}>
      {items.map((item) => (
        <div className="pv-cell" key={item.id} data-cell={item.id}>
          <Stage Demo={Demo} base={base} state={item} />
          <span className="pv-label">{item.label || item.id}</span>
        </div>
      ))}
    </div>
  );
  if (!examples.length) return grid(states);
  return (
    <div className="pv-groups">
      <section className="pv-group">
        <span className="pv-group-label">Examples</span>
        {grid(examples)}
      </section>
      <section className="pv-group">
        <span className="pv-group-label">States</span>
        {grid(states)}
      </section>
    </div>
  );
}

const FREEZE_MIN_MS = 1500;
const FREEZE_QUIET_MS = 600;
const FREEZE_MAX_MS = 5000;
const REDRAWS_MAX = 3;
const ASK_AGAIN_MS = 1000;
const SHOW_MAX_MS = 1500;

export const PREVIEW_DOC = '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>Preview</title></head><body><div id="root"></div></body></html>';

export function mountPreview(host: MountHost, opts: MountOptions): Mounted {
  const { win, doc } = host;
  if (opts.reset || !doc.getElementById('root') || win.location.protocol === 'about:') {
    doc.open();
    doc.write(PREVIEW_DOC);
    doc.close();
  }
  guardNetwork(win as unknown as Window & typeof globalThis, { designsOnly: true });
  guardClipboard(win as unknown as Window);
  reduceMotion(win, Boolean(opts.thumb || opts.probe));
  if (opts.thumb) drawings.keep(win as unknown as CanvasPage);
  const dropTimers = trackTimers(win);
  dropTimers();
  if (opts.fill) doc.documentElement.dataset.fill = '';
  if (opts.thumb) doc.documentElement.dataset.thumb = '';
  doc.documentElement.dataset.mode = opts.mode;
  if (isWide(kindOfDirPath(opts.dir) || '')) doc.documentElement.dataset.kind = 'page';
  const packed = packedNow();
  const tokens = doc.createElement(packed ? 'style' : 'link');
  if (packed) tokens.textContent = packed.tokens;
  else Object.assign(tokens, { rel: 'stylesheet', href: `/api/tokens.css?v=${encodeURIComponent(tokensVersion(opts.version))}` });
  const harness = doc.createElement('style');
  harness.textContent = previewCss;
  const tuned = doc.createElement('style');
  const setVars = (vars: Record<string, string>) => {
    const lines = Object.entries(vars)
      .filter(([name, value]) => /^--[\w-]+$/.test(name) && value && !/[;{}]|\/\*|\*\//.test(value))
      .map(([name, value]) => `${name}: ${value} !important;`);
    tuned.textContent = lines.length ? `*, *::before, *::after { ${lines.join(' ')} }` : '';
  };
  setVars(opts.vars || {});
  doc.head.append(tokens, harness, tuned);
  if (opts.tokensAt && /^v[0-9]+$/.test(opts.tokensAt)) {
    const then = doc.createElement('link');
    then.rel = 'stylesheet';
    then.href = `/api/versions/tokens.css?id=${opts.tokensAt}`;
    tokens.after(then);
  }
  const setFramed = (framed: boolean) => {
    if (framed) doc.documentElement.dataset.framed = '';
    else delete doc.documentElement.dataset.framed;
  };
  setFramed(Boolean(opts.framed));
  const setOver = (over = '') => {
    if (over) doc.documentElement.dataset.over = over;
    else delete doc.documentElement.dataset.over;
  };
  setOver(opts.over);
  harnessTheme(doc, opts.theme);
  const spot = opts.thumb || opts.probe ? null : spotlightIn(win, doc);
  spot?.set(opts.spotlight || '');
  const ownHead = new Set<Element>(Array.from(doc.head.children));
  let varsNow = opts.vars || {};
  let framedNow = Boolean(opts.framed);
  host.wait(true);
  let shown = false;
  let looked = false;
  let cueLate = 0;
  let showLate = 0;
  const show = () => {
    if (shown || dead) return;
    shown = true;
    window.clearTimeout(showLate);
    if (!looked) fit.frameThumb();
    const moves = opts.plays === 'cued' && Boolean(entrance?.plays());
    if (moves) cueLate = window.setTimeout(cue, CUE_MOST_MS);
    else cue();
    host.wait(false, moves);
  };
  let tokensReady = false;
  const tokensIn = packed ? Promise.resolve() : new Promise<void>((done) => {
    for (const end of ['load', 'error']) tokens.addEventListener(end, () => done(), { once: true });
  });
  void tokensIn.then(() => (tokensReady = true));
  let dead = false;
  let page = isWide(kindOfDirPath(opts.dir) || '');
  const state = { dead: () => dead, page: () => page, ready: () => tokensReady, unseen: () => !looked && !shown };
  const fit = thumbFit(win, doc, opts, state);
  const { refit } = fit;
  const shares = { restyled: (own: boolean) => (own ? refit() : fit.recheck()), live: () => root !== null && tree !== null, forced: () => pseudoOff.has(doc) };
  const room = designRoom(host, opts, fit, state);
  void room.first.then(() => (looked = true));
  let drew = () => {};
  const drawnOnce = new Promise<void>((done) => (drew = done));
  Promise.all([tokensIn, drawnOnce, room.first]).then(() => {
    window.requestAnimationFrame(() => window.requestAnimationFrame(show));
  });
  void drawnOnce.then(() => {
    if (!shown) showLate = window.setTimeout(show, SHOW_MAX_MS);
  });

  const store = createStore({ current: opts.state, base: opts.props || {}, override: opts.override, force: opts.force });
  const lead = opts.onLead && ((to: string) => void setTimeout(() => dead || opts.onLead?.(to)));
  (win as Window & { __flipbookLead?: (to: string) => void }).__flipbookLead = lead;
  const memory = opts.remembers ? createFlowMemory(opts.remembers, { kept: opts.onKeep, go: lead }) : null;
  const rootEl = doc.getElementById('root')!;
  const onCaughtError = watchErrors(doc, (boundary) => boundary instanceof Boundary || boundary instanceof Guard);
  let entrance = opts.plays && !opts.thumb && !opts.probe && opts.mode === 'single' ? entranceIn(win, doc, rootEl) : null;
  const cue = () => {
    const was = entrance;
    const plays = was?.plays();
    was?.stop();
    entrance = null;
    window.clearTimeout(cueLate);
    if (dead || !root || !plays) return false;
    flushSync(() => store.set({ take: 1 }));
    was?.release();
    room.replayed();
    return true;
  };
  let root: Root | null = createRoot(rootEl, { onCaughtError });
  let tree: ReactNode = null;
  let drawnAt = 0;
  let freezeTimer = 0;
  let heldStyles: HTMLStyleElement[] = [];
  let liftCopies = () => {};
  let laidOut = false;
  let awaitsLayout = false;
  let redrawing = false;
  let redraws = 0;
  const layout = opts.thumb ? new (win as unknown as typeof globalThis).ResizeObserver(() => {
    laidOut = true;
    if (awaitsLayout) redraw();
    awaitsLayout = false;
  }) : null;
  const freezeSoon = () => {
    if (!opts.thumb || dead || !root || tree === null) return;
    window.clearTimeout(freezeTimer);
    const since = Date.now() - drawnAt;
    freezeTimer = window.setTimeout(() => freeze(), since >= FREEZE_MAX_MS ? 0 : Math.max(FREEZE_QUIET_MS, FREEZE_MIN_MS - since));
  };
  const onceShown = whenShown(win, (late) => {
    if (dead || !root) return;
    if (!late) return freeze(true);
    drawnAt = Date.now();
    room.settle();
    freezeSoon();
  });
  const redraw = whenShown(win, () =>
    drawings.whenRoom(win, () => {
      if (dead) return false;
      redrawing = false;
      root?.unmount();
      root = null;
      wake();
      return true;
    }),
  );
  const rest = () => {
    redrawing = true;
    drawings.rest(win);
  };
  const freeze = (onScreen = false) => {
    freezeTimer = 0;
    if (dead || !root || redrawing) return;
    const early = Date.now() - drawnAt < FREEZE_MAX_MS;
    if (early && doc.fonts && doc.fonts.status !== 'loaded') return freezeSoon();
    if (!laidOut && doc.querySelector('canvas')) {
      awaitsLayout = true;
      return rest();
    }
    if (redraws < REDRAWS_MAX && drawings.refused(win)) {
      redraws += 1;
      rest();
      return redraw();
    }
    drawings.settled(win);
    const beside = drawnBeside(doc.body, rootEl);
    if (!onScreen && (beside.length || moving(doc))) return onceShown();
    fit.lastly();
    const frozen = freezeCopy(rootEl, beside);
    if (!frozen) return;
    keep(frozen);
    const before = Array.from(doc.head.querySelectorAll<HTMLStyleElement>(RUNTIME_STYLES)).map((el) => ({ el, text: sheetText(el) }));
    root.unmount();
    root = null;
    drawings.letGo(win);
    heldStyles = holdStyles(doc, before);
    frozen.place();
    liftCopies = frozen.lift;
  };
  const calmly = (change: () => void) => (opts.thumb ? whileReduced(window, () => flushSync(change)) : change());
  const paint = () => {
    liftCopies();
    liftCopies = () => {};
    const into = (root ??= createRoot(rootEl, { onCaughtError }));
    calmly(() => into.render(tree));
    laidOut = false;
    layout?.disconnect();
    layout?.observe(doc.documentElement);
  };
  const draw = (node: ReactNode) => {
    if (opts.thumb && (tree !== null || copied)) fit.leaveScreen();
    tree = node;
    redraws = 0;
    drawnAt = Date.now();
    paint();
    drew();
    entrance?.begin();
    room.watch();
    room.settle();
    freezeSoon();
  };
  const wake = () => {
    if (dead || tree === null) return;
    if (root) return freezeSoon();
    drawnAt = Date.now();
    for (const el of heldStyles) el.remove();
    heldStyles = [];
    paint();
    freezeSoon();
  };
  const moved = (records: MutationRecord[]) => records.some((r) => r.type !== 'attributes' || r.attributeName !== 'style');
  const seen = (records: MutationRecord[]) => {
    if (!moved(records)) return;
    if (root) refit();
    freezeSoon();
  };
  const changes = new (win as unknown as { MutationObserver: typeof MutationObserver }).MutationObserver(seen);
  if (opts.thumb) {
    rootEl.inert = true;
    changes.observe(doc.body, { childList: true, subtree: true, attributes: true, characterData: true });
  }
  let lastCrash = '';
  const tellCrash = (crash: Crash) => {
    const now = JSON.stringify(crash);
    if (dead || now === lastCrash) return;
    lastCrash = now;
    opts.onCrash?.(crash);
  };
  const fail = (f: LoadFailure, final = true) => {
    if (final) opts.onFail?.(f);
    draw(
      <div className="pv-error pv-failed" role="alert" data-check={f.check}>
        <p className="pv-failed-head">{f.headline}</p>
        {!opts.thumb && f.where ? <p className="pv-failed-where">{f.where}</p> : null}
        {!opts.thumb && f.details ? (
          <details className="pv-failed-more">
            <summary>Details</summary>
            <pre>{f.details}</pre>
          </details>
        ) : null}
      </div>,
    );
  };
  let entry: Entry | null = null;
  let dropLook = () => {};
  let lookNow: unknown;
  let liveGen = -1;
  let whole: Entry | null = null;
  const signNow = () => {
    const now = store.get();
    return JSON.stringify([now.current || '', JSON.stringify(now.base || {}), overrideKey(now.override), forceKey(now.force), memory?.sign() ?? '[]']);
  };
  const plainSign = JSON.stringify([opts.state || '', '{}', overrideKey({}), forceKey({}), '[]']);
  const keyNow = (state: string, root: string) => lookKey({ ...opts, vars: varsNow, framed: framedNow }, state, root);
  const keep = (frozen: Frozen) => {
    const own = entry;
    if (!plain(opts) || !own || own !== whole || !modules.length || !modules.every(Boolean) || liveGen !== stills.generation()) return;
    const state = store.get().current || '';
    if (signNow() !== JSON.stringify([state, '{}', overrideKey({}), forceKey({}), '[]'])) return;
    if (rootEl.querySelector('.pv-error') || Array.from(doc.body.children).some((node) => node !== rootEl)) return;
    if (Array.from(doc.head.children).some((node) => !ownHead.has(node) && !(node.tagName === 'STYLE' && (node as HTMLElement).dataset.from))) return;
    const snap = frozen.snapshot();
    if (!snap) return;
    const kept: Still = { snap, kind: doc.documentElement.dataset.kind ?? null, page, pseudo: pseudoOff.has(doc), root: own.root, styles: own.styles, room: { w: win.innerWidth, h: win.innerHeight }, look: lookNow, entries, signs: modules };
    const bytes = snapshotBytes(snap) + own.styles.reduce((n, s) => n + s.id.length * 2, 0);
    stills.set(keyNow(state, own.root), looseKey(opts.dir, opts.name, state, opts.version, opts.theme, varsNow), kept, bytes, own.styles.map((s) => s.text));
  };

  keepInside(doc, lead);

  if (opts.thumb) tokens.addEventListener('load', refit);

  let moduleUrl = '';
  let copied = false;
  let entries: string[] = [];
  let modules: string[] = [];
  let loads = 0;
  let leaveTurn = () => {};
  let loading = false;
  let missed = false;
  const loadLive = async () => {
    const load = ++loads;
    whole = null;
    const stale = () => dead || load !== loads;
    loading = true;
    try {
      await drawLive(load, stale);
    } finally {
      if (load === loads) {
        loading = false;
        if (missed) {
          missed = false;
          void reloadLive();
        }
      }
    }
  };
  const drawLive = async (load: number, stale: () => boolean) => {
    lastCrash = '';
    let finished = () => {};
    const turn = new Promise<void>((done) => (finished = done));
    const opened = opts.thumb || opts.probe ? () => {} : openedFirst.opens();
    try {
      if (opts.thumb) await openedFirst.turn();
      if (stale()) return;
      liveGen = stills.generation();
      const { dir, name, version } = opts;
      const { spec, workspace, url, shell, base } = await loadSource(dir, name, version);
      moduleUrl = url;
      workspaceRoot = slashId(workspace?.current?.root || '');
      const wrap = spec?.kind === 'page' && shell && opts.shell !== false && !opts.probe;
      const shellEntry = wrap ? `${base}/shells/${shell.name}/${shell.name}.demo.tsx` : '';
      entries = shellEntry ? [url, shellEntry] : [url];
      modules = [];
      const signs = signsOf(entries);
      void signs.then((now) => load === loads && (modules = now));
      if (opts.thumb && (await sameAsKept(signs, stale))) return;
      if (stale()) return;
      const [design, shellDesign] = await Promise.all([importDesign(url, win), shellEntry ? importDesign(shellEntry, win).catch(() => null) : null]);
      if (stale()) return;
      const mod = design.mod;
      const shellMod = shellDesign?.mod;
      const styles = mergeStyles(design.styles, shellMod?.default && shellDesign ? shellDesign.styles : []);
      const own: Entry = { doc, root: workspaceRoot, styles, ready: false, ...shares };
      entry = own;
      mounted.add(own);
      if (opts.thumb) {
        await new Promise<void>((done) => {
          const leave = draws.add(host, () => {
            done();
            return turn;
          });
          leaveTurn = () => {
            leave();
            done();
          };
        });
        leaveTurn = () => {};
        if (stale()) return;
      }
      own.ready = true;
      syncAll(own);
      dropLook();
      lookNow = mod.flipbookPage;
      dropLook = followPageLook(doc, lookNow);
      if (spec?.kind) doc.documentElement.dataset.kind = layoutKind(spec.kind);
      page = page || isWide(spec?.kind);
      if (!mod.default) return fail(plainFailure(name, `${name}.demo.tsx has no default export.`));
      const Real: ComponentType<any> = mod.flipbookWrapped ? withTheme(mod.default, doc) : mod.default;
      const Shell: ComponentType<any> | undefined = shellMod?.default && shellMod.flipbookWrapped ? withTheme(shellMod.default, doc) : shellMod?.default;
      const Demo = opts.mapProps ? (props: Record<string, unknown>) => <Real {...opts.mapProps!(props)} /> : Real;
      const tree = (
        <MotionConfig reducedMotion={opts.thumb || opts.probe ? 'always' : 'user'}>
          <FrameContext.Provider value={Shell ? { Shell, props: shell!.props || {} } : spec?.kind === 'shell' ? { slot: true } : null}>
            <FlowContext.Provider value={memory}>
              <App Demo={Demo} spec={spec || {}} mode={opts.mode} store={store} fresh={opts.thumb} restart={opts.restart} tell={tellCrash} />
            </FlowContext.Provider>
          </FrameContext.Provider>
        </MotionConfig>
      );
      if (host.drawing) await oneAtATime(host.drawing, () => !stale(), () => draw(tree));
      else draw(tree);
      if (stale()) return;
      if (design.whole && (!shellEntry || shellDesign?.whole)) whole = own;
      opts.onFail?.(null);
      if (opts.thumb) doc.fonts?.ready.then(refit, () => {});
    } catch (e) {
      if (stale()) return;
      if (e instanceof DesignProblem) return fail(describeLoadFailure(opts.name, e.message, e.problem, opts.dir));
      const raw = String((e as Error)?.message || e);
      if (!moduleUrl || !isFetchFailure(raw)) return fail(describeLoadFailure(opts.name, raw, null, opts.dir));
      fail(lookingUp(opts.name, raw), false);
      const problem = await causeOf(moduleUrl);
      if (!stale()) fail(describeLoadFailure(opts.name, raw, problem, opts.dir));
    } finally {
      finished();
      opened();
    }
  };

  let cached = false;
  let wentLive = false;
  const fromCache = (): boolean => {
    if (!plain(opts) || !workspaceRoot) return false;
    const hit = stills.get(keyNow(opts.state || '', workspaceRoot));
    if (!hit || hit.root !== workspaceRoot || !sameRoom({ w: win.innerWidth, h: win.innerHeight }, hit.room)) return false;
    const own: Entry = { doc, root: hit.root, styles: hit.styles, ready: true, ...shares };
    dropLook();
    lookNow = hit.look;
    dropLook = followPageLook(doc, lookNow);
    const kindWas = doc.documentElement.dataset.kind;
    entry = own;
    mounted.add(own);
    syncAll(own);
    if (hit.kind) doc.documentElement.dataset.kind = hit.kind;
    else delete doc.documentElement.dataset.kind;
    const rescroll = placeSnapshot(rootEl, hit.snap);
    if (!rescroll) {
      mounted.delete(own);
      entry = null;
      if (kindWas === undefined) delete doc.documentElement.dataset.kind;
      else doc.documentElement.dataset.kind = kindWas;
      return false;
    }
    void tokensIn.then(() => !dead && rescroll());
    page = page || hit.page;
    if (hit.pseudo) forcePseudo(doc);
    cached = copied = true;
    entries = hit.entries;
    modules = hit.signs;
    opts.onFail?.(null);
    tellCrash({ example: opts.state || '', said: '' });
    drew();
    room.known();
    room.watch();
    room.settle();
    doc.fonts?.ready.then(() => {
      refit();
      if (!dead) rescroll();
    }, () => {});
    return true;
  };
  const sameAsKept = async (signs: Promise<string[]>, stale: () => boolean) => {
    const older = plain(opts) && tree === null && signNow() === plainSign ? stills.older(keyNow(opts.state || '', workspaceRoot)) : undefined;
    if (!older || !sameModules(older.entries, entries)) return false;
    const now = await signs;
    if (stale() || liveGen !== stills.generation() || signNow() !== plainSign) return false;
    if (!stills.sure(keyNow(opts.state || '', workspaceRoot), (kept) => sameModules(kept.signs, now)) || !fromCache()) return false;
    wentLive = false;
    return true;
  };
  const reloadLive = async (asked = false) => {
    if (dead || !(wentLive || cached)) return;
    if (loading) {
      missed = true;
      return;
    }
    if (!entries.length) return;
    const gen = stills.generation();
    const now = await signsOf(entries);
    if (dead || loading) return;
    if (cached && !asked && now.includes('')) return void window.setTimeout(() => void reloadLive(true), ASK_AGAIN_MS);
    if (!needsReload(modules, now)) {
      if (gen !== stills.generation()) return;
      if (liveGen >= 0) liveGen = gen;
      stills.sure(keyNow(store.get().current || '', workspaceRoot), (kept) => sameModules(kept.entries, entries) && sameModules(kept.signs, now));
      return;
    }
    if (cached) return goLive();
    leaveTurn();
    if (entry) mounted.delete(entry);
    entry = null;
    void loadLive();
  };
  const reload = () => void reloadLive();
  reloaders.add(reload);
  const goLive = () => {
    if (wentLive || dead) return;
    wentLive = true;
    cached = false;
    if (entry) mounted.delete(entry);
    entry = null;
    void loadLive();
  };
  const stir = () => {
    if (cached && signNow() !== plainSign) goLive();
    else wake();
  };
  const change = (patch: Partial<Live>) => {
    calmly(() => store.set(patch));
    stir();
    room.remeasure();
  };
  if (!fromCache()) goLive();

  return {
    setState: (id) => change({ current: id }),
    setProps: (props) => change({ base: props }),
    setOverride: (override) => change({ override }),
    setForce: (force) => change({ force }),
    setVars: (vars) => {
      setVars(vars);
      varsNow = vars;
      fit.changed();
      room.remeasure();
    },
    setRemembers: (values) => {
      if (!memory) return;
      calmly(() => memory.fill(values));
      stir();
      room.remeasure();
    },
    setOver,
    setSpotlight: (part) => spot?.set(part),
    cue,
    playing: room.playing,
    setFramed: (framed) => {
      setFramed(framed);
      framedNow = framed;
      fit.changed();
      room.remeasure();
    },
    destroy: () => {
      dead = true;
      reloaders.delete(reload);
      leaveTurn();
      window.clearTimeout(freezeTimer);
      window.clearTimeout(cueLate);
      window.clearTimeout(showLate);
      entrance?.stop();
      dropPseudo(doc);
      changes.disconnect();
      fit.stop();
      dropLook();
      spot?.stop();
      dropTimers();
      room.stop();
      if (entry) mounted.delete(entry);
      const last = root;
      root = null;
      layout?.disconnect();
      queueMicrotask(() => {
        last?.unmount();
        drawings.letGo(win);
      });
    },
  };
}
