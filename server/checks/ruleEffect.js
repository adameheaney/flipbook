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
  const names = (Array.isArray(spec?.states) ? spec.states : []).map((s) => `${s?.id || ''} ${s?.label || ''}`.toLowerCase());
  return ['loading', 'empty', 'error'].filter((want) => !names.some((n) => n.includes(want)));
}

function verdict(check, { lint, rendered, spec, kind }) {
  const def = check.rule ? { by: 'linter', rules: [check.rule] } : RULE_CHECKS.find((c) => c.id === check.id);
  if (def.by === 'spec') {
    if (kind !== 'page') return null;
    const missing = missingPageStates(spec);
    return missing.length ? { status: 'fails', texts: [`Its spec has no ${missing.join(', ')} state`] } : { status: 'passes', texts: [] };
  }
  const found = def.by === 'linter' ? lint : rendered;
  if (!found) return { status: 'unknown', texts: [] };
  const texts = found.filter((w) => def.rules.includes(w.rule)).map((w) => w.text);
  return texts.length ? { status: 'fails', texts: [...new Set(texts)] } : { status: 'passes', texts: [] };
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
        if (v.status === 'fails') failing.push({ ...ref(a), texts: v.texts.slice(0, 3) });
        else if (v.status === 'unknown') unknown.push(ref(a));
      }
      return { id: check.id, failing, unknown };
    });
    out[rule.id] = { inScope: scoped.length, builtWith: builtWith.map(ref), checks, results };
  }
  return out;
}
