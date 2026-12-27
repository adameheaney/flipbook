import { hexOf, inDesktop } from '../src/flipbook/shell/desktop';
import { createTheme } from '../src/flipbook/shell/theme';

type Overlay = { visible: boolean };
const ownBar = () => inDesktop() && Boolean((navigator as unknown as { windowControlsOverlay?: Overlay }).windowControlsOverlay?.visible);

export type Room = { page: HTMLElement; host: HTMLElement; high: () => number | undefined; say: (words: string) => void };

export function makeRoom(): Room {
  if (!ownBar()) return { page: document.documentElement, host: document.body, high: () => undefined, say: () => {} };
  void import('@fontsource-variable/figtree/index.css');
  document.documentElement.dataset.bar = '';
  const color = document.createElement('meta');
  color.name = 'theme-color';
  document.head.append(color);
  const bar = document.createElement('header');
  bar.className = 'view-bar';
  const words = document.createElement('span');
  words.textContent = 'Flipbook';
  bar.append(words);
  const page = document.createElement('div');
  page.className = 'view-page';
  document.body.prepend(bar, page);
  const tell = () => void (color.content = hexOf(getComputedStyle(bar).backgroundColor));
  createTheme(bar, localStorage, matchMedia('(prefers-color-scheme: dark)')).subscribe(tell);
  tell();
  return { page, host: page, high: () => page.clientHeight, say: (text) => void (words.textContent = text) };
}
