import type { Artifact, ExampleDef, Spec } from '../../types';
import { exampleKind } from '../../../server/useCases.js';
import { kebab } from '../../names.ts';
import { forceLayers, forceOptions, handlerProps, propRows, propShapes, sameValue, type Choice, type ForceOption, type PropRow } from '../../specProps.ts';
import { namesOf, onlyFor } from '../../playgroundPresets.ts';
import { shellOf } from '../../shells.ts';
import { propName } from '../../stateGrid.ts';
import type { Force } from '../../preview/previewLayers.ts';

type Values = Record<string, unknown>;
type Playable = Pick<Spec, 'examples' | 'states' | 'props'> | null | undefined;

export type Play = { example: string; states: string[]; opts: Values };
export const playWith = (example: string): Play => ({ example, states: [], opts: {} });

export type PartExample = { id: string; label: string; about: string; edge: boolean; when: string; notFor: string; wording: string };
export const isAdvised = (e: PartExample) => Boolean(e.when || e.notFor || e.wording);
const isExample = (e: ExampleDef | null | undefined): e is ExampleDef => Boolean(e && typeof e.id === 'string' && e.id);

export function partExamples(spec: Playable): PartExample[] {
  const out: PartExample[] = [];
  for (const e of spec?.examples ?? []) {
    if (!isExample(e) || out.some((x) => x.id === e.id)) continue;
    out.push({ id: e.id, label: e.label || propName(e.id), about: e.when ?? '', edge: exampleKind(e) === 'edge', when: e.when ?? '', notFor: e.notFor ?? '', wording: e.wording ?? '' });
  }
  if (!out.length) out.push({ id: spec?.states?.[0]?.id ?? 'default', label: 'As it comes', about: '', edge: false, when: '', notFor: '', wording: '' });
  return [...out.filter((e) => !e.edge), ...out.filter((e) => e.edge)];
}

export function heldStates(spec: Playable, reacts: readonly string[] | undefined, play: Play) {
  const options = new Set(optionsOf(spec, play).map((o) => o.name));
  const shows = ({ id, pseudo, focus, props, generic }: ForceOption) => {
    if (play.states.includes(id)) return true;
    if (generic) return Boolean(pseudo && reacts?.includes(pseudo));
    const [only, ...more] = Object.keys(props ?? {});
    return Boolean(pseudo || focus || more.length || !options.has(only));
  };
  return forceOptions(spec?.states ?? []).filter(shows).map(({ id, label }) => ({ id, label }));
}
export const ownStates = (spec: Playable) => (spec?.states ?? []).filter((s) => s?.id && s.id !== 'default').map((s) => ({ id: s.id, label: s.label || propName(s.id) }));

const rowsOf = (spec: Playable): PropRow[] => propRows(spec?.props, propShapes(spec?.props));

function exampleProps(spec: Playable, example: string): Values {
  const state = spec?.states?.find((s) => s?.id === example);
  return (state ? state.via?.props : spec?.examples?.find((e) => e?.id === example)?.props) ?? {};
}

const layersOf = (spec: Playable, play: Play) => forceLayers(forceOptions(spec?.states ?? []), play.states);
const beforeOptions = (spec: Playable, play: Play): Values => ({ ...exampleProps(spec, play.example), ...layersOf(spec, play).props });

export type Option = { name: string; label: string; about: string; kind: 'switch' | 'choice' | 'text' | 'number'; choices: Choice[]; value: unknown };
const NOT_OPTIONS = /^(default[A-Z]\w*|className|style|id|key|ref)$/;

export function optionsOf(spec: Playable, play: Play): Option[] {
  const now = { ...beforeOptions(spec, play), ...play.opts };
  const out: Option[] = [];
  for (const row of rowsOf(spec)) {
    if (!row.editable || NOT_OPTIONS.test(row.name)) continue;
    const value = now[row.name] ?? row.fallback;
    const { shape } = row;
    const loose = shape.kind === 'open';
    if (value !== null && typeof value === 'object') continue;
    if (loose && !/^string\b/.test(row.type.trim()) && typeof value !== 'string') continue;
    out.push({
      name: row.name,
      label: propName(row.name),
      about: row.description ?? '',
      kind: loose ? 'text' : shape.kind === 'boolean' ? 'switch' : shape.kind === 'number' ? 'number' : 'choice',
      choices: shape.kind === 'choice' ? shape.options : [],
      value: shape.kind === 'boolean' ? Boolean(value) : value,
    });
  }
  const last = (o: Option) => (o.kind === 'text' || o.kind === 'number' ? 1 : 0);
  return out.sort((a, b) => last(a) - last(b));
}

export function withOption(spec: Playable, play: Play, name: string, value: unknown): Play {
  const { [name]: _was, ...rest } = play.opts;
  const before = beforeOptions(spec, play)[name] ?? rowsOf(spec).find((r) => r.name === name)?.fallback;
  const same = sameValue(value, before) || (before === undefined && (value === false || value === '' || value === undefined));
  return { ...play, opts: same ? rest : { ...rest, [name]: value } };
}

export function withState(spec: Playable, play: Play, id: string): Play {
  const on = !play.states.includes(id);
  const sets = Object.keys(forceOptions(spec?.states ?? []).find((o) => o.id === id)?.props ?? {});
  return { ...play, states: on ? [...play.states, id] : play.states.filter((s) => s !== id), opts: Object.fromEntries(Object.entries(play.opts).filter(([k]) => !sets.includes(k))) };
}

export const isPlayed = (play: Play) => play.states.length > 0 || Object.keys(play.opts).length > 0;

export type Played = { override?: Values; force?: Force };
export function playedOf(spec: Playable, play: Play): Played {
  if (!spec || !isPlayed(play)) return {};
  const known = namesOf(rowsOf(spec), spec.states ?? [], (spec.examples ?? []).filter(isExample));
  const { props, pseudo, focus } = layersOf(spec, play);
  return { override: { ...props, ...onlyFor(play.opts, known) }, force: { pseudo, ...(focus ? { focus } : {}) } };
}
export const reportsOf = (spec: Playable) => handlerProps(rowsOf(spec));

export const savedProps = (spec: Playable, play: Play): Values => ({ ...beforeOptions(spec, play), ...play.opts });
export const canSave = (spec: Playable, play: Play) => !sameValue(savedProps(spec, play), exampleProps(spec, play.example));

export type Words = { label: string; kind: 'use' | 'edge'; when: string; notFor: string; wording: string };
const written = ({ when, notFor, wording }: Words) => Object.fromEntries(Object.entries({ when, notFor, wording }).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));

export function addExample(spec: Spec, words: Words, props: Values): { examples: ExampleDef[]; id: string } {
  const taken = new Set([...(spec.examples ?? []), ...(spec.states ?? [])].map((x) => x?.id));
  const first = kebab(words.label) || 'example';
  let id = first;
  for (let n = 2; taken.has(id); n++) id = `${first}-${n}`;
  return { id, examples: [...(spec.examples ?? []), { id, label: words.label.trim(), kind: words.kind, props, ...written(words) }] };
}
const mustHave = (spec: Spec, id: string) => {
  if (!(spec.examples ?? []).some((e) => e?.id === id)) throw new Error('That example isn’t here any more.');
};
export const wordsOf = (e: ExampleDef): Words => ({ label: e.label || propName(e.id), kind: exampleKind(e) === 'edge' ? 'edge' : 'use', when: e.when ?? '', notFor: e.notFor ?? '', wording: e.wording ?? '' });
export function editExample(spec: Spec, id: string, words: Words, start: Words): ExampleDef[] {
  mustHave(spec, id);
  const changed = Object.fromEntries(Object.entries(words).filter(([k, v]) => v !== start[k as keyof Words]));
  return (spec.examples ?? []).map((e) => {
    if (e?.id !== id) return e;
    const now: Words = { ...wordsOf(e), ...changed };
    const { when: _w, notFor: _n, wording: _o, ...rest } = e;
    return { ...rest, label: now.label.trim(), kind: now.kind, ...written(now) };
  });
}
export function dropExample(spec: Spec, id: string): ExampleDef[] {
  mustHave(spec, id);
  return (spec.examples ?? []).filter((e) => e?.id !== id);
}

export function usersOf(artifact: Pick<Artifact, 'kind' | 'name' | 'hasCode'>, artifacts: Artifact[]): Artifact[] {
  const { kind, name } = artifact;
  if (kind === 'component') return artifacts.filter((a) => a.name !== name && (a.spec.uses?.components ?? []).includes(name));
  if (kind !== 'shell') return [];
  return artifacts.filter((a) => {
    const shell = a.kind === 'page' ? shellOf(a.spec, artifacts) : null;
    return shell?.name === name && (shell.chosen || artifact.hasCode);
  });
}

const FEW = 3;
const SHORT = 22;
const ROW = 28;
export function fitsInRow(label: string, choices: string[]): boolean {
  const long = choices.join('').length;
  return choices.length <= FEW && long <= SHORT && label.length + long <= ROW;
}
