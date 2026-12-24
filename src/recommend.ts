import type { Run } from './types';

type Recommended = { variant: string; why: string };
type Recommends = Pick<Run, 'recommend' | 'recommends' | 'decisions' | 'variants'>;

const isReady = (run: Pick<Run, 'variants'>, id: string) => run.variants.some((v) => v.id === id && v.status === 'ready');

function shown(run: Pick<Run, 'variants'>, rec: Recommended | null | undefined, among: string[]): Recommended | null {
  const variant = rec?.variant?.toLowerCase();
  if (!variant || !among.includes(variant) || !isReady(run, variant) || among.filter((id) => isReady(run, id)).length < 2) return null;
  return { variant, why: (rec?.why || '').trim() };
}

export function recommendsOf(run: Recommends): Record<string, Recommended> {
  const out: Record<string, Recommended> = {};
  for (const d of run.decisions || []) {
    const rec = shown(run, run.recommends?.[String(d.n)] || run.recommend, d.options);
    if (rec) out[String(d.n)] = rec;
  }
  return out;
}

export function recommendedOf(run: Recommends): Recommended | null {
  const picks = Object.values(recommendsOf(run));
  if (picks.length) return picks[0];
  return shown(run, run.recommend, run.variants.map((v) => v.id));
}
