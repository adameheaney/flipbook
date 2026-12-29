import type { Kept } from '../../flowSteps.ts';
import type { Flow, Theme } from '../../types';
import { canShare, designOf } from '../flip/sharing.ts';
import { deviceFor } from './plan.ts';
import type { Shown } from './pages.ts';

export const canShareFlow = (pages: Shown[]) => pages.some((p) => canShare(p.card ?? undefined));

export function flowAsk(flow: Flow, pages: Shown[], { kept, theme, credit }: { kept: Kept; theme: Theme; credit: boolean }) {
  const drawn = [...new Map(pages.filter((p) => canShare(p.card ?? undefined)).map((p) => [p.page.scene, p])).values()];
  return {
    title: flow.name,
    theme,
    credit,
    width: deviceFor(flow.size).width,
    designs: drawn.map((p) => ({ ...designOf(p.card!, { kind: 'page', name: p.page.scene, runId: p.run?.id ?? '', varsOf: () => ({}) }), tag: p.label.slice(0, 20), label: '' })),
    flow: { remembers: kept, pages: pages.map((p) => ({ path: p.page.path, label: p.label, state: p.example, design: drawn.findIndex((d) => d.page.scene === p.page.scene) })) },
  };
}

const count = (n: number, one: string, many: string) => (n === 1 ? `1 page ${one}` : `${n} pages ${many}`);

export function flowNotes(pages: Shown[]): string[] {
  const drawn = pages.filter((p) => canShare(p.card ?? undefined));
  const waiting = drawn.filter((p) => p.state === 'waiting').length;
  const missing = pages.length - drawn.length;
  return [
    ...(waiting ? [`${count(waiting, 'isn’t approved yet and goes', 'aren’t approved yet and go')} in as you see ${waiting === 1 ? 'it' : 'them'} here.`] : []),
    ...(missing ? [`${count(missing, 'isn’t drawn yet, so it isn’t', 'aren’t drawn yet, so they aren’t')} in the file. It says so when someone gets there.`] : []),
  ];
}
