import type { Artifact, Knob, KnobValues, Spec } from '../../types';
import { isTuned, knobDefaults, knobVars, tuneKey, usableKnobs, withSavedDefaults } from '../../tuning.ts';
import { NOW, type Card } from '../flip/cards.ts';

export function createTunes() {
  let now: Record<string, KnobValues> = {};
  const listeners = new Set<() => void>();
  const put = (key: string, values: KnobValues) => {
    now = { ...now, [key]: values };
    listeners.forEach((fn) => fn());
  };
  return {
    get: () => now,
    set: (key: string, id: string, value: number | string) => put(key, { ...now[key], [id]: value }),
    put,
    clear: (key: string) => put(key, {}),
    drop: (key: string, sent: KnobValues) => JSON.stringify(now[key] ?? {}) === JSON.stringify(sent) && put(key, {}),
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
export type Tunes = ReturnType<typeof createTunes>;

export type Tuning = { key: string; knobs: Knob[]; values: KnobValues; vars: Record<string, string>; changed: boolean; keeps: boolean };

export const isCurrent = (card: Card, artifact: Artifact | undefined, runId: string | undefined) => card.id === NOW || Boolean(runId && artifact?.spec.approvedFrom?.run === runId && artifact.spec.approvedFrom.variant === card.id);

export function tuningOf(card: Card, spec: Spec | null, artifact: Artifact | undefined, runId: string | undefined, tuned: Record<string, KnobValues>): Tuning {
  const from = artifact?.spec.approvedFrom;
  const now = card.id === NOW;
  const current = isCurrent(card, artifact, runId);
  const key = now ? tuneKey({ approved: { kind: artifact!.kind, name: artifact!.name, from } }) : tuneKey({ runId: runId ?? '', variant: card.id });
  const knobs = usableKnobs(current && !now ? withSavedDefaults(spec?.knobs, artifact!.spec.knobs) : spec?.knobs);
  const values = tuned[key] ?? {};
  const vars = knobVars(usableKnobs(spec?.knobs), current && !now ? { ...knobDefaults(knobs), ...values } : values);
  return { key, knobs, values, vars, changed: isTuned(knobs, values), keeps: current && Boolean(usableKnobs(artifact!.spec.knobs).length) };
}
