import crypto from 'node:crypto';

const PERSON = 'person';

const isExample = (e) => Boolean(e) && typeof e === 'object' && typeof e.id === 'string';
const examplesOf = (spec) => (Array.isArray(spec?.examples) ? spec.examples.filter(isExample) : []);
const isPersons = (e) => e?.by === PERSON;
const sorted = (value) => (Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, sorted(value[k])])) : value);

function unmarked(example) {
  if (!example || typeof example !== 'object' || !('by' in example)) return example;
  const { by: _by, ...rest } = example;
  return rest;
}

const wordsOf = (example) => JSON.stringify(sorted(unmarked(example)));
const printOf = (example) => crypto.createHash('sha256').update(wordsOf(example)).digest('hex').slice(0, 12);
const marked = (example) => ({ ...unmarked(example), by: PERSON });

export function withoutMarks(spec) {
  return Array.isArray(spec?.examples) && spec.examples.some((e) => e && typeof e === 'object' && 'by' in e) ? { ...spec, examples: spec.examples.map(unmarked) } : spec;
}

export const personExamples = (spec) => Object.fromEntries(examplesOf(spec).filter(isPersons).map((e) => [e.id, printOf(e)]));

export function withMarks(spec, ids) {
  const plain = withoutMarks(spec);
  const known = new Set(ids);
  return examplesOf(plain).some((e) => known.has(e.id)) ? { ...plain, examples: plain.examples.map((e) => (isExample(e) && known.has(e.id) ? marked(e) : e)) } : plain;
}

export function personSpec(current, change) {
  const next = { ...current, ...change };
  if (!Array.isArray(change?.examples)) return next;
  const before = new Map(examplesOf(current).map((e) => [e.id, e]));
  next.examples = change.examples.map((e) => {
    if (!isExample(e)) return e;
    const was = before.get(e.id);
    return was && wordsOf(was) === wordsOf(e) && !isPersons(was) ? unmarked(e) : marked(e);
  });
  return next;
}

const propNames = (spec) => (Array.isArray(spec?.props) ? spec.props.map((p) => p?.name).filter((n) => typeof n === 'string') : []);

function fitted(example, lost) {
  const props = example.props;
  if (!props || typeof props !== 'object' || Array.isArray(props) || !Object.keys(props).some((k) => lost.has(k))) return marked(example);
  return marked({ ...example, props: Object.fromEntries(Object.entries(props).filter(([k]) => !lost.has(k))) });
}

export function carryPersonExamples(generated, previous, atStart = null) {
  const seen = atStart ?? {};
  const now = new Map(examplesOf(previous).map((e) => [e.id, e]));
  const still = new Set(propNames(generated));
  const lost = new Set(Array.isArray(generated?.props) ? propNames(previous).filter((n) => !still.has(n)) : []);
  const given = Array.isArray(generated?.examples) ? generated.examples : [];
  const removed = (e) => isExample(e) && Object.hasOwn(seen, e.id) && !now.has(e.id);
  const carried = [];
  const examples = given.filter((e) => !removed(e)).map((e) => {
    const mine = isExample(e) ? now.get(e.id) : null;
    if (!isPersons(mine)) return unmarked(e);
    const changedSince = seen[e.id] !== printOf(mine) && wordsOf(mine) !== wordsOf(e);
    if (!changedSince) return marked(e);
    carried.push(e.id);
    return fitted(mine, lost);
  });
  const has = new Set(examplesOf({ examples: given }).map((e) => e.id));
  for (const [id, mine] of now) {
    if (!isPersons(mine) || has.has(id)) continue;
    carried.push(id);
    examples.push(fitted(mine, lost));
  }
  return { carried, examples: examples.length || Array.isArray(generated?.examples) ? examples : undefined };
}
