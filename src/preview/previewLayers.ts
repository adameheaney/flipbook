import { FOCUS_PSEUDOS } from '../../preview/pseudo.ts';
import { sameValue } from '../specProps.ts';

export type Force = { pseudo?: string[]; focus?: string };

export const layerProps = (base: Record<string, unknown>, stateProps: Record<string, unknown> | undefined, override: Record<string, unknown> | undefined): Record<string, unknown> => ({ ...base, ...(stateProps || {}), ...(override || {}) });

export const pseudosOf = (statePseudo: string | undefined, force: Force | undefined): string[] => {
  const all = [...(statePseudo ? [statePseudo] : []), ...(force?.pseudo || [])];
  return all.filter((p, i) => typeof p === 'string' && p && all.indexOf(p) === i);
};

export const stageClasses = (statePseudo: string | undefined, force: Force | undefined): string => ['pv-stage', ...pseudosOf(statePseudo, force).map((p) => `pseudo-${p}`)].join(' ');

export const focusWanted = (statePseudo: string | undefined, stateFocus: string | undefined, force: Force | undefined): { on: boolean; named: string | undefined } => ({
  on: pseudosOf(statePseudo, force).some((p) => FOCUS_PSEUDOS.includes(p)),
  named: force?.focus || stateFocus || undefined,
});

export const stageKey = (state: string, isExample: boolean, restart: boolean): string => (isExample ? `example:${state}` : restart ? `state:${state}` : 'states');

export const forceKey = (force: Force | undefined): string => JSON.stringify([force?.pseudo || [], force?.focus || '']);

export const overrideKey = (override: Record<string, unknown> | undefined): string =>
  JSON.stringify(Object.entries(override || {}).map(([k, v]) => [k, v === undefined ? { undefined: true } : v]));

export const plainValues = (props: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(props).filter(([, v]) => typeof v !== 'function'));

export const echoedProp = (handler: string): string | null => {
  const named = /^on([A-Z]\w*)Change$/.exec(handler);
  return named ? named[1][0].toLowerCase() + named[1].slice(1) : handler === 'onChange' ? 'value' : null;
};

export const changedFromOutside = (before: Record<string, unknown>, after: Record<string, unknown>, echoed: Record<string, unknown>): boolean => {
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (sameValue(before[k], after[k])) continue;
    if (k in echoed && sameValue(echoed[k], after[k])) continue;
    return true;
  }
  return false;
};
