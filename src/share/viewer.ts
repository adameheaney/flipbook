import { DEVICES } from '../devices';
import { openPacked } from '../preview/packed';
import { mountPreview, type Mounted } from '../preview/previewHost';
import { screensOf } from '../viewScreens';
import { FIT, placeIn, stepIn, type ShareFile } from './shareFile';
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
const stage = make('main');
document.body.append(make('header', {}, make('h1', { textContent: file.title }), ...(options.length > 1 ? [group('Options', ...options)] : []), about, states, sizes, group('Theme', ...themes)), stage);

let frame: HTMLIFrameElement | null = null;

function place() {
  if (!frame) return;
  const room = { w: stage.clientWidth, h: stage.clientHeight };
  const { w, h, scale } = placeIn(room, matchMedia('(max-width: 640px)').matches ? FIT : width);
  Object.assign(frame.style, { inlineSize: `${w}px`, blockSize: `${h}px`, insetInlineStart: `${Math.max(0, (room.w - w * scale) / 2)}px`, transform: scale === 1 ? '' : `scale(${scale})` });
}

function listStates() {
  const screens = screensOf(file.sources[file.designs[at].dir].spec as Parameters<typeof screensOf>[0]);
  if (!screens.some((s) => s.id === state)) state = screens[0].id;
  const rowsOf = (label: string) => screens.filter((s) => s.group === label).map((s) => new Option(s.label, s.id, false, s.id === state));
  states.replaceChildren(...[...new Set(screens.map((s) => s.group))].flatMap((label) => (label ? [make('optgroup', { label }, ...rowsOf(label))] : rowsOf(label))));
  states.hidden = screens.length < 2;
}

function draw() {
  const design = file.designs[at];
  root.dataset.theme = theme;
  themes.forEach((el, i) => press(el, (i === 1) === (theme === 'dark')));
  options.forEach((el, i) => press(el, i === at));
  sizes.value = String(width);
  about.textContent = [design.label, design.idea].filter(Boolean).join('. ');
  about.title = design.idea;
  listStates();
  mounted?.destroy();
  frame?.remove();
  frame = make('iframe', { title: design.label || file.title });
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
  frame.allow = 'clipboard-write';
  stage.append(frame);
  place();
  const win = frame.contentWindow!;
  mounted = mountPreview(
    { win, doc: win.document, distance: () => 0, wait: () => {} },
    { dir: design.dir, name: design.name, mode: 'single', state, theme, vars: design.vars, version: String(++draws), fill: true, framed: Boolean(width), restart: design.wide, reset: true, onSize: () => {} },
  );
}

function show(i: number) {
  at = i;
  draw();
}

window.addEventListener('resize', place);
window.addEventListener('keydown', (e) => {
  if (options.length < 2 || e.target instanceof HTMLSelectElement || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'ArrowRight') show(stepIn(at, 1, options.length));
  if (e.key === 'ArrowLeft') show(stepIn(at, -1, options.length));
});
draw();
