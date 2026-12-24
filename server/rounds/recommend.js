import { isItemKind } from '../kinds.js';
import { codeOf, decisionOf, isDecisionRound } from './decisions.js';

export const WHY_LIMIT = 160;

const variantsOf = (run) => (Array.isArray(run?.variants) ? run.variants : []);
const readyIds = (run) => variantsOf(run).filter((v) => v.status === 'ready').map((v) => v.id);
const recommendable = (run) => Boolean(run) && isItemKind(run.kind) && !run.import && !run.approved;
const roundSettled = (run) => variantsOf(run).length > 0 && !variantsOf(run).some((v) => v.status === 'generating');

export function recommendsOf(run) {
  const legacy = run?.recommend ? decisionOf(run, run.recommend.variant) : null;
  return { ...(legacy ? { [legacy.n]: run.recommend } : {}), ...(run?.recommends || {}) };
}

export function unrecommended(run) {
  const ready = new Set(readyIds(run));
  const given = recommendsOf(run);
  return run.decisions.filter((d) => !given[d.n] && d.options.filter((o) => ready.has(o)).length >= 2).map((d) => d.n);
}

export function wantsRecommend(run) {
  if (!recommendable(run) || !roundSettled(run)) return false;
  return isDecisionRound(run) ? unrecommended(run).length > 0 : !run.recommend && readyIds(run).length >= 2;
}

export function recommendAsk(run) {
  if (!isDecisionRound(run)) return 'Every variant is written: say which one you would pick. Call flipbook_write_variant on that variant with recommend { variant, why }, why in one sentence of under about 18 words.';
  const open = unrecommended(run);
  return `Every option is written: say which one you would pick in ${open.length === 1 ? `decision ${open[0]}` : `decisions ${open.join(', ')}`}. Call flipbook_write_variant again on one of them with recommend, a list of { variant, why }, one per decision, each why in one sentence of under about 18 words.`;
}

const said = ({ variant, why }) => ({ variant, why });

export function recommendSaid(run) {
  if (!isDecisionRound(run)) return run.recommend && variantsOf(run).some((v) => v.id === run.recommend.variant) ? { recommend: said(run.recommend) } : {};
  const given = Object.entries(recommendsOf(run));
  return given.length ? { recommends: Object.fromEntries(given.map(([n, r]) => [n, said(r)])) } : {};
}

function unwrap(text) {
  let out = String(text || '').trim();
  for (let was = ''; was !== out; ) {
    was = out;
    out = out.replace(/^(?:[#>]+\s+|[*_`]+)/, '').replace(/[*_`]+$/, '').trim();
  }
  return out;
}

export function capWhy(text) {
  let why = unwrap(text).replace(/\s+/g, ' ').replace(/^["']+|["']+$/g, '').trim();
  if (why.length <= WHY_LIMIT) return why;
  why = why.slice(0, WHY_LIMIT);
  const space = why.lastIndexOf(' ');
  return `${(space > WHY_LIMIT / 2 ? why.slice(0, space) : why).replace(/[\s,;:.-]+$/, '')}.`;
}

export function cleanRecommend(run, input, now = Date.now()) {
  if (!recommendable(run)) return { error: 'Only a design round of a component, scene or app shell takes a recommendation, not a tokens round.' };
  if (variantsOf(run).length < 2) return { error: 'A recommendation is for a round of two or more variants.' };
  const ids = variantsOf(run).map((v) => v.id);
  if (typeof input === 'string' || Array.isArray(input)) return { error: `recommend is an object: { "variant": "${ids[ids.length - 1]}", "why": "one short sentence" }.` };
  const given = input && typeof input === 'object' ? { variant: String(input.variant || '').trim().toLowerCase(), why: capWhy(input.why) } : null;
  if (!given?.variant || !ids.includes(given.variant)) return { error: `recommend.variant is one of the round's variants: ${ids.join(', ')}.` };
  if (!given.why) return { error: 'recommend.why says why, in one short sentence.' };
  const v = variantsOf(run).find((x) => x.id === given.variant);
  if (v.status !== 'ready') return { error: `Variant ${given.variant.toUpperCase()} is ${v.status}, so it cannot be recommended. Recommend a ready one.` };
  return { recommend: { variant: given.variant, why: given.why, at: now } };
}

export function cleanRecommends(run, input, now = Date.now()) {
  if (typeof input === 'string') return { error: 'recommend is a list, one per decision: [{ "variant": "1a", "why": "one short sentence" }].' };
  const list = Array.isArray(input) ? input : [input];
  if (!list.length) return { error: 'recommend is empty: give at least one { variant, why }.' };
  const recommends = {};
  for (const one of list) {
    const { recommend, error } = cleanRecommend(run, one, now);
    if (error) return { error };
    const n = decisionOf(run, recommend.variant)?.n;
    if (!n) return { error: `${codeOf(recommend.variant)} answers no decision of this round.` };
    if (recommends[n]) return { error: `Recommend one option per decision: ${codeOf(recommends[n].variant)} and ${codeOf(recommend.variant)} both answer decision ${n}.` };
    recommends[n] = recommend;
  }
  return { recommends };
}
