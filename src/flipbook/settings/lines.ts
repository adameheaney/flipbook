import type { BackgroundChecks, DesignGuide } from '../../api';
import type { Space, Workspace } from '../shell/live';

export type Usage = {
  total: number;
  categories: { id: string; label: string; detail: string; bytes: number; files: number }[];
  cleanup: { bytes: number; items: { id: string; label: string; count: number; bytes: number }[] };
};

const STEPS: [number, string, number][] = [[1024 ** 3, 'GB', 2], [1024 ** 2, 'MB', 1], [1024, 'KB', 0]];
export function sizeOf(bytes: number): string {
  for (const [step, unit, places] of STEPS) if (bytes >= step) return `${(bytes / step).toFixed(places)} ${unit}`;
  return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`;
}

const browserName = (path: string) => {
  const file = path.split(/[\\/]/).at(-1)!;
  return /edge/i.test(file) ? 'Edge' : /chromium/i.test(file) ? 'Chromium' : /chrome/i.test(file) ? 'Chrome' : file;
};

export function checksLine(c: BackgroundChecks): string {
  if (c.env) return 'Turned off by FLIPBOOK_BROWSER, where Flipbook was started.';
  if (!c.on) return 'Off, so your agent only hears about problems in the code.';
  if (!c.ready && !c.problem && c.browser) return 'Some designs stopped the checks, so Flipbook left them for later. Turn this off and on to try them now.';
  if (c.own && !c.problem) return c.running ? 'Checking a design now.' : 'Flipbook checks them itself, out of sight.';
  if (!c.browser) return 'Flipbook found no browser to use. It needs Edge or Chrome, or the Chromium browser FLIPBOOK_BROWSER names.';
  if (c.problem) return `${c.problem.replace(/\.?$/, '.')} Flipbook tries again in ten minutes or so.`;
  return c.running ? `Checking a design in ${browserName(c.browser)} now.` : `Uses the ${browserName(c.browser)} on this computer.`;
}

export const guideLine = (g: DesignGuide) =>
  g.source === 'workspace'
    ? { title: 'The guide is yours', line: `It is ${g.file ?? 'design-guide.md'} in your workspace. Change it in any editor, or delete it to go back to Flipbook’s.` }
    : { title: 'Make the guide yours', line: 'Copies it into your workspace as design-guide.md, to edit.' };

export const canClean = (u: Usage) => u.cleanup.items.length > 0;
export const storageLine = (u: Usage) => `${sizeOf(u.total)} on this computer. ${canClean(u) ? `${sizeOf(u.cleanup.bytes)} can be cleaned up. Approved designs and their versions stay.` : 'There is nothing to clean up.'}`;

export const otherSpaces = (w: Workspace): Space[] => w.recent.filter((x) => x.path && x.path !== w.current.path);
