import { imageUrl } from '../src/board';
import { createTheme } from '../src/flipbook/shell/theme';
import type { Room } from './windowBar';

export function showPicture({ file, title }: { file: string; title: string }, { host, say }: Room, gone: () => void) {
  createTheme(document.documentElement, localStorage, matchMedia('(prefers-color-scheme: dark)'));
  document.title = `${title} · Flipbook`;
  say(title);
  const img = document.createElement('img');
  img.alt = title;
  img.addEventListener('load', () => void (document.documentElement.dataset.ready = '1'));
  img.addEventListener('error', () => {
    box.remove();
    gone();
  });
  img.src = imageUrl(file);
  const box = document.createElement('main');
  box.className = 'view-picture';
  box.append(img);
  host.prepend(box);
}
