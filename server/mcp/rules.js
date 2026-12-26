import * as S from '../store.js';
import { atomically } from '../history/history.js';
import { rulesLabel } from '../history/labels.js';
import { vetRule } from '../checks/ruleSource.js';
import { LEAVE_OUT, leftOut, notNamed, onPurpose, some } from './leaveOut.js';
import { ok, fail } from './kit.js';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const blank = (v) => !String(v ?? '').trim();

function ruleId(title, taken) {
  const base = String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '') || 'rule';
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

function unknownItems(rule) {
  const names = new Set(S.listArtifacts().map((a) => a.name));
  return S.ruleItems(rule).filter((n) => !names.has(n));
}

function saveRules(after) {
  return atomically(() => {
    S.saveStandards(after);
    S.logDecision({ action: 'standards-changed' });
  });
}

async function addRule(args) {
  const said = String(args.said || '').trim();
  if (!said) return fail('Give said: the person\'s own words that asked for this rule, quoted. A rule comes from something the person said, never from your own judgment.');
  const before = S.getStandards();
  const rule = S.normalizeRule({ id: ruleId(args.title || '', new Set(before.map((r) => r?.id))), title: args.title, rule: args.rule, scope: args.scope, level: args.level === 'must' ? 'must' : 'prefer', items: args.items, source: { by: 'agent', said, at: today() }, check: args.check });
  if (blank(rule.title) || blank(rule.rule)) return fail('A rule needs a title and a rule.');
  await saveRules([...before, rule]);
  const missing = unknownItems(rule);
  return ok({ added: rule, ...(missing.length ? { note: `No item is named ${missing.join(', ')} yet, so the rule applies to nothing until one is.` } : {}) });
}

const CHANGEABLE = ['title', 'rule', 'scope', 'level', 'items', 'check'];

async function changeRule(args) {
  const before = S.getStandards();
  const at = before.findIndex((r) => r?.id === args.id);
  if (at < 0) return fail(`There is no rule with the id "${args.id}". The ids are: ${before.map((r) => r?.id).join(', ') || '(no rules)'}.`);
  const old = before[at];
  const given = CHANGEABLE.filter((k) => Object.hasOwn(args, k));
  if (!given.length) return fail(`Give at least one of ${CHANGEABLE.join(', ')} to change.`);
  const said = String(args.said || '').trim();
  const merged = { ...old };
  for (const k of given) {
    if (args[k] === null) delete merged[k];
    else merged[k] = args[k];
  }
  const was = S.normalizedRule(old);
  if (JSON.stringify(was) === JSON.stringify(S.normalizeRule({ ...merged, source: old.source }))) return ok({ changed: [], note: 'Nothing changed: the rule already reads that way.' });
  const kept = said || String(old.source?.said || '');
  const rule = S.normalizeRule({ ...merged, source: { by: 'agent', ...(kept ? { said: kept } : {}), at: today() } });
  if (blank(rule.title) || blank(rule.rule)) return fail('A rule needs a title and a rule.');
  const after = before.map((r, i) => (i === at ? rule : r));
  await saveRules(after);
  return ok({ changed: rulesLabel([was], [rule]), before: was, rule });
}

async function removeRule(args) {
  const before = S.getStandards();
  const old = before.find((r) => r?.id === args.id);
  if (!old) return fail(`There is no rule with the id "${args.id}". The ids are: ${before.map((r) => r?.id).join(', ') || '(no rules)'}.`);
  await saveRules(before.filter((r) => r !== old));
  return ok({ removed: { id: old.id, title: old.title }, rules: before.length - 1 });
}

const ruleName = (r) => String(r?.id ?? '').trim() || String(r?.title ?? '').trim() || 'a rule with no id';

const sole = (rules, id) => (id && rules.filter((r) => r?.id === id).length === 1 ? rules.find((r) => r?.id === id) : undefined);

function filledIn(rule, old) {
  if (!old) return rule.level ? rule : { ...rule, level: 'prefer' };
  const same = rule.title === old.title && rule.rule === old.rule;
  const missing = ['scope', 'level', 'items', 'check', ...(same ? ['source'] : [])].filter((k) => !Object.hasOwn(rule, k) && old[k] !== undefined);
  return { ...rule, ...Object.fromEntries(missing.map((k) => [k, old[k]])) };
}

async function setRules(args) {
  if (!Array.isArray(args.rules)) return fail('Give the whole rules list as rules (action "list" reads it).');
  const before = S.getStandards();
  const was = new Map(before.map((s) => [s?.id, s]));
  const known = new Set(before.map(S.ruleKey));
  const given = S.normalizeStandards(args.rules.map((r) => (r && typeof r === 'object' && !known.has(S.ruleKey(r)) ? filledIn(r, sole(before, r.id)) : r)), before);
  const list = [];
  for (const r of given) {
    if (known.has(S.ruleKey(r))) {
      list.push(r);
      continue;
    }
    if (blank(r.id) || blank(r.title) || blank(r.rule)) return fail('Every rule needs an id, a title and a rule.');
    list.push(vetRule(r, was.get(r.id)));
  }
  const lost = notNamed(leftOut(before.map(ruleName), list.map(ruleName)), args);
  if (lost.length) return fail(`Nothing was changed. This list leaves out rules the person has: ${some(lost)}. To read the rules, use action "list". To add or change one, use "add" or "change", which keep the rest. ${onPurpose}`);
  await saveRules(list);
  return ok({ rules: list.length });
}

export async function manageRules(args) {
  switch (args.action) {
    case 'list':
      S.assertStandardsReadable();
      return ok({ rules: S.getStandards() });
    case 'add':
      return addRule(args);
    case 'change':
      return changeRule(args);
    case 'remove':
      return removeRule(args);
    case 'replace':
      return setRules(args);
    default:
      return fail('Give action: "list", "add", "change", "remove" or "replace".');
  }
}
