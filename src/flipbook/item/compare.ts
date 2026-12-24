import type { Artifact, Kind } from '../../types';
import type { Version } from '../../versions.ts';
import { NOW, type Card, type Example } from '../flip/cards.ts';
import { versionCards } from './history.ts';

export const COMPARE = 'design';
export type Way = 'flip' | 'side' | 'differences';

export function comparedCards(versions: Version[], design: string | undefined, artifact: Artifact | undefined, kind: Kind, name: string): Card[] {
  const was = versions.find((v) => v.id === design);
  if (!was || !artifact?.hasCode) return [];
  const cards = versionCards([was, ...versions.filter((v) => v.live)], artifact, kind, name);
  const before = cards.find((c) => c.id === was.id);
  const now = cards.find((c) => c.id === NOW);
  return before && now ? [{ ...before, tag: 'Design', name: 'What you approved' }, { ...now, tag: 'Your app', name: 'What your app has' }] : [];
}

export function inBoth(now: Example[], design: Example[] | null): Example[] {
  if (!design) return now;
  const had = new Set(design.map((x) => x.id));
  const both = now.filter((x) => had.has(x.id));
  return both.length ? both : now;
}
