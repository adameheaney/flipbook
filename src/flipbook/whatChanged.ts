import type { StaleReason, TokenProblem } from '../types';
import { plural } from '../names.ts';
import { colorWord } from '../plainWords.ts';
import { spoken } from './shell/places.ts';
import { niceName } from './tokens/sheets.ts';

export type Change = { key: string; line: string; exact: string[]; was?: string; now?: string };

const TOKENS: Record<string, string> = {
  'color-accent': 'The main color',
  'color-accent-hover': 'The main color under the pointer',
  'color-accent-pressed': 'The main color while pressed',
  'color-accent-soft': 'The soft version of the main color',
  'color-accent-text': 'The color of highlighted text',
  'color-on-accent': 'The color of text on the main color',
  'color-bg': 'The page color',
  'font-family-sans': 'The main typeface',
  'font-family-heading': 'The typeface of headings',
};

const isColor = (r: StaleReason) => r.id.startsWith('color-') || Boolean(r.now && colorWord(r.now));

function tokenName(r: StaleReason): string {
  if (TOKENS[r.id]) return TOKENS[r.id];
  const nice = niceName(r.id);
  return isColor(r) ? `The ${nice.toLowerCase().replace(/ color$/, '')} color` : `“${nice}”`;
}

const short = (value: string | undefined) => (value && value.length <= 16 && /^[\w.%#-]+$/.test(value) ? value : '');

function tokenLine(r: StaleReason): string {
  const name = tokenName(r);
  if (/ was removed$/.test(r.text)) return `${name} is gone, and this still uses it.`;
  if (r.was === undefined && r.dark) return `${name} is different in dark mode now.`;
  const say = isColor(r) ? colorWord : short;
  const [from, to] = [say(r.was ?? ''), say(r.now ?? '')];
  const changed = `${name} changed${r.dark ? ' in dark mode' : ''}`;
  if (!from || !to) return `${changed}.`;
  return from === to ? `${changed} to another ${to}.`.replace(/another (black|white|light gray|dark gray|gray)\.$/, 'a different $1.') : `${changed} from ${from} to ${to}.`;
}

function otherLine({ type, id, text }: StaleReason): string {
  const name = spoken(id);
  if (type === 'component') return / is gone,/.test(text) ? `Your ${name} is gone, and this still uses it.` : / may look different$/.test(text) ? `Your ${name} changed, so this may look different.` : `Your ${name} changed, and this looks different now.`;
  if (type === 'shell') {
    if (/^No longer/.test(text)) return `The frame around this, ${name}, is gone.`;
    return /^Now drawn/.test(text) ? `This has another frame around it now: ${name}.` : `The frame around this, ${name}, changed.`;
  }
  if (type !== 'app') return text;
  if (/^The app no longer has/.test(text)) return 'A part of your app that this is based on is gone.';
  return /stand-in/.test(text) ? 'A part of your app that is copied here changed.' : 'This part changed in your app since you approved this design.';
}

const reach = (id: string) => (id === 'color-accent' ? 0 : id.split('-').length);

export function whatChanged(stale: StaleReason[]): Change[] {
  const out: Change[] = [];
  const tokens = stale.filter((r) => r.type === 'token').sort((a, b) => Number(Boolean(a.dark)) - Number(Boolean(b.dark)) || reach(a.id) - reach(b.id));
  const leads: { r: StaleReason; change: Change }[] = [];
  for (const r of tokens) {
    const lead = leads.find(({ r: l }) => l.id === r.id || (r.id.startsWith(`${l.id}-`) && isColor(r)) || (isColor(r) && r.was !== undefined && l.was === r.was && l.now === r.now));
    if (lead) {
      lead.change.exact.push(r.text);
      continue;
    }
    const change: Change = { key: `token/${r.id}/${r.was}/${r.now}`, line: tokenLine(r), exact: [r.text], ...(isColor(r) && r.now !== undefined ? { ...(r.was === undefined ? {} : { was: r.was }), now: r.now } : {}) };
    leads.push({ r, change });
    out.push(change);
  }
  for (const r of stale) if (r.type !== 'token') out.push({ key: `${r.type}/${r.id}/${r.text}`, line: otherLine(r), exact: [r.text] });
  return out;
}

export type Shared = Change & { count: number };

export function sharedChanges(items: { stale: StaleReason[] }[]): Shared[] {
  const seen = new Map<string, Shared>();
  for (const { stale } of items) for (const c of whatChanged(stale)) {
    const had = seen.get(c.line);
    if (had) had.count += 1;
    else seen.set(c.line, { ...c, count: 1 });
  }
  return [...seen.values()].filter((c) => c.count > 1).sort((a, b) => b.count - a.count).slice(0, 3)
    .map((c) => ({ ...c, line: c.line.replace(/, and this looks different now\.$/, ', and these look different now.').replace(/, so this may look different\.$/, ', so these may look different.').replace(/, and this still uses it\.$/, ', and these still use it.').replace(/^The frame around this/, 'The frame around these').replace(/^This has/, 'These have') }));
}

export function whyLook(stale: StaleReason[], above: Shared[] = []): string {
  const keys = new Set(above.map((c) => c.key));
  const left = whatChanged(stale).filter((c) => !keys.has(c.key));
  if (!left.length) return stale.length ? '' : 'Something it uses changed';
  const first = left[0].line.replace(/\.$/, '');
  return left.length === 1 ? first : `${first}, and ${plural(left.length - 1, 'more change')}`;
}

export function plainToken({ code, path, mode }: TokenProblem): string {
  if (!path) return 'Flipbook can’t read your tokens file.';
  const name = `“${niceName(path)}”`;
  const dark = mode === 'dark' ? ' in dark mode' : '';
  if (code === 'alias-missing') return `${name} follows a token that is not there${dark}, so it has no value.`;
  if (code === 'alias-type') return `${name} follows a token of another kind${dark}, such as a size instead of a color.`;
  if (code === 'alias-loop') return `${name} follows itself in a circle${dark}, so it has no value.`;
  return `${name} is not written in a way Flipbook can read${dark}.`;
}
