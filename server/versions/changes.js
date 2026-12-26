import * as S from '../store.js';
import { exampleKind } from '../useCases.js';
import { ruleChanged } from '../history/labels.js';
import { indexFile, parse, byId } from './files.js';
import { knobWords } from '../rounds/knobs.js';
import { withoutMarks } from '../rounds/personExamples.js';

export const clip = (s, n = 80) => {
  const one = String(s || '').replace(/\s+/g, ' ').trim();
  return one.length > n ? `${one.slice(0, n - 1).trimEnd()}…` : one;
};

export function tokenChanges(beforeText, afterText) {
  return S.tokenChangeLines(S.flattenTokens(parse(beforeText, {})), S.flattenTokens(parse(afterText, {})));
}

function ruleChanges(beforeText, afterText) {
  const list = (text) => {
    const value = parse(text, []);
    return Array.isArray(value) ? value.filter((r) => r && typeof r === 'object').map(S.normalizedRule) : [];
  };
  const a = new Map(list(beforeText).map((r) => [r.id, r]));
  const b = new Map(list(afterText).map((r) => [r.id, r]));
  const out = [];
  for (const [id, r] of b) {
    if (!a.has(id)) out.push(`Adds rule "${r.title || 'Untitled rule'}"`);
    else if (ruleChanged(a.get(id), r) || S.ruleLevel(a.get(id)) !== S.ruleLevel(r)) out.push(`Changes rule "${r.title || 'Untitled rule'}"`);
  }
  for (const [id, r] of a) if (!b.has(id)) out.push(`Removes rule "${r.title || 'Untitled rule'}"`);
  return out;
}

function itemChanges(before, after, name) {
  const a = withoutMarks(parse(before['spec.json'], {}));
  const b = withoutMarks(parse(after['spec.json'], {}));
  const out = [];
  const lists = [
    ['example', a.examples, b.examples, (x) => x.label || x.id, (x) => x.id],
    ['state', a.states, b.states, (x) => x.label || x.id, (x) => x.id],
    ['transition', a.transitions, b.transitions, (x) => `${x.from} to ${x.to}`, (x) => `${x.from}>${x.to}`],
  ];
  for (const [noun, was, now, label, key] of lists) {
    const x = new Map((Array.isArray(was) ? was : []).filter(Boolean).map((e) => [key(e), e]));
    const y = new Map((Array.isArray(now) ? now : []).filter(Boolean).map((e) => [key(e), e]));
    for (const [k, e] of y) {
      if (!x.has(k)) out.push(`Adds ${noun} "${label(e)}" to ${name}`);
      else if (JSON.stringify(x.get(k)) !== JSON.stringify(e)) out.push(`Changes ${noun} "${label(e)}" in ${name}`);
    }
    for (const [k, e] of x) if (!y.has(k)) out.push(`Removes ${noun} "${label(e)}" from ${name}`);
  }
  const knobs = new Map((Array.isArray(a.knobs) ? a.knobs : []).filter(Boolean).map((k) => [k.id, k]));
  const tuned = [];
  for (const k of Array.isArray(b.knobs) ? b.knobs.filter(Boolean) : []) {
    const was = knobs.get(k.id);
    if (was && was.default !== k.default) tuned.push(`${k.label || k.id}: ${knobWords(k, k.default)}`);
  }
  if (tuned.length) out.push(`Tuned ${tuned.join(', ')}`);
  if ((a.description || '') !== (b.description || '')) out.push('Purpose rewritten');
  if (JSON.stringify(a.props || []) !== JSON.stringify(b.props || [])) out.push('Props changed');
  const differs = (test) => {
    const pick = (files) => JSON.stringify(Object.keys(files).filter(test).sort().map((f) => [f, files[f]]));
    return pick(before) !== pick(after);
  };
  if (differs((f) => f.endsWith('.css'))) out.push(tuned.length ? 'Styles changed (the tuned values)' : 'Styles changed');
  if (differs((f) => f.endsWith('.tsx') && !f.endsWith('.demo.tsx'))) out.push('Structure or behavior changed');
  return out;
}

export function changesBetween(kind, name, before, after) {
  if (kind === 'tokens') return tokenChanges(before['tokens.json'], after['tokens.json']);
  if (kind === 'rules') return ruleChanges(before['standards.json'], after['standards.json']);
  if (kind === 'product') return S.productChangeLines(before['product.md'], after['product.md']);
  if (kind === 'design-brief') return S.designBriefChangeLines(before['design-brief.md'], after['design-brief.md']);
  return itemChanges(before, after, name);
}

export function tokensUnder(at) {
  const tokens = S.readJson(indexFile('tokens', 'tokens'), null);
  const head = tokens && Array.isArray(tokens.versions) ? byId(tokens, tokens.head) : null;
  return head && (!at || head.at <= at) ? head.id : null;
}

export function inWords(text, knobs = []) {
  if (!/var\(/.test(String(text))) return text;
  const options = knobs.flatMap((k) => (Array.isArray(k?.options) ? k.options : [])).filter((o) => o && o.label);
  return String(text).replace(/var\(\s*--([\w-]+)[^)]*\)/g, (css, name) => options.find((o) => o.value === css)?.label || name.replace(/-/g, ' '));
}

export function summarize(changes) {
  if (!changes.length) return 'Changed';
  const say = (line) =>
    line
      .replace(/^Adds dark value of token (\S+): [\s\S]*$/, 'Added a dark value for $1')
      .replace(/^Changes dark value of token (\S+): [\s\S]*$/, 'Changed $1 in dark')
      .replace(/^Removes dark value of token (\S+)$/, 'Removed the dark value of $1')
      .replace(/^Changes token (\S+): [\s\S]*$/, 'Changed $1')
      .replace(/^Adds token (\S+): [\s\S]*$/, 'Added $1')
      .replace(/^Removes token (\S+)$/, 'Removed $1')
      .replace(/^Adds /, 'Added ')
      .replace(/^Changes /, 'Changed ')
      .replace(/^Removes /, 'Removed ')
      .replace(/ (to|in|from) [A-Z][A-Za-z0-9]*$/, '');
  if (changes.length === 1) return clip(say(changes[0]), 70);
  return `${clip(say(changes[0]), 48)}, and ${changes.length - 1} more`;
}

export function telling(marked, markedBefore, after) {
  const spec = withoutMarks(marked);
  const before = withoutMarks(markedBefore);
  const examples = (Array.isArray(spec?.examples) ? spec.examples : []).filter((e) => e && typeof e.id === 'string');
  const was = new Map((Array.isArray(before?.examples) ? before.examples : []).filter(Boolean).map((e) => [e.id, JSON.stringify(e)]));
  const changed = before ? examples.find((e) => was.get(e.id) !== JSON.stringify(e)) : null;
  const next = !changed && after ? examples.find((e) => e.id === telling(after, spec)) : null;
  return (changed || next || examples.find((e) => exampleKind(e) === 'use') || examples[0])?.id || spec?.states?.[0]?.id || 'default';
}

export const sameCode = (a, b) => {
  const code = (v) => JSON.stringify(Object.entries(v?.files || {}).filter(([f]) => f !== 'spec.json').sort());
  return code(a) === code(b);
};
export const without = (spec, keys) => JSON.stringify(Object.fromEntries(Object.entries(withoutMarks(spec) || {}).filter(([k]) => !keys.includes(k))));
