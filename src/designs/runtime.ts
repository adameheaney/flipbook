import { wakeOnChange } from './clock';
import { shownDesigns } from './startClock';
import { announceCompiled } from '../preview/compiledDesign';
import { calm } from '../preview/calm';
import { dueWithin, watchDue } from '../preview/framePage';
import { untilFilled } from '../preview/filled';
import { shouldForwardKey } from '../preview/previewFrame';
import { pointingIn } from '../preview/pointing';
import { mountPreview, type Mounted } from '../preview/previewHost';
import { reactionsOf, type Reaction } from '../../preview/pseudo';
import { inFlow, moving } from '../preview/reachDom';
import { comboOf } from '../flipbook/shell/shortcuts';
import { appOrigin } from './address';
import { KEEP } from '../flowMemory';
import { plainValue, readLink, unpackOverride, type FromDesigns, type Look, type Measured, type Mounting, type Settled, type ToDesigns } from './wire';

type Here = { id: number; win: Window; doc: Document; mounted: Mounted; away: number; stop: AbortController; unwake: () => void; unwatch: () => void; watching?: boolean; rest?: Measured; pointing: ReturnType<typeof pointingIn> };

watchDue(window);

const FIND_MS = 5_000;
const DRAW_MS = 25_000;
const STILL_MS = 1_000;
const STILL_QUIET_MS = 120;
const PLAYING_LOOK_MS = 60;
const DRAWN_MS = 100;

const app = appOrigin();
const post = (message: FromDesigns) => window.parent.postMessage(message, app);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const here = new Map<number, Here>();
const dropped = new Set<number>();
const calls = new Map<number, AbortController>();
let combos = new Set<string>();

function frameOf(name: string): Window | null {
  try {
    const win = (window.parent.frames as unknown as Record<string, Window | undefined>)[name];
    return win?.document?.getElementById('root') ? win : null;
  } catch {
    return null;
  }
}

async function findFrame(id: number, name: string): Promise<Window | null> {
  const until = Date.now() + FIND_MS;
  for (;;) {
    const win = frameOf(name);
    if (win || dropped.has(id) || Date.now() > until) return win;
    await sleep(10);
  }
}

const stageIn = (doc: Document) => doc.querySelector('.pv-single > .pv-stage');

function measure({ doc, win }: Here, reacts?: Reaction[]): Measured {
  const stage = stageIn(doc);
  const own = stage ? inFlow(stage, win) : [];
  const boxes = (own.length ? own : [...(stage?.children ?? [])]).map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height);
  const paper = doc.body ? win.getComputedStyle(doc.body).backgroundColor : '';
  if (!stage || !boxes.length) return { w: 0, h: 0, widest: 0, tallest: 0, count: 0, paper, reacts: [] };
  return {
    w: Math.max(...boxes.map((r) => r.right)) - Math.min(...boxes.map((r) => r.left)),
    h: Math.max(...boxes.map((r) => r.bottom)) - Math.min(...boxes.map((r) => r.top)),
    widest: Math.max(...boxes.map((r) => r.width)),
    tallest: Math.max(...boxes.map((r) => r.height)),
    count: boxes.length,
    paper,
    reacts: reacts ?? reactionsOf(stage),
  };
}

function watch(one: Here) {
  one.unwatch();
  one.watching = true;
  let reacts: Reaction[] | undefined;
  let playing = 0;
  const tell = () => {
    clearTimeout(playing);
    const plays = one.mounted.playing();
    if (plays) playing = window.setTimeout(tell, PLAYING_LOOK_MS);
    const rest = plays && one.rest;
    const seen = rest || measure(one, reacts);
    if (!rest && seen.count) reacts = seen.reacts;
    post({ t: 'measured', id: one.id, seen });
  };
  const sizes = new (one.win as unknown as typeof globalThis).ResizeObserver(tell);
  const stage = stageIn(one.doc);
  if (stage) for (const el of [stage, ...stage.children]) sizes.observe(el);
  const later = setTimeout(() => {
    reacts = undefined;
    tell();
  }, 120);
  one.unwatch = () => {
    clearTimeout(later);
    clearTimeout(playing);
    sizes.disconnect();
    one.watching = false;
    one.unwatch = () => {};
  };
}

function bring({ doc }: Here, part: string) {
  const el = doc.querySelector(`[data-part="${CSS.escape(part)}"]`);
  const page = doc.scrollingElement;
  if (!el || !page) return;
  const box = el.getBoundingClientRect();
  if (box.top < 0 || box.bottom > page.clientHeight) page.scrollTop += box.top - 120;
}

const drawnIn = (doc: Document) => Boolean(doc.querySelector('.pv-stage, .pv-error'));
const failureIn = (doc: Document) => {
  const failed = Array.from(doc.querySelectorAll('.pv-error')).find((el) => !el.closest('.pv-stage'));
  return failed ? (failed.getAttribute('data-check') || failed.textContent || '').trim() || 'The design could not load.' : '';
};

async function settled(id: number, signal: AbortSignal): Promise<Settled> {
  const going = () => !signal.aborted && !dropped.has(id);
  const until = Date.now() + DRAW_MS;
  while (going() && Date.now() < until && !(here.has(id) && drawnIn(here.get(id)!.doc))) await sleep(100);
  const one = here.get(id);
  if (!one) return { drawn: false, failure: '', height: 0 };
  const drawn = drawnIn(one.doc);
  await untilFilled(() => [one.doc], going);
  await one.doc.fonts.ready.catch(() => {});
  const stillBy = performance.now() + STILL_MS;
  await calm(one.doc, () => moving(one.doc) || [one.win, window].some((page) => dueWithin(page, stillBy - performance.now())), { quiet: STILL_QUIET_MS, most: STILL_MS });
  return { drawn, failure: failureIn(one.doc), height: one.doc.documentElement.scrollHeight };
}

const probes = () => import('../checks/renderProbe');
const CALLS: Record<string, (args: any[], signal: AbortSignal) => unknown> = {
  settled: ([id], signal) => settled(id, signal),
  measure: async ([id], signal) => {
    const until = Date.now() + FIND_MS;
    while ((!here.has(id) || here.get(id)!.mounted.playing()) && !signal.aborted && Date.now() < until) await sleep(50);
    const one = here.get(id);
    if (!one) throw new Error('That design is gone');
    return measure(one);
  },
  cue: async ([id]) => {
    const one = here.get(id);
    if (!one) return false;
    one.rest = measure(one);
    const replayed = one.mounted.cue();
    if (replayed && one.watching) watch(one);
    if (replayed) await Promise.race([new Promise((drawn) => one.win.requestAnimationFrame(() => one.win.requestAnimationFrame(drawn))), sleep(DRAWN_MS)]);
    return replayed;
  },
  probeAll: async ([target], signal) => (await probes()).probeAll(target, signal),
  probeSample: async (_args, signal) => (await probes()).probeSample(signal),
  probeShowcase: async ([entry, version, looks], signal) => (await probes()).probeShowcase(entry, version, looks, signal),
};

async function call(n: number, what: string, args: unknown[]) {
  const stop = new AbortController();
  calls.set(n, stop);
  try {
    if (!Object.hasOwn(CALLS, what)) throw new Error(`Designs cannot do "${what}"`);
    post({ t: 'answer', n, ok: true, value: await CALLS[what](args as any[], stop.signal) });
  } catch (e) {
    if (!stop.signal.aborted) post({ t: 'answer', n, ok: false, value: String((e as Error)?.message || e) });
  } finally {
    calls.delete(n);
  }
}

const NATIVE_OPEN = 'dialog[open], :popover-open:not([data-spotlight])';
const OTHER_OPEN = '[role="dialog"], [role="alertdialog"], [role="menu"], [aria-haspopup][aria-expanded="true"], [role="combobox"][aria-expanded="true"]';
const somethingOpen = (doc: Document) => Boolean(doc.querySelector(NATIVE_OPEN)) || Array.from(doc.querySelectorAll(OTHER_OPEN)).some((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }));

const ESCAPE = { key: 'Escape', code: 'Escape', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false };

function forwardKeys(id: number, doc: Document) {
  let open = false;
  doc.addEventListener('keydown', (e) => {
    open = e.key === 'Escape' && somethingOpen(doc);
  }, true);
  doc.addEventListener('keydown', (e) => {
    if (!e.isTrusted || !shouldForwardKey(e)) return;
    if (e.key === 'Escape' && open) return;
    const known = combos.has(comboOf(e));
    if (!known && e.key !== 'Escape') return;
    if (known) e.preventDefault();
    const { key, code, ctrlKey, metaKey, shiftKey, altKey, repeat } = e;
    post({ t: 'key', id, press: { key, code, ctrlKey, metaKey, shiftKey, altKey, repeat } });
  });
}

const reportsOf = (id: number) => (name: string, value: unknown) => post({ t: 'report', id, name, value: plainValue(value) });

async function mount(id: number, name: string, away: number, { override, leads, ...opts }: Mounting) {
  const win = await findFrame(id, name);
  if (dropped.delete(id)) return;
  if (!win) return post({ t: 'fail', id, failure: { headline: `${opts.name} can't be drawn: its frame did not open. Reload to try again.`, where: '', details: '', check: 'The frame of a design did not open', lost: true } });
  here.get(id)?.unwake();
  here.get(id)?.pointing.stop();
  const one = { id, win, doc: win.document, away, stop: new AbortController(), unwake: () => {}, unwatch: () => {} } as unknown as Here;
  one.mounted = mountPreview(
    {
      win,
      doc: win.document,
      distance: () => one.away,
      wait: (on, moves = false) => void (on || post({ t: 'shown', id, moves })),
      drawing: (on) => post({ t: 'drawing', id, on }),
    },
    {
      ...opts,
      override: unpackOverride(override, reportsOf(id)),
      onSize: (seen) => post({ t: 'size', id, seen }),
      onFail: (failure) => post({ t: 'fail', id, failure }),
      onCrash: (crash) => post({ t: 'crash', id, crash }),
      onKeep: (key, value) => post({ t: 'report', id, name: `${KEEP}${key}`, value }),
      ...(leads ? { onLead: (to: string) => post({ t: 'went', id, to: readLink(to) }) } : {}),
    },
  );
  one.doc = win.document;
  one.pointing = pointingIn(win, one.doc, { pointed: (seen) => post({ t: 'pointed', id, seen }), tracked: (seen) => post({ t: 'tracked', id, seen }), left: () => post({ t: 'key', id, press: ESCAPE }) });
  here.set(id, one);
  shownDesigns.set(id, one);
  one.unwake = wakeOnChange(win as Window & typeof globalThis, one.doc);
  forwardKeys(id, one.doc);
  let told = 0;
  one.doc.addEventListener('scroll', () => {
    told ||= window.setTimeout(() => {
      told = 0;
      post({ t: 'scrolled', id, top: one.doc.scrollingElement?.scrollTop ?? 0 });
    }, 60);
  });
}

const early = new Map<number, (() => void)[]>();
const later = (id: number, todo: () => void) => void early.set(id, [...(early.get(id) ?? []), todo]);
function look(id: number, next: Look) {
  const one = here.get(id);
  if (!one) return later(id, () => look(id, next));
  const { mounted } = one;
  if (['state', 'props', 'override', 'force', 'vars'].some((key) => key in next)) one.rest = undefined;
  if ('state' in next && next.state) mounted.setState(next.state);
  if ('props' in next) mounted.setProps(next.props ?? {});
  if ('override' in next) mounted.setOverride(unpackOverride(next.override, reportsOf(id)) ?? {});
  if ('force' in next) mounted.setForce(next.force ?? {});
  if ('vars' in next) mounted.setVars(next.vars ?? {});
  if ('framed' in next) mounted.setFramed(Boolean(next.framed));
  if ('over' in next) mounted.setOver(next.over ?? '');
  if ('remembers' in next) mounted.setRemembers(next.remembers ?? {});
  if ('spotlight' in next) mounted.setSpotlight(next.spotlight ?? '');
}

function hear(message: ToDesigns) {
  switch (message.t) {
    case 'mount':
      return void mount(message.id, message.frame, message.away, message.opts).then(() => {
        const todo = early.get(message.id) ?? [];
        early.delete(message.id);
        if (here.has(message.id)) for (const go of todo) go();
      });
    case 'look':
      return look(message.id, message.look);
    case 'drop': {
      const one = here.get(message.id);
      if (!one) return void dropped.add(message.id);
      here.delete(message.id);
      shownDesigns.delete(message.id);
      one.unwatch();
      one.unwake();
      one.pointing.stop();
      return one.mounted.destroy();
    }
    case 'away':
      for (const [id, away] of message.list) {
        const one = here.get(id);
        if (one) one.away = away;
      }
      return;
    case 'bring': {
      const one = here.get(message.id);
      return one && bring(one, message.part);
    }
    case 'scroll': {
      if (!here.has(message.id)) return later(message.id, () => hear(message));
      const page = here.get(message.id)?.doc.scrollingElement;
      if (page) page.scrollTop = message.top;
      return;
    }
    case 'watch': {
      const one = here.get(message.id);
      if (!one) return later(message.id, () => hear(message));
      return message.on ? watch(one) : one.unwatch();
    }
    case 'point':
      return here.get(message.id)?.pointing.point(message.on);
    case 'track':
      return here.get(message.id)?.pointing.track(message.spots);
    case 'keys':
      combos = new Set(message.combos);
      return;
    case 'compiled':
      return void announceCompiled({ compiled: { files: message.files } });
    case 'ping':
      return post({ t: 'pong', n: message.n });
    case 'call':
      return void call(message.n, message.what, message.args);
    case 'stop':
      return calls.get(message.n)?.abort(new Error('The check was stopped'));
  }
}

window.addEventListener('message', (e) => {
  if (e.source === window.parent && e.origin === app) hear(e.data as ToDesigns);
});
post({ t: 'ready' });
