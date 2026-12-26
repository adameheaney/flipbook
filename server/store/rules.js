import path from 'node:path';
import { ruleScopeOf } from '../kinds.js';
import { getRoot, HttpError } from './root.js';
import { NAME_RE } from './names.js';
import { assertParses, hash, readJson, readText, writeJson, writeText } from './files.js';

const standardsFile = () => path.join(getRoot(), 'standards.json');
export const getStandards = () => {
  const list = readJson(standardsFile(), []);
  return Array.isArray(list) ? list : [];
};
export function assertStandardsReadable() {
  assertParses(standardsFile());
  if (!Array.isArray(readJson(standardsFile(), []))) throw new HttpError(409, 'standards.json is not a list of rules, so Flipbook changes nothing in it. Fix it by hand first.');
}
export function saveStandards(list) {
  assertStandardsReadable();
  writeJson(standardsFile(), normalizeStandards(list, getStandards()));
}
export const writeStandardsAsIs = (list) => writeJson(standardsFile(), list);
export function restoreStandards(list) {
  const now = readText(standardsFile());
  if (now?.trim() && !Array.isArray(readJson(standardsFile(), null))) writeText(`${standardsFile()}.broken`, now);
  writeJson(standardsFile(), Array.isArray(list) ? list.map(normalizedRule) : []);
}
export const RULE_SCOPES = ['all', 'component', 'page'];
export const SAID_LIMIT = 300;
export const ruleLevel = (s) => (s?.level === 'prefer' ? 'prefer' : 'must');
export const ruleItems = (s) => (Array.isArray(s?.items) ? s.items.filter((x) => typeof x === 'string' && x) : []);
const trimmed = (v) => (typeof v === 'string' ? v.trim() : '');
const asText = (v) => (typeof v === 'string' ? v : String(v ?? ''));

const REPEATS = /^(?:[*+]|\{\d+,\d*\})/;

function nestedQuantifier(pattern) {
  const groups = [];
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (inClass) {
      if (c === ']') inClass = false;
      continue;
    }
    if (c === '[') inClass = true;
    else if (c === '(') {
      groups.push(false);
      if (pattern[i + 1] === '?') {
        i++;
        if (pattern[i + 1] === '<' && pattern[i + 2] !== '=' && pattern[i + 2] !== '!') i = Math.max(i, pattern.indexOf('>', i));
        else i++;
      }
    } else if (c === ')') {
      const inner = groups.pop();
      const repeated = REPEATS.test(pattern.slice(i + 1));
      if (inner && repeated) return true;
      if (groups.length && (inner || repeated)) groups[groups.length - 1] = true;
    } else if (groups.length && (c === '*' || c === '+' || c === '?' || (c === '{' && /^\{\d+(?:,\d*)?\}/.test(pattern.slice(i))))) groups[groups.length - 1] = true;
  }
  return false;
}

function compileRulePattern(pattern, title = '') {
  const of = `The check pattern of the rule${title ? ` "${title}"` : ''}`;
  let re;
  try {
    re = new RegExp(pattern, 'g');
  } catch (e) {
    throw new HttpError(400, `${of} is not a valid regular expression: ${e.message}`);
  }
  if (nestedQuantifier(pattern)) throw new HttpError(400, `${of} repeats a group that itself repeats, such as (\\s*)*, which can take forever to run. Write it without the outer repeat.`);
  return re;
}

export function normalizeRule(r) {
  if (!r || typeof r !== 'object') throw new HttpError(400, 'Every rule is an object with an id, a title and a rule.');
  const out = { id: trimmed(asText(r.id)), title: asText(r.title), rule: asText(r.rule), scope: RULE_SCOPES.includes(r.scope) ? r.scope : 'all' };
  if (r.level === 'must' || r.level === 'prefer') out.level = r.level;
  const items = [...new Set((Array.isArray(r.items) ? r.items : []).map((x) => trimmed(asText(x))).filter(Boolean))];
  const bad = items.find((x) => !NAME_RE.test(x));
  if (bad) throw new HttpError(400, `"${bad}" is not an item name. Items are PascalCase names of components, scenes or app shells, such as Avatar.`);
  if (items.length) out.items = items;
  if (r.source && typeof r.source === 'object') {
    const source = {};
    if (r.source.by === 'person' || r.source.by === 'agent') source.by = r.source.by;
    const said = trimmed(r.source.said).slice(0, SAID_LIMIT).trim();
    if (said) source.said = said;
    const at = trimmed(r.source.at);
    if (at && !Number.isNaN(Date.parse(at))) source.at = at;
    if (Object.keys(source).length) out.source = source;
  }
  const pattern = r.check && typeof r.check === 'object' && typeof r.check.pattern === 'string' ? r.check.pattern : '';
  if (pattern.trim()) {
    compileRulePattern(pattern, out.title.trim());
    const message = trimmed(r.check.message).slice(0, SAID_LIMIT).trim();
    out.check = { pattern, ...(message ? { message } : {}) };
  }
  return out;
}

export function normalizedRule(r) {
  try {
    return normalizeRule(r);
  } catch {
    return r;
  }
}

export const ruleKey = (r) => JSON.stringify(r && typeof r === 'object' ? { ...normalizedRule(r), level: ruleLevel(r) } : r ?? null);

export function normalizeStandards(list, stored = []) {
  if (!Array.isArray(list)) throw new HttpError(400, 'Send the rules as a list.');
  const known = new Set((Array.isArray(stored) ? stored : []).map(ruleKey));
  const fresh = list.map((r) => !known.has(ruleKey(r)));
  const out = list.map((r, i) => (fresh[i] ? normalizeRule(r) : normalizedRule(r)));
  const count = new Map();
  for (const r of out) if (r?.id) count.set(r.id, (count.get(r.id) || 0) + 1);
  const twice = out.find((r, i) => fresh[i] && r.id && count.get(r.id) > 1);
  if (twice) throw new HttpError(400, `Two rules have the id "${twice.id}".`);
  return out;
}

export const inScope = (kind, name) => (s) => (!s.scope || s.scope === 'all' || s.scope === ruleScopeOf(kind)) && (!name || !ruleItems(s).length || ruleItems(s).includes(name));
export const standardsFor = (kind, name) => getStandards().filter(inScope(kind, name));
export const standardHash = (s) => 'r2:' + hash(JSON.stringify([s.title, s.rule, ruleLevel(s), s.check?.pattern || '']));
export const legacyStandardHash = (s) => hash(`${s.title}\n${s.rule}`);
export const builtWithRule = (stored, s) => stored === standardHash(s) || (typeof stored === 'string' && !stored.startsWith('r2:') && stored === legacyStandardHash(s));
