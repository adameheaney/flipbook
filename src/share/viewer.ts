import { DEVICES } from '../devices';
import { hasRoom } from '../flowMemory';
import { leadTo, openPage, startWalk, stepBack, stepOf as pageStep, type Walking } from '../flowSteps';
import { openPacked } from '../preview/packed';
import { frameLook } from '../preview/frameFit';
import { mountPreview, type Mounted } from '../preview/previewHost';
import { screensOf } from '../viewScreens';
import { FIT, pageOn, placeIn, shownState, stepIn, stepOf, walkSays, type SharedDesign, type ShareFile } from './shareFile';
import { CREDIT, HOME, noteSvg } from './credit';
import css from './viewer.css?inline';

const file = JSON.parse(document.getElementById('designs')!.textContent!) as ShareFile;
openPacked(file);

const root = document.documentElement;
const style = document.createElement('style');
style.textContent = css;
document.head.append(style);

let { at, state, theme } = file;
let width = file.width;
let mounted: Mounted | null = null;
let draws = 0;
const { flow } = file;
let kept = flow?.remembers ?? {};
let walk = flow ? startWalk(flow.pages[0].path, kept) : null;

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...inside: Node[]): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  Object.assign(el, props);
  el.append(...inside);
  return el;
};
const group = (label: string, ...inside: Node[]) => {
  const el = make('div', {}, ...inside);
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', label);
  return el;
};
const press = (el: Element, on: boolean) => el.setAttribute('aria-pressed', String(on));

const about = make('span', { className: 'about' });
const options = file.designs.map((d, i) => make('button', { type: 'button', textContent: d.tag, title: d.label, onclick: () => show(i) }));
const states = make('select', { ariaLabel: 'Example', onchange: () => {
  state = states.value;
  mounted?.setState(state);
} });
const sizes = make('select', { ariaLabel: 'Size', className: 'size', onchange: () => {
  width = Number(sizes.value);
  mounted?.setFramed(Boolean(width));
  place();
} }, new Option('Fit the window', String(FIT)), ...DEVICES.map((d) => new Option(`${d.name}, ${d.width} wide`, String(d.width))));
const themes = (['light', 'dark'] as const).map((id) => make('button', { type: 'button', textContent: id === 'light' ? 'Light' : 'Dark', onclick: () => {
  theme = id;
  draw();
} }));
const credit = make('a', { className: 'credit', href: HOME, target: '_blank', rel: 'noopener noreferrer', innerHTML: `${noteSvg(22)}<span>${CREDIT}</span>` });
const back = make('button', { type: 'button', textContent: 'Back a page', onclick: () => move(stepBack(walk!, kept)) });
const again = make('button', { type: 'button', textContent: 'Start over', title: 'Start over, with nothing remembered', onclick: () => {
  kept = {};
  move(openPage({ ...walk!, trail: [] }, flow!.pages[0].path, kept));
} });
const pages = make('select', { ariaLabel: 'Page', onchange: () => move(openPage(walk!, pages.value, kept)) }, ...(flow?.pages ?? []).map((p, i) => new Option(`${i + 1}. ${p.label}`, p.path)));
const word = make('p', { className: 'word' });
word.setAttribute('role', 'status');
const said = make('p', { className: 'said' });
said.setAttribute('role', 'status');
const stage = make('main', {}, ...(flow ? [said, word] : []));
document.body.append(make('header', {}, make('h1', { textContent: file.title }), ...(flow ? [group('Walk through', back, again), pages, about] : [...(options.length > 1 ? [group('Options', ...options)] : []), about, states]), sizes, group('Theme', ...themes), ...(file.credit ? [credit] : [])), stage);

let frame: HTMLIFrameElement | null = null;

function place() {
  if (!frame) return;
  const room = { w: stage.clientWidth, h: stage.clientHeight };
  const { w, h, scale } = placeIn(room, matchMedia('(max-width: 640px)').matches ? FIT : width);
  const { zoom = 1, inlineSize = w } = frameLook({ width: w, height: h, scale, x: 0, y: 0 }, false, devicePixelRatio);
  Object.assign(frame.style, { zoom: String(zoom), inlineSize: `${inlineSize}px`, blockSize: `${h}px`, insetInlineStart: `${Math.max(0, (room.w - w * scale) / 2)}px` });
}

function listStates() {
  const screens = screensOf(file.sources[file.designs[at].dir].spec as Parameters<typeof screensOf>[0]);
  const shown = shownState(screens.map((s) => s.id), state);
  const rowsOf = (label: string) => screens.filter((s) => s.group === label).map((s) => new Option(s.label, s.id, false, s.id === shown));
  states.replaceChildren(...[...new Set(screens.map((s) => s.group))].flatMap((label) => (label ? [make('optgroup', { label }, ...rowsOf(label))] : rowsOf(label))));
  states.hidden = screens.length < 2;
  return shown;
}

function say() {
  if (!flow || !walk) return;
  const page = pageOn(walk, flow.pages);
  word.textContent = walkSays(walk, flow.pages);
  said.textContent = `${flow.pages.indexOf(page) + 1}. ${page.label}`;
  pages.value = page.path;
  back.disabled = walk.trail.length < 2;
}

function move(next: Walking) {
  const moved = pageStep(next) !== pageStep(walk!);
  walk = next;
  if (moved) draw();
  else say();
}

function draw() {
  const page = flow && walk && pageOn(walk, flow.pages);
  if (page) {
    at = page.design;
    state = page.state;
    say();
  }
  const design = file.designs[at] as SharedDesign | undefined;
  const focused = Boolean(page && frame && document.activeElement === frame);
  root.dataset.theme = theme;
  themes.forEach((el, i) => press(el, (i === 1) === (theme === 'dark')));
  options.forEach((el, i) => press(el, i === at));
  sizes.value = String(width);
  mounted?.destroy();
  mounted = null;
  frame?.remove();
  frame = null;
  if (!design) return;
  about.textContent = design.label;
  const shown = listStates();
  const mine = make('iframe', { title: page?.label || design.label || file.title, srcdoc: '<!doctype html>' });
  frame = mine;
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
  frame.allow = 'clipboard-write';
  mine.addEventListener('load', () => {
    if (frame !== mine) return;
    const win = mine.contentWindow!;
    mounted = mountPreview(
      { win, doc: win.document, distance: () => 0, wait: () => {} },
      { dir: design.dir, name: design.name, mode: 'single', state: page ? page.state : states.value || shown, theme, vars: design.vars, version: String(++draws), fill: true, framed: Boolean(width), restart: design.wide, reset: true, onSize: () => {}, ...(page ? { remembers: kept, onKeep: (key, value) => void (frame === mine && hasRoom(kept, key) && (kept = { ...kept, [key]: value })), onLead: (to) => move(leadTo(walk!, flow!.pages, to, kept)) } : {}) },
    );
    win.addEventListener('keydown', step);
    if (focused) mine.focus();
  }, { once: true });
  stage.append(mine);
  place();
}

function show(i: number) {
  at = i;
  draw();
}

function step(e: KeyboardEvent) {
  const by = !flow && options.length > 1 ? stepOf(e) : 0;
  if (by) show(stepIn(at, by, options.length));
}

window.addEventListener('resize', place);
window.addEventListener('keydown', step);
draw();
