import { KINDS } from './kinds.ts';
import type { Kind, ScreenSize } from './types';

export type VersionKind = Kind | 'tokens' | 'rules' | 'product' | 'design-brief';
export type VersionSource = {
  type: 'approved' | 'edit' | 'restore' | 'undo' | 'external' | 'linked' | 'seed';
  run?: string;
  variant?: string;
  version?: string;
  part?: 'look';
  by?: 'agent';
  backfilled?: boolean;
};
export type Version = {
  id: string;
  size?: ScreenSize;
  n: number;
  at: string;
  hash: string;
  label: string;
  source: VersionSource;
  parent: string | null;
  note?: string;
  request?: string;
  changes: string[];
  title?: string;
  star?: boolean;
  live: boolean;
  view?: string;
  lookOnly?: boolean;
  tokensAt?: { id: string; n: number; live: boolean } | null;
};
export type VersionList = { head: string | null; versions: Version[]; design?: string };

export const VERSION_PICK = 'version';

export const versionPreviewDir = (kind: Kind, name: string, id: string) => `versions/.view/${KINDS[kind].dir}/${name}/${id}`;

export function sourceText(v: Version): string {
  switch (v.source.type) {
    case 'approved':
      return v.source.backfilled ? 'Approved from a round, as it was generated' : 'Approved from a round';
    case 'edit':
      return v.source.by === 'agent' ? 'Edited by your agent' : 'Edited in Flipbook';
    case 'restore':
      return v.source.part === 'look' ? 'The look of an earlier version, under the examples of that day' : 'An earlier version, made current again';
    case 'undo':
      return 'After an undo';
    case 'linked':
      return 'Built into your app';
    case 'external':
      return 'Edited outside Flipbook';
    case 'seed':
      return v.source.backfilled ? 'Recovered from the undo history' : 'On disk when versions began';
    default:
      return 'Changed in Flipbook';
  }
}

export function changeLines(changes: string[], limit = 4): string[] {
  const out: string[] = [];
  const groups = new Map<string, { add: string[]; change: string[]; remove: string[] }>();
  for (const line of changes) {
    const m = /^(Adds|Changes|Removes) (example|state|transition|token|rule) /.exec(line);
    if (!m) {
      out.push(line);
      continue;
    }
    if (!groups.has(m[2])) groups.set(m[2], { add: [], change: [], remove: [] });
    groups.get(m[2])![m[1] === 'Adds' ? 'add' : m[1] === 'Changes' ? 'change' : 'remove'].push(line);
  }
  const lines: string[] = [];
  for (const [noun, g] of groups) {
    const all = [...g.add, ...g.change, ...g.remove];
    if (all.length <= limit) {
      lines.push(...all.map((l) => l.replace(/ (to|in|from) [A-Z][A-Za-z0-9]*$/, '')));
      continue;
    }
    const parts = [g.add.length ? `${g.add.length} added` : '', g.change.length ? `${g.change.length} changed` : '', g.remove.length ? `${g.remove.length} removed` : ''].filter(Boolean);
    lines.push(`${noun[0].toUpperCase()}${noun.slice(1)}s: ${parts.join(', ')}`);
  }
  return [...lines, ...out];
}

type Listener = (event: VersionEvent) => void;
export type VersionEvent = { type: 'changed' } | { type: 'pick'; kind: VersionKind; name: string; id: string };
const listeners = new Set<Listener>();
