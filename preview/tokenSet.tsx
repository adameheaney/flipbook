import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { mountDesign, warmDesigns, type Design } from '../src/designs/client';
import { fontLines } from '../src/fontLines';
import { announceCompiled } from '../src/preview/compiledDesign';
import { drawVars, valuesOf } from '../src/flipbook/tokens/options';
import { SampleSheet } from '../src/flipbook/tokens/SampleSheet';
import { isWide, KINDS } from '../src/kinds';
import { subscribeEvents } from '../src/sharedEvents';
import { viewLabel } from '../src/tokenRound';
import type { Project, Run } from '../src/types';
import type { TokenSetAddress } from '../src/viewAddress';
import { fittedHeight, screenHeight } from '../src/viewScreens';
import { fingerprint, fitter, frames, loaded, newFrame, NOT_DRAWN, settle } from './frames';
import type { Room } from './windowBar';

const FOLLOWS = ['tokens', 'artifacts', 'runs'];
const COALESCE_MS = 300;
const SAMPLE_WIDTH = 720;
const FONTS_MOST_MS = 3000;

async function read<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('Flipbook could not read this round.');
  return res.json();
}

async function readRound(addr: TokenSetAddress) {
  const [{ runs }, project, css] = await Promise.all([read<{ runs: Run[] }>('/api/runs'), read<Project>('/api/project'), fetch('/api/tokens.css', { cache: 'no-store' }).then((r) => (r.ok ? r.text() : ''))]);
  const run = runs.find((r) => r.id === addr.runId && r.kind === 'tokens');
  const variant = run?.variants.find((v) => v.id === addr.variant);
  if (!run || !variant) throw new Error('There is no such variant of a tokens round.');
  if (variant.status !== 'ready') throw new Error(variant.error || `Variant ${addr.variant} is not finished.`);
  const showcase = run.showcase ?? [];
  const entries = showcase.map((entry, i) => ({ entry, part: String(i + 1), artifact: project.artifacts.find((a) => a.kind === entry.kind && a.name === entry.name) })).filter((e) => !addr.part || e.part === addr.part);
  const sample = !addr.part || addr.part === 'sample';
  if (!entries.length && !sample) throw new Error(`This round has no part "${addr.part}". It has ${[...showcase.map((_e, i) => i + 1), 'sample'].join(', ')}.`);
  const code = addr.live ? await Promise.all(entries.map((e) => fingerprint(`${KINDS[e.entry.kind].dir}/${e.entry.name}`, e.entry.name))) : [];
  const print = JSON.stringify([variant.vars, variant.fullVars, showcase, project.tokens.hash, code]);
  return { run, variant, flat: project.tokens.flat, fonts: fontLines(css), entries, sample, print };
}

export async function showTokenSet(addr: TokenSetAddress, { page, host, say }: Room) {
  warmDesigns();
  const root = document.documentElement;
  const tag = addr.variant.toUpperCase();
  document.title = `Tokens · variant ${tag} · Flipbook`;
  say(`Tokens · Variant ${tag}`);
  root.dataset.theme = addr.theme;
  if (!addr.live) root.dataset.still = '';
  const stack = document.createElement('main');
  stack.className = 'view-screens';
  if (addr.width) {
    root.dataset.width = String(addr.width);
    stack.style.inlineSize = `${addr.width}px`;
  }
  const fonts = document.createElement('style');
  document.head.append(fonts);
  host.prepend(stack);

  let reads = 0;
  let draws = 0;
  let drawn: string | null = null;
  let designs: Design[] = [];
  let sheet: Root | null = null;

  const box = (label: string) => {
    const el = document.createElement('section');
    el.className = 'view-screen';
    const words = document.createElement('span');
    words.className = 'view-screen-label';
    words.textContent = label;
    el.append(words);
    stack.append(el);
    return el;
  };

  const useFonts = async (css: string) => {
    if (fonts.textContent === css) return;
    const loads = new Promise((r) => fonts.addEventListener('load', r, { once: true }));
    fonts.textContent = css;
    if (css.includes('@import')) await Promise.race([loads, new Promise((r) => setTimeout(r, FONTS_MOST_MS))]);
  };

  const draw = async () => {
    const asked = ++reads;
    let id = draws;
    const going = () => id === draws;
    try {
      const { run, variant, flat, fonts: css, entries, sample, print } = await readRound(addr);
      if (asked !== reads || print === drawn) return;
      id = ++draws;
      drawn = print;
      delete root.dataset.ready;
      delete root.dataset.error;
      for (const design of designs) design.destroy();
      sheet?.unmount();
      sheet = null;
      designs = [];
      stack.replaceChildren();
      await useFonts(css);
      if (!going()) return;
      const width = addr.width ?? stack.clientWidth;
      const high = screenHeight(width);
      const failed: string[] = [];
      const version = String(Date.now());
      const waits = entries.map(async ({ entry, part, artifact }) => {
        const label = `${part}. ${entry.name}, ${viewLabel(artifact, entry.view)}`;
        const el = box(label);
        const fails = (why: string) => {
          failed.push(`${label}: ${why}`);
          const said = document.createElement('p');
          said.className = 'view-missing';
          said.textContent = why;
          el.append(said);
        };
        if (!artifact?.hasCode) return fails('This design is not here any more.');
        const wide = isWide(entry.kind);
        const frame = newFrame(`Design, ${label}`);
        frame.setAttribute('scrolling', 'no');
        frame.style.blockSize = `${high}px`;
        const crop = document.createElement('div');
        crop.className = 'view-sheet';
        crop.append(frame);
        el.append(crop);
        await loaded(frame);
        if (!going()) return;
        let design: Design | null = null;
        const onSize = wide ? () => {} : fitter(frame, crop, { w: width, h: high }, { grid: false, set: (look) => design?.set(look) });
        design = mountDesign(frame, { dir: `${KINDS[entry.kind].dir}/${entry.name}`, name: entry.name, mode: 'single', state: entry.view, theme: addr.theme, vars: drawVars(run, variant, addr.theme), fill: wide, framed: Boolean(addr.width), version, onSize });
        designs.push(design);
        const seen = await settle(design, going);
        if (!going()) return;
        if (wide) frame.style.blockSize = `${fittedHeight(high, seen.height)}px`;
        if (seen.drawn && !seen.failure) return;
        crop.remove();
        fails(seen.failure || NOT_DRAWN);
      });
      if (sample) {
        const el = document.createElement('div');
        el.className = 'view-sample';
        el.style.maxInlineSize = `${SAMPLE_WIDTH}px`;
        box('A sample of everything').append(el);
        sheet = createRoot(el);
        flushSync(() => sheet!.render(<SampleSheet values={valuesOf(run, variant, flat, addr.theme)} />));
      }
      await Promise.all(waits);
      await frames(2);
      if (!going()) return;
      if (!sample && failed.length === entries.length) root.dataset.error = failed.join(' ');
    } catch (e) {
      if (asked !== reads) return;
      id = ++draws;
      drawn = null;
      const why = document.createElement('p');
      why.className = 'view-problem';
      why.textContent = (e as Error).message;
      stack.replaceChildren(why);
      root.dataset.error = (e as Error).message;
    }
    root.dataset.ready = '1';
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const drawSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void draw(), COALESCE_MS);
  };
  if (addr.live) {
    let connected = false;
    subscribeEvents('view', {
      onMessage(raw) {
        const data = raw as Record<string, any>;
        announceCompiled(data);
        if (Array.isArray(data?.topics) && data.topics.some((t: unknown) => FOLLOWS.includes(String(t)))) drawSoon();
      },
      onOpen() {
        if (connected) drawSoon();
        connected = true;
      },
    });
    let was = page.clientWidth;
    window.addEventListener('resize', () => {
      if (addr.width || page.clientWidth === was) return;
      was = page.clientWidth;
      drawn = null;
      drawSoon();
    });
  }
  await draw();
}
