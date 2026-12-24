import type { Run } from '../../types';
import { QUIET } from '../setup/look.ts';

export const ASKED = 'first-ask';
export type Asked = { kind: string; text: string; at: number; waited: number };

export const askedHere = (asked: Asked | null, kind: string): Asked | null => (asked && (asked.kind === kind || kind === 'activity' || (asked.kind === 'activity' && kind === 'scenes')) ? asked : null);

export const stillAsked = (asked: Asked | null, runs: Run[]): Asked | null => (asked && !runs.some((r) => r.kind !== 'tokens' && Date.parse(r.createdAt) >= asked.at) ? asked : null);

export const askPhase = (asked: Asked, heard: number, now: number): 'busy' | 'quiet' => (now - Math.max(asked.at, asked.waited, heard) < QUIET ? 'busy' : 'quiet');
