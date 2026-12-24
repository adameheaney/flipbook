import type { Run } from '../../types';
import { NOW, listed, type Ask, type Card, type Found } from './cards.ts';

export type ItemChecks = { checked: boolean; current: boolean; changed: string[]; findings: Found[] };

export const problems = (n: number) => `${n} ${n === 1 ? 'problem' : 'problems'}`;

const CHANGED: Record<string, string> = { tokens: 'your tokens', shell: 'its app shell', components: 'a component in it', packages: 'an installed package', app: 'your app’s setup', source: 'your app’s own code' };

export function oldLine(checks: ItemChecks | null): string {
  if (!checks?.checked || checks.current) return '';
  const what = checks.changed.map((c) => CHANGED[c]).filter(Boolean);
  return what.length ? `Checked before ${listed(what)} changed, so this may be out of date.` : 'Checked before it changed, so this may be out of date.';
}

export function foundOn(card: Card | undefined, checks: ItemChecks | null): Found[] {
  if (!card || card.state !== 'ready') return [];
  return card.id === NOW ? (checks?.findings ?? []) : (card.found ?? []);
}

export function fixAsk(run: Run | undefined, card: Card, name: string, found: Found[], current: boolean): Ask | null {
  if (!found.length || card.away || run?.dismissed) return null;
  const list = found.map((f) => `- ${f.text}`).join('\n');
  if (card.id === NOW || current) return { label: 'Ask it to fix this', text: `Use Flipbook: start a round of ${name} from the approved design, and fix what the checks found:\n${list}` };
  if (!run || run.approved) return null;
  return { label: `Ask it to fix ${card.tag}`, text: `Use Flipbook: fix what the checks found in variant ${card.tag} of ${name}, round ${run.id}:\n${list}` };
}
