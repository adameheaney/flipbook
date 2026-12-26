import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { mountDesign, warmDesigns, type Design } from '../src/designs/client';
import { announceCompiled } from '../src/preview/compiledDesign';
import { drawVars, valuesOf } from '../src/flipbook/tokens/options';
import { SampleSheet } from '../src/flipbook/tokens/SampleSheet';
import { isWide, KINDS } from '../src/kinds';
import { subscribeEvents } from '../src/sharedEvents';
import { viewLabel } from '../src/tokenRound';
import type { Project, Run } from '../src/types';
import type { TokenSetAddress } from '../src/viewAddress';
import { fittedHeight, screenHeight } from '../src/viewScreens';
import { frames, loaded, newFrame, NOT_DRAWN, settle } from './frames';
import type { Room } from './windowBar';

const FOLLOWS = ['tokens', 'artifacts', 'runs'];
const COALESCE_MS = 300;
const SAMPLE_WIDTH = 720;
const LOWEST = 40;
const TALLEST = 4000;

async function read<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('Flipbook could not read this round.');
  return res.json();
}

const facesOf = (css: string) => (css.match(/@font-face\s*\{[^}]*\}/g) ?? []).join('\n');

export async function showTokenSet(addr: TokenSetAddress, { page, host, say }: Room) {
  warmDesigns();
  const root = document.documentElement;
  const tag = addr.variant.toUpperCase();
  document.title = `Tokens · variant ${tag} · Flipbook`;
  say(`Tokens · Variant ${tag}`);
  root.dataset.theme = addr.theme;
  if (!addr.live) root.dataset.still = '';
  const width = addr.width ?? page.clientWidth;
  const stack = document.createElement('main');
  stack.className = 'view-screens';
  stack.style.inlineSize = `${width}px`;
  const fonts = document.createElement('style');
  document.head.append(fonts);
  host.prepend(stack);

  let draws = 0;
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

  const draw = async () => {
    const id = ++draws;
    const going = () => id === draws;
    delete root.dataset.ready;
    delete root.dataset.error;
    try {
      const [{ runs }, project, css] = await Promise.all([read<{ runs: Run[] }>('/api/runs'), read<Project>('/api/project'), fetch('/api/tokens.css', { cache: 'no-store' }).then((r) => (r.ok ? r.text() : ''))]);
      if (!going()) return;
      for (const design of designs) design.destroy();
      sheet?.unmount();
      sheet = null;
      designs = [];
      stack.replaceChildren();
      const run = runs.find((r) => r.id === addr.runId && r.kind === 'tokens');
      const variant = run?.variants.find((v) => v.id === addr.variant);
      if (!run || !variant) throw new Error('There is no such variant of a tokens round.');
      if (variant.status !== 'ready') throw new Error(variant.error || `Variant ${addr.variant} is not finished.`);
      const entries = (run.showcase ?? []).map((entry, i) => ({ entry, part: String(i + 1) })).filter((e) => !addr.part || e.part === addr.part);
      const sample = !addr.part || addr.part === 'sample';
      if (!entries.length && !sample) throw new Error(`This round has no part "${addr.part}". It has ${[...(run.showcase ?? []).map((_e, i) => i + 1), 'sample'].join(', ')}.`);
      fonts.textContent = facesOf(css);
      const failed: string[] = [];
      const version = String(Date.now());
      const waits = entries.map(async ({ entry, part }) => {
        const artifact = project.artifacts.find((a) => a.kind === entry.kind && a.name === entry.name);
        const label = `${part}. ${entry.name}, ${viewLabel(artifact, entry.view)}`;
        const el = box(label);
        if (!artifact?.hasCode) return void failed.push(`${label}: the design is not here any more.`);
        const wide = isWide(entry.kind);
        const lowest = wide ? screenHeight(width) : LOWEST;
        const frame = newFrame(`Design, ${label}`);
        frame.setAttribute('scrolling', 'no');
        frame.style.blockSize = `${lowest}px`;
        el.append(frame);
        await loaded(frame);
        if (!going()) return;
        const design = mountDesign(frame, { dir: `${KINDS[entry.kind].dir}/${entry.name}`, name: entry.name, mode: 'single', state: entry.view, theme: addr.theme, vars: drawVars(run, variant, addr.theme), fill: wide, framed: true, version, onSize: () => {} });
        designs.push(design);
        const seen = await settle(design, going);
        if (!going()) return;
        frame.style.blockSize = `${wide ? fittedHeight(lowest, seen.height) : Math.min(TALLEST, Math.max(LOWEST, Math.ceil(seen.height)))}px`;
        if (!seen.drawn || seen.failure) failed.push(`${label}: ${seen.failure || NOT_DRAWN}`);
      });
      if (sample) {
        const el = document.createElement('div');
        el.style.maxInlineSize = `${SAMPLE_WIDTH}px`;
        box('A sample of everything').append(el);
        sheet = createRoot(el);
        flushSync(() => sheet!.render(<SampleSheet values={valuesOf(run, variant, project.tokens.flat, addr.theme)} />));
      }
      await Promise.all(waits);
      await frames(2);
      if (!going()) return;
      if (failed.length) root.dataset.error = failed.join(' ');
    } catch (e) {
      if (!going()) return;
      const why = document.createElement('p');
      why.className = 'view-problem';
      why.textContent = (e as Error).message;
      stack.replaceChildren(why);
      root.dataset.error = (e as Error).message;
    }
    root.dataset.ready = '1';
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  if (addr.live) {
    subscribeEvents('view', {
      onMessage(raw) {
        const data = raw as Record<string, any>;
        announceCompiled(data);
        if (!Array.isArray(data?.topics) || !data.topics.some((t: unknown) => FOLLOWS.includes(String(t)))) return;
        clearTimeout(timer);
        timer = setTimeout(() => void draw(), COALESCE_MS);
      },
    });
  }
  await draw();
}
