import { inDesktop } from '../src/flipbook/shell/desktop';

type Overlay = { visible: boolean };
const ownBar = () => inDesktop() && Boolean((navigator as unknown as { windowControlsOverlay?: Overlay }).windowControlsOverlay?.visible);

export type Room = { page: HTMLElement; host: HTMLElement; high: () => number | undefined; say: (words: string) => void };

export function makeRoom(): Room {
  if (!ownBar()) return { page: document.documentElement, host: document.body, high: () => undefined, say: () => {} };
  void import('@fontsource-variable/figtree/index.css');
  document.documentElement.dataset.bar = '';
  const color = document.createElement('meta');
  color.name = 'theme-color';
  color.content = matchMedia('(prefers-color-scheme: dark)').matches ? '#1c1d20' : '#e7e8eb';
  document.head.append(color);
  const bar = document.createElement('header');
  bar.className = 'view-bar';
  const words = document.createElement('span');
  words.textContent = 'Flipbook';
  bar.append(words);
  const page = document.createElement('div');
  page.className = 'view-page';
  document.body.prepend(bar, page);
  return { page, host: page, high: () => page.clientHeight, say: (text) => void (words.textContent = text) };
}
