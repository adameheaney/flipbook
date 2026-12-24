import type { PropRow } from './specProps.ts';
import type { ExampleDef, StateDef } from './types';

export function onlyFor(values: Record<string, unknown>, names: Set<string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) if (names.has(k)) out[k] = v;
  return out;
}

export function namesOf(rows: PropRow[], states: StateDef[], examples: ExampleDef[]): Set<string> {
  const out = new Set(rows.map((r) => r.name));
  for (const s of states) for (const k of Object.keys(s?.via?.props || {})) out.add(k);
  for (const e of examples) for (const k of Object.keys(e?.props || {})) out.add(k);
  return out;
}

