import type { Standard } from '../../types';
import { levelOf } from '../../rulesSheet.ts';

export type RuleEdit = { rule: Standard; base: Standard | null };

export function reachLine(rule: Standard): string {
  const items = (rule.items ?? []).filter((x) => typeof x === 'string' && x);
  const who = items.length ? `, only ${items.join(', ')}` : rule.scope === 'component' ? ', components only' : rule.scope === 'page' ? ', scenes and shells only' : '';
  return `${levelOf(rule) === 'prefer' ? 'Prefer' : 'Must'}${who}`;
}

const FIELDS = ['title', 'rule', 'level', 'scope', 'items', 'check'] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function savedRules(now: Standard[], { rule, base }: RuleEdit): Standard[] {
  const clean = { ...rule, title: rule.title.trim() || 'Untitled rule', rule: rule.rule.trim() };
  const at = now.findIndex((r) => r.id === rule.id);
  if (at < 0) return [...now, clean];
  if (!base) return now.map((r, i) => (i === at ? clean : r));
  const changed = Object.fromEntries(FIELDS.filter((k) => !same(clean[k], base![k])).map((k) => [k, clean[k]]));
  return now.map((r, i) => (i === at ? { ...r, ...changed } : r));
}

export function ruleChanged(now: Standard[], { rule, base }: RuleEdit): '' | 'changed' | 'gone' {
  if (!base) return '';
  const current = now.find((r) => r.id === base.id);
  if (!current) return 'gone';
  return FIELDS.some((k) => !same(current[k], base[k]) && !same(rule[k], base[k]) && !same(current[k], rule[k])) ? 'changed' : '';
}

export function patternProblem(pattern: string): string {
  try {
    new RegExp(pattern);
    return '';
  } catch (e) {
    return `This pattern doesn’t work: ${(e as Error).message}`;
  }
}
