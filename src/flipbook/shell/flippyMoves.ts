import type { TrickName } from './tricks';

export const PAIR = ['pop', 'bump', 'wake', 'dance', 'hide'] as const satisfies TrickName[];
export const MOVES = ['hop', 'flip', 'wiggle', 'wink', 'peek', ...PAIR] as const;
export type Move = (typeof MOVES)[number];

export function nextMove(done: readonly Move[], among: readonly Move[] = MOVES, chance = Math.random()): Move {
  const last = done.at(-1);
  const round = done.slice(-(among.length - 1));
  const unseen = among.filter((move) => !round.includes(move));
  const fresh = unseen.length ? unseen : among.filter((move) => move !== last);
  return fresh[Math.min(fresh.length - 1, Math.floor(chance * fresh.length))];
}

const QUICK = 4;
const WITHIN = 1500;

export function clicksOf(clicks: readonly number[], now: number): { clicks: number[]; whirl: boolean } {
  const recent = [...clicks.filter((at) => now - at < WITHIN), now];
  return recent.length >= QUICK ? { clicks: [], whirl: true } : { clicks: recent, whirl: false };
}
