import path from 'node:path';
import * as S from '../store.js';
import { lintFiles, lintBatch } from './lint.js';

const words = (re) => (text) => re.test(text);
const all = (...tests) => (text) => tests.every((t) => t(text));

const RULE_CHECKS = [
  { id: 'overflow', by: 'rendered', rules: ['overflow', 'truncation', 'clipped'], what: 'text that runs out of its frame or is cut off', match: words(/\b(overflows?|truncat\w*|long (?:text|labels?|names?))\b/i) },
  {
    id: 'page-states',
    by: 'spec',
    what: 'scenes whose spec has no loading, empty or error state',
    partly: () => true,
    match: all(words(/\bloading\b/i), words(/\bempty\b/i), words(/\berror\b/i), words(/\b(pages?|scenes?|screens?)\b/i)),
  },
];

export function checksFor(rule) {
  const text = `${rule.title || ''}\n${rule.rule || ''}`;
  const own = rule.check?.pattern ? [{ id: 'pattern', by: 'linter', what: `matches of its own pattern /${rule.check.pattern}/ in the CSS and TSX`, partly: false, rule: `rule:${rule.id}` }] : [];
  return [...own, ...RULE_CHECKS.filter((c) => c.match(text)).map((c) => ({ id: c.id, by: c.by, what: c.what, partly: Boolean(c.partly?.(text)) }))];
}

export function missingPageStates(spec) {
  const names = [spec?.states, spec?.examples].flatMap((list) => (Array.isArray(list) ? list : [])).map((s) => `${s?.id || ''} ${s?.label || ''}`.toLowerCase());
  return ['loading', 'empty', 'error'].filter((want) => !names.some((n) => n.includes(want)));
}

const NOT_DRAWN = ['render-error', 'blank', 'does-not-compile'];

function verdict(check, { lint, rendered, spec, kind }) {
  const def = check.rule ? { by: 'linter', rules: [check.rule] } : RULE_CHECKS.find((c) => c.id === check.id);
  if (def.by === 'spec') {
    if (kind !== 'page') return null;
    const missing = missingPageStates(spec);
    return missing.length ? { status: 'fails', found: [{ text: `It shows no ${missing.join(', ')} state`, rule: 'page-states' }] } : { status: 'passes', found: [] };
  }
  const found = def.by === 'linter' ? lint : rendered;
  if (!found) return { status: 'unknown', found: [] };
  const hits = new Map(found.filter((w) => def.rules.includes(w.rule)).map((w) => [w.text, { text: w.text, rule: w.rule, ...(w.cells?.length ? { cells: w.cells } : {}) }]));
  if (hits.size) return { status: 'fails', found: [...hits.values()] };
  const missed = def.by === 'linter'
    ? Boolean(spec?.link) || found.some((w) => w.rule === 'rule-pattern-slow' && w.of === check.rule)
    : (Boolean(spec?.link) && kind !== 'shell') || found.some((w) => NOT_DRAWN.includes(w.rule));
  return { status: missed ? 'unknown' : 'passes', found: [] };
}

function renderedFindings(art, code) {
  const state = S.checksState(art.kind, art.name);
  if (state.current) return state.findings;
  if (state.checked) return null;
  const from = art.spec.approvedFrom;
  if (!from?.run) return null;
  try {
    const v = S.getRun(from.run).variants.find((x) => x.id === from.variant);
    if (!v?.checked) return null;
    if (S.codeHash(S.readCode(S.variantDir(from.run, from.variant))) !== S.codeHash(code)) return null;
    return (v.warnings || []).filter((w) => w.file === S.RENDERED);
  } catch {
    return null;
  }
}

const saidOn = (spec, rule) => (typeof spec.rules?.[rule.id] === 'string' && S.builtWithRule(spec.rulesFor?.[rule.id], rule) ? spec.rules[rule.id] : '');

function rulesOf(inputs, rules) {
  return rules.map((rule) => {
    const checks = checksFor(rule);
    const seen = checks.map((c) => verdict(c, inputs)).filter(Boolean);
    const found = [...new Map(seen.flatMap((v) => v.found).map((f) => [f.text, f])).values()];
    const said = saidOn(inputs.spec, rule);
    const passed = seen.length > 0 && seen.every((v) => v.status === 'passes');
    const state = found.length ? 'broken' : passed && !(said && checks.some((c) => c.partly)) ? 'passed' : said ? 'said' : 'open';
    return { id: rule.id, title: rule.title, rule: rule.rule, state, found, said };
  });
}

export const rulesToAnswer = (kind, name, spec) => S.standardsFor(kind, name).filter((r) => !saidOn(spec, r) && checksFor(r).every((c) => c.partly || (c.by === 'spec' && kind !== 'page'))).map((r) => r.id);

export function rulesOn(kind, name, runId) {
  const rules = S.standardsFor(kind, name);
  if (!rules.length) return {};
  return lintBatch(() => {
    const out = {};
    const inputs = (code, spec, rendered) => ({ kind, spec, lint: lintFiles(code, { kind, name }), rendered });
    const art = S.listArtifacts().find((a) => a.kind === kind && a.name === name);
    if (art?.hasCode) {
      const code = S.readCode(S.artifactDir(kind, name));
      out.now = rulesOf(inputs(code, art.spec, renderedFindings(art, code)), rules);
    }
    const run = runId ? S.getRun(runId) : null;
    for (const v of run?.kind === kind && run.name === name ? run.variants : []) {
      if (v.status !== 'ready') continue;
      const dir = S.variantDir(run.id, v.id);
      const spec = S.readJson(path.join(dir, 'spec.json'), {});
      out[v.id] = rulesOf(inputs(S.readCode(dir), spec, v.checked && v.checkedTokens === S.checkBasis() ? (v.warnings || []).filter((w) => w.file === S.RENDERED || w.rule === 'does-not-compile') : null), rules);
    }
    return out;
  });
}

export function ruleEffects() {
  return lintBatch(effectsOfRules);
}

function effectsOfRules() {
  const standards = S.getStandards();
  const approved = S.listArtifacts().filter((a) => a.hasCode && a.spec.builtAgainst);
  const cache = new Map();
  const inputsOf = (art) => {
    const key = `${art.kind}/${art.name}`;
    if (!cache.has(key)) {
      const code = S.readCode(S.artifactDir(art.kind, art.name));
      cache.set(key, { kind: art.kind, spec: art.spec, lint: lintFiles(code, { kind: art.kind, name: art.name }), rendered: renderedFindings(art, code) });
    }
    return cache.get(key);
  };
  const out = {};
  for (const rule of standards) {
    const scoped = approved.filter((a) => S.inScope(a.kind, a.name)(rule));
    const ref = (a) => ({ kind: a.kind, name: a.name });
    const builtWith = scoped.filter((a) => S.builtWithRule((a.spec.builtAgainst.standards || {})[rule.id], rule));
    const checks = checksFor(rule);
    const results = checks.map((check) => {
      const failing = [];
      const unknown = [];
      for (const a of scoped) {
        const v = verdict(check, inputsOf(a));
        if (!v) continue;
        if (v.status === 'fails') failing.push({ ...ref(a), texts: v.found.slice(0, 3).map((f) => f.text) });
        else if (v.status === 'unknown') unknown.push(ref(a));
      }
      return { id: check.id, failing, unknown };
    });
    out[rule.id] = { inScope: scoped.length, builtWith: builtWith.map(ref), checks, results };
  }
  return out;
}
