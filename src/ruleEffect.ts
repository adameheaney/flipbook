import type { Kind } from './types';
import { plural } from './names.ts';

type Ref = { kind: Kind; name: string };
export type RuleCheck = { id: string; by: 'linter' | 'rendered' | 'spec'; what: string; partly: boolean };
export type RuleEffect = {
  inScope: number;
  builtWith: Ref[];
  checks: RuleCheck[];
  results: { id: string; failing: (Ref & { texts: string[] })[]; unknown: Ref[] }[];
};


const BY: Record<RuleCheck['by'], string> = {
  linter: 'by the linter, on every variant',
  rendered: 'when a design is rendered',
  spec: 'from the spec',
};

export const checkWords = (c: RuleCheck) => `${c.partly ? 'Partly checked automatically' : 'Checked automatically'} ${BY[c.by]}: ${c.what}.`;

export function effectSummary(e: RuleEffect) {
  const made = e.builtWith;
  const built = !e.inScope
    ? 'No approved design is in its scope yet'
    : made.length === e.inScope
      ? `All ${plural(e.inScope, 'approved design')} in its scope ${e.inScope === 1 ? 'was' : 'were'} made or reviewed with it in force`
      : made.length
        ? `${made.length} of ${plural(e.inScope, 'approved design')} in its scope ${made.length === 1 ? 'was' : 'were'} made or reviewed with it in force`
        : `None of the ${plural(e.inScope, 'approved design')} in its scope ${e.inScope === 1 ? 'was' : 'were'} made with it in force`;
  const checks = e.checks.map((c) => {
    const r = e.results.find((x) => x.id === c.id) || { failing: [], unknown: [] };
    const judged = e.inScope - r.unknown.length;
    const head = checkWords(c);
    const tail = !e.inScope || r.failing.length || judged <= 0 ? '' : judged === e.inScope ? ` ${e.inScope === 1 ? 'It passes' : `All ${e.inScope} pass`}.` : ` ${judged} checked ${judged === 1 ? 'passes' : 'pass'}.`;
    return { id: c.id, line: head + tail, failing: r.failing, unknown: r.unknown };
  });
  return { built, made, checks };
}
