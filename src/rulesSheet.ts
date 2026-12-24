import type { Kind, Standard } from './types';
import type { RuleEffect } from './ruleEffect.ts';

export type RuleNote = { ruleId: string; kind: Kind; name: string; text: string };

export const levelOf = (rule: Standard): 'must' | 'prefer' => (rule?.level === 'prefer' ? 'prefer' : 'must');

export function failingNotes(rules: Standard[], effects: Record<string, RuleEffect>): RuleNote[] {
  const notes: RuleNote[] = [];
  for (const rule of rules) {
    const effect = effects[rule.id];
    if (!effect) continue;
    const seen = new Set<string>();
    for (const result of effect.results || []) {
      for (const f of result.failing || []) {
        const key = `${f.kind}\u0000${f.name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        notes.push({ ruleId: rule.id, kind: f.kind, name: f.name, text: f.texts?.[0] ?? '' });
      }
    }
  }
  return notes;
}

export function newRule(now: Date): Standard {
  return {
    id: `standard-${now.getTime().toString(36)}`,
    title: '',
    rule: '',
    scope: 'all',
    level: 'must',
    source: { by: 'person', at: now.toISOString() },
  };
}

