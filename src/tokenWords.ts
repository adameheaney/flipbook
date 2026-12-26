import type { StaleReason } from './types';

export type TokenNews = { name: string; line: string; color: boolean; was?: string; now?: string };

const titled = (words: string) => (words ? words[0].toUpperCase() + words.slice(1) : words);

export function tokenTitle(name: string): string {
  const [group, ...rest] = name.split('-');
  const words = rest.join(' ');
  return group === 'color' && words ? titled(`${words} color`) : titled(name.replaceAll('-', ' '));
}

export function tokenNews(stale: Pick<StaleReason, 'type' | 'id' | 'text' | 'of' | 'dark' | 'was' | 'now'>[]): TokenNews[] {
  const found = new Map<string, TokenNews>();
  const tokens = stale.filter((r) => r.type === 'token');
  for (const r of [...tokens.filter((t) => !t.of), ...tokens.filter((t) => t.of)]) {
    const name = r.of ?? r.id;
    const before = found.get(name);
    if (before && (r.of || r.dark)) continue;
    const does = / was removed$/.test(r.text) ? 'was removed' : r.dark ? (r.was === undefined ? 'has a dark value now' : 'changed in dark') : 'changed';
    found.set(name, { name, line: `${tokenTitle(name)} ${does}`, color: name.startsWith('color-'), ...(r.was === undefined ? {} : { was: r.was }), ...(r.now === undefined ? {} : { now: r.now }) });
  }
  return [...found.values()];
}
