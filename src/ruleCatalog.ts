import type { Standard } from './types';
import { checkWords, type RuleCheck } from './ruleEffect.ts';

export type CatalogGroup = { id: string; name: string };
export type CatalogRule = { id: string; group: string; title: string; rule: string; level: 'must' | 'prefer'; scope: Standard['scope']; checks: RuleCheck[] };
export type RuleCatalog = { groups: CatalogGroup[]; rules: CatalogRule[] };

export const CATALOG_ID_PREFIX = 'flipbook-';
const EARLIER_ID_PREFIX = 'studio-';
export const catalogRuleId = (entry: { id: string }) => `${CATALOG_ID_PREFIX}${entry.id}`;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function addedAs(entry: CatalogRule, rules: Standard[]): Standard | null {
  return rules.find((r) => r.id === catalogRuleId(entry) || r.id === `${EARLIER_ID_PREFIX}${entry.id}`) || rules.find((r) => same(r.rule || '', entry.rule)) || null;
}

export function ruleFromCatalog(entry: CatalogRule, now: Date): Standard {
  return { id: catalogRuleId(entry), title: entry.title, rule: entry.rule, scope: entry.scope, level: entry.level, source: { by: 'person', at: now.toISOString() } };
}

export function catalogShown(catalog: RuleCatalog, query: string, group: string): CatalogRule[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const names = new Map(catalog.groups.map((g) => [g.id, g.name]));
  return catalog.rules.filter((r) => {
    if (group && r.group !== group) return false;
    const hay = `${r.title} ${r.rule} ${names.get(r.group) || ''} ${r.level}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export function catalogCheckLine(entry: CatalogRule): string {
  return entry.checks.length ? entry.checks.map(checkWords).join(' ') : 'Guidance only, not checked automatically.';
}
