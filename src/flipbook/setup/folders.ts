import { folderSlug } from '../../../server/folderSlug.js';

export type Folder = { name: string; path: string };
export type Listing = { path: string; name: string; parent: string | null; folders: Folder[]; places: (Folder & { kind: 'home' | 'drive' })[]; isRepo: boolean; hasFlipbook: boolean; dataDir: string };
export type Checked = { path: string; name: string; exists: boolean; isFlipbook: boolean; repoLike: boolean; componentCount: number | null; components: string[]; tooBig: boolean };

export function trailOf(dir: string): Folder[] {
  if (!dir) return [];
  const network = dir.startsWith('\\\\');
  const windows = network || /^[a-zA-Z]:/.test(dir);
  const cut = windows ? '\\' : '/';
  const parts = dir.split(/[\\/]+/).filter(Boolean);
  const start = network ? `\\\\${parts[0]}\\${parts[1] ?? ''}` : windows ? parts[0] : '/';
  const steps = [{ name: start, path: start === '/' ? '/' : `${start}\\` }];
  for (const part of parts.slice(network ? 2 : windows ? 1 : 0)) {
    const { path } = steps.at(-1)!;
    steps.push({ name: part, path: `${path.endsWith(cut) ? path : path + cut}${part}` });
  }
  return steps;
}

export function whyNotApp(c: Checked): string {
  if (!c.exists) return 'There’s no folder there. Check the path, or browse for it.';
  if (c.isFlipbook || c.tooBig || c.componentCount) return '';
  return c.repoLike ? 'There are no React components in that folder. Pick the one that holds your app’s code.' : 'There’s no React app in that folder. Pick the one with package.json in it.';
}

export function foundLine(c: Checked): string {
  if (c.tooBig) return 'A big React app. Your agent will find its components';
  if (!c.componentCount) return 'Your folder is open, and your agent will look for components in it';
  return `A React app, with ${c.componentCount} component${c.componentCount === 1 ? '' : 's'}`;
}

export function slugHint(parent: string, name: string) {
  const cut = /^([a-zA-Z]:|\\\\)/.test(parent) ? '\\' : '/';
  return `${parent.replace(/[\\/]+$/, '')}${cut}${folderSlug(name)}`;
}
