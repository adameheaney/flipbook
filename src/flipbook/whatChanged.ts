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
  const color = nice.toLowerCase().replace(/ color$/, '');
  return isColor(r) ? `The ${color.includes(' ') ? `“${color}”` : color} color` : `“${nice}”`;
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
    if (/^No longer/.test(text)) return `This no longer has ${name} around it.`;
    const was = /, not (\w+)$/.exec(text)?.[1];
    if (/^Now drawn/.test(text)) return was ? `This has ${name} around it now, not ${spoken(was)}.` : `This has ${name} around it now.`;
    return `${name}, the frame around this, changed.`;
  }
  if (type !== 'app') return text;
  if (/^The app no longer has/.test(text)) return 'A part of your app that this is based on is gone.';
  return /stand-in/.test(text) ? 'A part of your app that is copied here changed.' : 'This part changed in your app since you approved this design.';
}

const reach = (id: string) => (id === 'color-accent' ? 0 : id.split('-').length);
const family = (value: string | undefined) => colorWord(value ?? '').replace(/^(dark|light) /, '').replace('brown', 'orange');
const SHADES = /^-(hover|pressed|active|soft)$/;

const related = (id: string, lead: string) => id === lead || id.startsWith(`${lead}-`) || (lead === 'color-accent' && id === 'color-focus');

function follows(r: StaleReason, l: StaleReason): boolean {
  if (r.was === undefined || r.now === undefined || l.was === undefined || !isColor(r)) return false;
  if (related(r.id, l.id) && l.was === r.was && l.now === r.now) return Boolean(r.dark) === Boolean(l.dark) || l.id === r.id;
  if (l.id !== r.id && Boolean(r.dark) !== Boolean(l.dark)) return false;
  const own = l.id === r.id || (r.id.startsWith(l.id) && SHADES.test(r.id.slice(l.id.length)));
  return own && Boolean(family(r.was) && family(r.now)) && family(r.was) !== family(r.now) && family(l.was) === family(r.was) && family(l.now) === family(r.now);
}

export function whatChanged(stale: StaleReason[]): Change[] {
  const out: Change[] = [];
  const tokens = stale.filter((r) => r.type === 'token').sort((a, b) => Number(Boolean(a.dark)) - Number(Boolean(b.dark)) || reach(a.id) - reach(b.id));
  const leads: { r: StaleReason; change: Change }[] = [];
  for (const r of tokens) {
    const lead = leads.find(({ r: l }) => follows(r, l));
    if (lead) {
      lead.change.exact.push(r.text);
      if (lead.r.id === r.id) leads.push({ r, change: lead.change });
      continue;
    }
    const colors = isColor(r) && r.now !== undefined;
    const pair = `${r.dark ? 'dark' : 'light'}/${r.was}/${r.now}`;
    const change: Change = { key: colors && r.was !== undefined ? `color/${r.id}/${pair}` : `token/${r.id}/${pair}`, line: tokenLine(r), exact: [r.text], ...(colors ? { ...(r.was === undefined ? {} : { was: r.was }), now: r.now } : {}) };
    leads.push({ r, change });
    out.push(change);
  }
  for (const r of stale) {
    if (r.type === 'token') continue;
    const line = otherLine(r);
    const had = out.find((c) => c.key === `${r.type}/${line}`);
    if (had) had.exact.push(r.text);
    else out.push({ key: `${r.type}/${line}`, line, exact: [r.text] });
  }
  return out;
}

export type Shared = Change & { count: number };

const MANY: [RegExp, string][] = [
  [/, and this looks different now\.$/, ', and these look different now.'],
  [/, so this may look different\.$/, ', so these may look different.'],
  [/, and this still uses it\.$/, ', and these still use it.'],
  [/, the frame around this, /, ', the frame around these, '],
  [/^This no longer has (.*) around it\.$/, 'These no longer have $1 around them.'],
  [/^This has (.*) around it now/, 'These have $1 around them now'],
  [/ that this is based on is gone\.$/, ' that these are based on is gone.'],
  [/^This part changed in your app since you approved this design\.$/, 'These changed in your app since you approved them.'],
];

export function sharedChanges(items: { stale: StaleReason[] }[]): Shared[] {
  const seen = new Map<string, Shared>();
  for (const { stale } of items) for (const c of whatChanged(stale)) {
    const had = seen.get(c.key);
    if (!had) seen.set(c.key, { ...c, count: 1 });
    else had.count += 1;
  }
  return [...seen.values()].filter((c) => c.count > 1).sort((a, b) => b.count - a.count).slice(0, 3)
    .map((c) => ({ ...c, line: `${MANY.reduce((line, [one, many]) => line.replace(one, many), c.line)}${c.count < items.length ? ` That is ${c.count} of these ${items.length}.` : ''}` }));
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
