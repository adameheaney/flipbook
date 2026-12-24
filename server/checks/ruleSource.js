import * as S from '../store.js';

const scopeOf = (r) => (S.RULE_SCOPES.includes(r?.scope) ? r.scope : 'all');
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function personTrusted(rule, old) {
  if (rule?.source?.by !== 'person' || !old || typeof old !== 'object') return false;
  const a = S.normalizedRule(rule);
  const b = S.normalizedRule(old);
  return a.title === b.title && a.rule === b.rule && scopeOf(a) === scopeOf(b) && S.ruleLevel(a) === S.ruleLevel(b) && same(S.ruleItems(a), S.ruleItems(b)) && same(a.source, b.source);
}

export function vetRule(rule, old = null) {
  if (personTrusted(rule, old)) return rule;
  return rule.source?.by === 'person' ? { ...rule, source: { ...rule.source, by: 'agent' } } : rule;
}
