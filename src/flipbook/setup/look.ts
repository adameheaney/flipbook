import type { Artifact, Project, Run } from '../../types';
import { openTokenRounds } from '../../status.ts';
import type { Card } from '../flip/cards.ts';
import type { Link, LinkStep } from '../agents/connect.ts';
import type { Values } from '../tokens/options.ts';
import { stepOf, type Begin } from './begin.ts';

export const QUIET = 3 * 60 * 1000;

type Known = Pick<Project, 'artifacts'> & { tokens: Pick<Project['tokens'], 'flat' | 'broken'> };

export const lookSettled = (begin: Begin, making: boolean, needs: boolean) => begin.path === 'new' && stepOf(begin, making).id === 'look' && !needs;

export const needsLook = (project: Known, runs: Pick<Run, 'kind'>[]) => !project.artifacts.length && !project.tokens.flat.length && !project.tokens.broken && runs.every((r) => r.kind === 'tokens');

export const lookRound = (runs: Run[]): Run | undefined => openTokenRounds(runs).find((r) => !r.dismissed && r.variants.some((v) => !v.dropped && !v.dismissed));

export type Phase = 'ask' | 'busy' | 'quiet' | 'cut' | 'pick';
type Signs = { cards?: Card[]; quiet?: boolean; asked: number; waited: number; heard: number; now: number };

export function phaseOf({ cards, quiet, asked, waited, heard, now }: Signs): Phase {
  const patient = now - waited < QUIET;
  if (cards) {
    if (cards.some((c) => c.state === 'ready')) return 'pick';
    if (cards.some((c) => c.state === 'drawing')) return quiet && !patient ? 'quiet' : 'busy';
    return 'cut';
  }
  if (!asked) return 'ask';
  if (heard <= asked) return now - asked < QUIET || patient ? 'ask' : 'quiet';
  return now - heard < QUIET || patient ? 'busy' : 'quiet';
}

export const askForLooks = (name: string) => `Use Flipbook: start a tokens round with three looks for ${name.trim() || 'this product'}. Work from product.md and my mood board.`;
export const ASK_TO_LINK = 'Use Flipbook: link this app. Map its tokens, then link its building blocks and its app shell.';

export const LINKING: [LinkStep, string][] = [['read', 'Reading your app'], ['setup', 'Setting it up for Flipbook'], ['tokens', 'Matching colors and type'], ['draw', 'Checking that everything draws']];
export const LINK_TIME = 'Components show up in the first couple of minutes, and the details can take ten or so.';
export const OWN_CODE = 'These are your own components, drawn straight from your app’s code. Nothing is copied.';

export function linkAt({ link, shown, asked, phase, can }: { link?: Link | null; shown: number; asked: number; phase: Phase; can: boolean }) {
  if (link?.state === 'working') return 'link-run';
  if (shown > 0) return 'linked';
  if (link?.state === 'failed' && asked < link.startedAt) return 'link-failed';
  if (phase === 'busy' || phase === 'quiet') return `link-${phase}` as const;
  return can && !asked ? 'link-offer' : 'link-ask';
}

export type Look = Record<'bg' | 'surface' | 'text' | 'muted' | 'accent' | 'on-accent' | 'line' | 'radius' | 'field-radius' | 'heading' | 'body', string>;
export function lookOf(v: Values): Look {
  const text = v['color-text'] || '#1a1a1a';
  const bg = v['color-bg'] || '#ffffff';
  const body = v['font-family-sans'] || 'system-ui, sans-serif';
  const control = v['control-radius'] || '6px';
  return {
    bg,
    surface: v['color-surface'] || bg,
    text,
    muted: v['color-text-muted'] || text,
    accent: v['color-accent'] || text,
    'on-accent': v['color-on-accent'] || bg,
    line: v['color-border'] || `color-mix(in srgb, ${text} 18%, transparent)`,
    radius: v['surface-radius'] || control,
    'field-radius': control,
    heading: v['font-family-heading'] || body,
    body,
  };
}

const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
export function countLine(artifacts: Pick<Artifact, 'kind'>[]): string {
  const of = (kind: string) => artifacts.filter((a) => a.kind === kind).length;
  const said = [[of('component'), 'component'], [of('shell'), 'app shell'], [of('page'), 'scene']].filter(([n]) => n).map(([n, word]) => some(n as number, word as string));
  return said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : (said[0] ?? 'Nothing yet');
}
export const linkedLine = (artifacts: Pick<Artifact, 'kind'>[]) => `${countLine(artifacts)}, drawn from your own files.`;
