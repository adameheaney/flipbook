import type { Knob, KnobValues } from './types';

export function usableKnobs(knobs: Knob[] | undefined | null): Knob[] {
  return (Array.isArray(knobs) ? knobs : []).filter((k) => Boolean(k && typeof k.id === 'string' && (k.type === 'select' ? k.options?.length : typeof k.min === 'number' && typeof k.max === 'number')));
}

export const cssUnit = (unit: string | undefined) => (unit && /^(%|[a-z]{1,5})$/i.test(unit) && !/^(x|times)$/i.test(unit) ? unit : '');

export function knobVars(knobs: Knob[] | undefined | null, values: KnobValues | undefined | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of knobs || []) {
    const v = values?.[k.id];
    if (v === undefined || v === k.default) continue;
    out[`--knob-${k.id}`] = typeof v === 'number' ? `${v}${cssUnit(k.unit)}` : String(v);
  }
  return out;
}

export function withSavedDefaults<K extends Knob>(knobs: K[] | undefined | null, saved: Knob[] | undefined | null): K[] {
  const list = Array.isArray(knobs) ? knobs : [];
  if (!saved?.length) return list;
  return list.map((k) => ({ ...k, default: saved.find((s) => s?.id === k.id)?.default ?? k.default }));
}

export function knobDefaults(knobs: Knob[] | undefined | null): KnobValues {
  return Object.fromEntries((knobs || []).filter((k) => k?.default !== undefined).map((k) => [k.id, k.default!]));
}

export function isTuned(knobs: Knob[] | undefined | null, values: KnobValues | undefined | null): boolean {
  return (knobs || []).some((k) => values?.[k.id] !== undefined && values[k.id] !== k.default);
}

export function knobValue(knob: Knob, values: KnobValues | undefined | null): number | string {
  const v = values?.[knob.id] ?? knob.default;
  if (knob.type === 'select') return String(v ?? knob.options?.[0]?.value ?? '');
  return Number(v ?? knob.min ?? 0);
}

export function tuneKey(target: { runId: string; variant: string } | { approved: { kind: string; name: string; from?: { run: string; variant: string } | null } } | { version: string }): string {
  if ('runId' in target) return `${target.runId}/${target.variant}`;
  if ('version' in target) return `version/${target.version}`;
  const { from, kind, name } = target.approved;
  return from?.run && from.variant ? `${from.run}/${from.variant}` : `current/${kind}:${name}`;
}

const MAX_TUNED = 12;

export function tunedList(tuned: Record<string, KnobValues>, belongs: (runId: string) => boolean): { runId: string; variant: string; knobs: KnobValues }[] {
  const out: { runId: string; variant: string; knobs: KnobValues }[] = [];
  for (const [key, knobs] of Object.entries(tuned || {})) {
    if (out.length >= MAX_TUNED) break;
    const at = key.indexOf('/');
    if (at <= 0) continue;
    const runId = key.slice(0, at);
    const variant = key.slice(at + 1);
    if (runId === 'current' || !variant || !belongs(runId)) continue;
    if (!knobs || typeof knobs !== 'object' || !Object.keys(knobs).length) continue;
    out.push({ runId, variant, knobs });
  }
  return out;
}
