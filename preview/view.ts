import { mountDesign, nextFrameName, warmDesigns, type Design } from '../src/designs/client';
import { FRAME_ALLOW, FRAME_SANDBOX, frameUrl } from '../src/designs/address';
import type { Settled } from '../src/designs/wire';
import { cropFrame, frameOn, rebase, startFraming, viewOf } from '../src/preview/frameFit';
import { announceCompiled } from '../src/preview/compiledDesign';
import { subscribeEvents } from '../src/sharedEvents';
import { parsePicture, parseViewAddress, viewDir, VIEW_PREFIX, type ViewAddress } from '../src/viewAddress';
import { isItemKind, isWide, kindOfSection } from '../src/kinds';
import { spoken } from '../src/flipbook/shell/places';
import { showPicture } from './picture';
import { makeRoom } from './windowBar';
import { changesLook, dsImports, filesUrl, fittedHeight, keptDir, printOf, screenHeight, screensOf, type FilesBody, type ViewScreen } from '../src/viewScreens';

const SHAPE = '/view/<components|scenes|shells>/<Name>[/round/<runId>/<variant>]?theme=dark&width=390&height=844&state=<stateId>&shell=0&live=0&tune=<knob>:<value>;<knob>:<value>';
const LIVE_TOPICS = ['tokens', 'standards', 'artifacts', 'runs'];
const COALESCE_MS = 150;
const REFIT_MS = 200;
const DEPTH = 3;
const SETTLE_MOST_MS = 90_000;

const root = document.documentElement;
const room = makeRoom();
const { page, host, high, say } = room;

function newFrame(title: string): HTMLIFrameElement {
  const el = document.createElement('iframe');
  el.name = nextFrameName();
  el.title = title;
  el.setAttribute('sandbox', FRAME_SANDBOX);
  el.allow = FRAME_ALLOW;
  return el;
}

const frame = newFrame('Design');
frame.id = 'frame';
const sheet = document.createElement('div');
sheet.className = 'view-sheet';
sheet.append(frame);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const frames = (n: number) =>
  new Promise<void>((r) => {
    const step = () => (n-- <= 0 ? r() : requestAnimationFrame(step));
    step();
  });
const loaded = (el: HTMLIFrameElement) =>
  new Promise<void>((r) => {
    el.addEventListener('load', () => r(), { once: true });
    el.src = frameUrl();
  });

function problemOf(pathname: string): string {
  if (!pathname.startsWith(VIEW_PREFIX)) return 'This is not a view address.';
  const [section, name, sub, runId] = pathname.slice(VIEW_PREFIX.length).split('/');
  if (!section) return 'The address does not say what kind of design to show.';
  if (!kindOfSection(section)) return `"${section}" is not a kind of design. Use components, scenes or shells.`;
  if (!name) return 'The address does not name a design.';
  if (sub && sub !== 'round') return `After the name, only /round/<runId>/<variant> may follow, not "/${sub}".`;
  if (sub && !runId) return 'A round address needs the round id and the variant, as /round/<runId>/<variant>.';
  return 'The address could not be read.';
}

function showProblem(message: string, design = true) {
  if (design) document.title = 'Not a design · Flipbook';
  sheet.remove();
  const box = document.createElement('main');
  box.className = 'view-problem';
  const title = document.createElement('h1');
  title.textContent = design ? 'Flipbook cannot show this address' : 'Flipbook cannot show this picture';
  const why = document.createElement('p');
  why.textContent = message;
  const shape = document.createElement('p');
  shape.append('A design address looks like ');
  const code = document.createElement('code');
  code.textContent = SHAPE;
  shape.append(code, '.');
  box.append(title, why, ...(design ? [shape] : []));
  host.append(box);
  root.dataset.error = message;
  root.dataset.ready = '1';
}

async function readFiles(url: string): Promise<FilesBody> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const body = await res.json();
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
}

async function readSpec(dir: string, name: string): Promise<{ kind?: unknown; states?: unknown; examples?: unknown } | null> {
  const body = await readFiles(filesUrl(dir, name));
  return body && body.spec && typeof body.spec === 'object' ? body.spec : null;
}

async function fingerprint(dir: string, name: string): Promise<string> {
  const own = await readFiles(filesUrl(dir, name));
  if (!own) return '';
  const parts: Record<string, string> = { own: printOf(own) };
  const shell = own.shell && typeof own.shell === 'object' ? String((own.shell as { name?: unknown }).name || '') : '';
  const queue: { depth: number; files: unknown }[] = [{ depth: 0, files: own.files }];
  if (shell) {
    const body = await readFiles(`/api/files?kind=shell&name=${encodeURIComponent(shell)}`);
    parts[`shell:${shell}`] = printOf(body);
    queue.push({ depth: 1, files: body?.files });
  }
  const seen = new Set<string>();
  while (queue.length) {
    const next = queue.shift()!;
    if (next.depth >= DEPTH) continue;
    for (const used of dsImports(next.files)) {
      if (seen.has(used)) continue;
      seen.add(used);
      const body = await readFiles(`/api/files?kind=component&name=${encodeURIComponent(used)}`);
      parts[`component:${used}`] = printOf(body);
      queue.push({ depth: next.depth + 1, files: body?.files });
    }
  }
  return JSON.stringify(parts);
}

type Slot = { screen: ViewScreen; frame: HTMLIFrameElement; mounted: Design | null; used: boolean; ready: Promise<void> };

function start(addr: ViewAddress) {
  warmDesigns();
  host.prepend(sheet);
  const theme = addr.theme === 'dark' ? 'dark' : 'light';
  const kept = keptDir(new URLSearchParams(location.search).get('dir'));
  const dir = !addr.runId && kept ? kept : viewDir(addr);
  const variant = addr.runId ? String(addr.variant || 'a').toUpperCase() : '';
  document.title = `${addr.name}${variant ? ` · variant ${variant}` : ''} · Flipbook`;
  say([spoken(addr.name), variant && `Variant ${variant}`].filter(Boolean).join(' · '));
  root.dataset.theme = theme;
  if (addr.live === false) root.dataset.still = '';
  if (addr.width) {
    root.dataset.width = String(addr.width);
    frame.style.inlineSize = `${addr.width}px`;
  }

  let draws = 0;
  let wide = false;
  let fitWidth = 0;
  let fitHigh: number | undefined;

  const finish = (id: number, error: string) => {
    if (id !== draws) return;
    if (error) root.dataset.error = error;
    root.dataset.ready = '1';
  };
  const begin = () => {
    const id = ++draws;
    delete root.dataset.ready;
    delete root.dataset.error;
    return id;
  };

  let mounted: Design | null = null;

  const nothing: Settled = { drawn: false, failure: '', height: 0 };
  const settle = async (design: Design | null, id: number): Promise<Settled> => {
    const until = Date.now() + SETTLE_MOST_MS;
    while (design && id === draws && Date.now() < until) {
      const now = await design.settled().catch(() => null);
      if (now) return now;
      await sleep(1000);
    }
    return nothing;
  };

  const matchPaper = async (id: number) => {
    const seen = await mounted?.measure().catch(() => null);
    if (id === draws && seen && !/^(|transparent|rgba\(.*, 0\))$/.test(seen.paper)) document.body.style.background = seen.paper;
  };

  const settleGrid = async (id: number) => {
    const { drawn, failure } = await settle(mounted, id);
    await frames(2);
    if (id !== draws) return;
    if (drawn && !addr.width) await matchPaper(id);
    finish(id, drawn ? failure : 'The design did not draw within 25 seconds.');
  };

  const drawGrid = () => {
    const id = begin();
    const again = mounted !== null;
    mounted?.destroy();
    mounted = null;
    const mode = addr.state ? 'single' : 'grid';
    const width = addr.width || page.clientWidth;
    const high = screenHeight(width);
    let framing = startFraming({ w: width, h: high });
    const place = () => {
      const { crop, float, over } = framing;
      const shown = crop && float ? { ...framing, float: null, crop: { ...crop, top: Math.min(crop.top, float.top), bottom: Math.max(crop.bottom, float.bottom) } } : framing;
      const { y, boxHeight } = cropFrame(framing.base.w, shown);
      frame.style.blockSize = `${viewOf(framing).h}px`;
      if (framing.high) page.style.scrollbarGutter = 'stable';
      if (!crop) return;
      frame.style.marginBlockStart = `${y}px`;
      sheet.style.blockSize = `${boxHeight}px`;
      if ((frame.dataset.over ?? '') !== over) mounted?.set({ over });
      frame.dataset.over = over;
    };
    delete frame.dataset.over;
    place();
    try {
      mounted = mountDesign(frame, {
        dir,
        name: addr.name,
        mode,
        state: addr.state,
        theme,
        vars: addr.vars,
        shell: addr.shell !== false,
        framed: Boolean(addr.width),
        reset: again,
        version: String(Date.now()),
        onSize: (seen) => {
          framing = frameOn(rebase(framing, { w: seen.view.w, h: high }), seen, { grid: mode === 'grid', fixed: true });
          place();
        },
      });
    } catch (e) {
      finish(id, String((e as Error).message || e));
      return;
    }
    settleGrid(id);
  };

  const stack = document.createElement('main');
  stack.className = 'view-screens';
  let slots: Slot[] = [];
  let builtFor = '';

  const screenOf = () => screenHeight(addr.width || page.clientWidth, addr.height || high());

  const build = (list: ViewScreen[]) => {
    for (const slot of slots) slot.mounted?.destroy();
    stack.replaceChildren();
    const labeled = list.length > 1;
    let group = '';
    slots = list.map((screen) => {
      if (labeled && screen.group && screen.group !== group) {
        group = screen.group;
        const head = document.createElement('h2');
        head.className = 'view-group-label';
        head.textContent = group;
        stack.append(head);
      }
      const box = document.createElement('section');
      box.className = 'view-screen';
      if (labeled) {
        const label = document.createElement('span');
        label.className = 'view-screen-label';
        label.textContent = screen.label;
        box.append(label);
      }
      const el = newFrame(labeled ? `Design, ${screen.label}` : 'Design');
      el.setAttribute('scrolling', 'no');
      if (!stack.querySelector('iframe')) el.id = 'frame';
      box.append(el);
      stack.append(box);
      return { screen, frame: el, mounted: null, used: false, ready: loaded(el) };
    });
  };

  const settleWide = async (id: number, screen: number) => {
    const all = await Promise.all(slots.map((slot) => settle(slot.mounted, id)));
    if (id !== draws) return;
    const heights = all.map((one) => fittedHeight(screen, one.height));
    slots.forEach((slot, i) => {
      slot.frame.style.blockSize = `${heights[i]}px`;
    });
    await frames(2);
    if (id !== draws) return;
    stack.style.minBlockSize = '';
    finish(id, all.every((one) => one.drawn) ? (all.find((one) => one.failure)?.failure ?? '') : 'The design did not draw within 25 seconds.');
  };

  const drawWide = async () => {
    const id = begin();
    const spec = addr.state ? null : await readSpec(dir, addr.name);
    if (id !== draws) return;
    const list: ViewScreen[] = addr.state ? [{ id: addr.state, label: addr.state, group: '' }] : screensOf(spec);
    const key = JSON.stringify(list);
    stack.style.minBlockSize = `${stack.offsetHeight}px`;
    if (key !== builtFor) {
      build(list);
      builtFor = key;
    }
    await Promise.all(slots.map((s) => s.ready));
    if (id !== draws) return;
    const screen = screenOf();
    fitWidth = page.clientWidth;
    fitHigh = high();
    const version = String(Date.now());
    try {
      for (const slot of slots) {
        slot.mounted?.destroy();
        slot.mounted = null;
        slot.frame.style.blockSize = `${screen}px`;
        slot.mounted = mountDesign(slot.frame, {
          dir,
          name: addr.name,
          mode: 'single',
          state: slot.screen.id,
          theme,
          vars: addr.vars,
          shell: addr.shell !== false,
          fill: true,
          framed: Boolean(addr.width),
          reset: slot.used,
          version,
          onSize: () => {},
        });
        slot.used = true;
      }
    } catch (e) {
      stack.style.minBlockSize = '';
      finish(id, String((e as Error).message || e));
      return;
    }
    settleWide(id, screen);
  };

  let refitTimer: ReturnType<typeof setTimeout> | undefined;
  const refit = async () => {
    if (!wide || addr.width || !slots.length) return;
    const width = page.clientWidth;
    if (width === fitWidth && high() === fitHigh) return;
    if (root.dataset.ready !== '1') {
      refitSoon();
      return;
    }
    fitWidth = width;
    fitHigh = high();
    const id = begin();
    const screen = screenOf();
    stack.style.minBlockSize = `${stack.offsetHeight}px`;
    for (const slot of slots) slot.frame.style.blockSize = `${screen}px`;
    await frames(2);
    if (id !== draws) return;
    settleWide(id, screen);
  };
  const refitSoon = () => {
    clearTimeout(refitTimer);
    refitTimer = setTimeout(() => void refit(), REFIT_MS);
  };

  let draw: () => void = drawGrid;
  let lastPrint = '';
  let forceNext = false;
  let checks = 0;
  const refresh = async (force: boolean) => {
    if (force) forceNext = true;
    const id = ++checks;
    const print = addr.live === false ? '' : await fingerprint(dir, addr.name);
    if (id !== checks) return;
    if (!forceNext && print && print === lastPrint) return;
    forceNext = false;
    lastPrint = print;
    draw();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pendingForce = false;
  const redrawSoon = (force: boolean) => {
    pendingForce ||= force;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const f = pendingForce;
      pendingForce = false;
      void refresh(f);
    }, COALESCE_MS);
  };
  const relevant = (topics: unknown[]) => topics.some((t) => LIVE_TOPICS.includes(String(t)) && (t !== 'runs' || Boolean(addr.runId)));

  let connected = false;
  const connect = () => {
    subscribeEvents('view', {
      onMessage(raw) {
        const data = raw as Record<string, any>;
        announceCompiled(data);
        if (Array.isArray(data?.topics) && relevant(data.topics)) redrawSoon(changesLook(data.topics));
      },
      onOpen() {
        if (connected) redrawSoon(true);
        connected = true;
      },
    });
  };
  const live = () => {
    if (addr.live !== false) connect();
  };

  const kindNow = async () => {
    if (!addr.runId) return addr.kind;
    const spec = await readSpec(dir, addr.name);
    return isItemKind(spec?.kind) ? spec.kind : addr.kind;
  };

  kindNow().then((kind) => {
    if (!isWide(kind)) {
      void loaded(frame).then(() => {
        void refresh(true);
        live();
      });
      return;
    }
    sheet.replaceWith(stack);
    if (addr.width) stack.style.inlineSize = `${addr.width}px`;
    draw = () => void drawWide();
    wide = true;
    fitWidth = page.clientWidth;
    window.addEventListener('resize', refitSoon);
    void refresh(true);
    live();
  });
}

const addr = parseViewAddress(location.pathname, location.search);
const picture = parsePicture(location.pathname, location.search);
if (addr) start(addr);
else if (picture) showPicture(picture, room, () => showProblem('The picture is not in the mood board’s folder any more.', false));
else showProblem(problemOf(location.pathname));
