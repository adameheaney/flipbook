import type { Artifact, Kind, Run, Spec } from '../../types';
import { roomLines } from '../../checks/renderMath.ts';
import { shellOf } from '../../shells.ts';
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

export function foundInShell(kind: Kind, card: Card | undefined, spec: Spec | null, artifacts: Artifact[]): Found[] {
  if (kind !== 'page' || !spec || card?.state !== 'ready') return [];
  const name = shellOf(spec, artifacts)?.name;
  const shell = artifacts.find((a) => a.kind === 'shell' && a.name === name);
  return roomLines(shell?.spec.contentWidths).map((text) => ({ rule: 'overflow', text: `${text}. Fix it in the app shell ${name}, not in this scene` }));
}

export type RuleOn = { id: string; title: string; rule: string; state: 'broken' | 'said' | 'open' | 'passed'; found: Found[]; said: string };
export type RulesOn = Record<string, RuleOn[]>;

export function withRules(card: Card | undefined, found: Found[], rules: RulesOn | null) {
  const live = card?.state === 'ready' ? rules?.[card.id === NOW ? 'now' : card.id] : undefined;
  const on = live ?? [];
  const broken = new Map(on.flatMap((r) => r.found).map((f) => [f.text, f]));
  const rest = found.filter((f) => !broken.has(f.text) && !(live && f.rule?.startsWith('rule:')));
  return { on, rest, all: [...rest, ...broken.values()] };
}

export function rulesAsk(run: Run | undefined, card: Card, name: string, on: RuleOn[]): Ask | null {
  const open = on.filter((r) => r.state === 'open');
  if (!open.length || !run || run.approved || run.dismissed || card.id === NOW || card.away) return null;
  return { label: `Ask about ${card.tag}`, text: `Use Flipbook: check variant ${card.tag} of ${name}, round ${run.id}, against these rules, fix what does not follow them, and say in one line each, in "rules" in its spec.json, how it does:\n${open.map((r) => `- [${r.id}] ${r.title}: ${r.rule}`).join('\n')}` };
}

export function fixAsk(run: Run | undefined, card: Card, name: string, found: Found[], current: boolean): Ask | null {
  if (!found.length || card.away || run?.dismissed) return null;
  const list = found.map((f) => `- ${f.text}`).join('\n');
  if (card.id === NOW || current) return { label: 'Ask it to fix this', text: `Use Flipbook: start a round of ${name} from the approved design, and fix what the checks found:\n${list}` };
  if (!run || run.approved) return null;
  return { label: `Ask it to fix ${card.tag}`, text: `Use Flipbook: fix what the checks found in variant ${card.tag} of ${name}, round ${run.id}:\n${list}` };
}
