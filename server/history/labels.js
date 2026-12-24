const q = (s) => `"${s}"`;
const list = (names) => (names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`);
const sum = (lines, fallback) => (!lines.length ? fallback : lines.length === 1 ? lines[0] : `${lines[0]}, and ${lines.length - 1} more ${lines.length === 2 ? 'change' : 'changes'}`);
const levelOf = (r) => (r.level === 'prefer' ? 'prefer' : 'must');
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const itemsOf = (r) => (Array.isArray(r?.items) ? r.items.filter((x) => typeof x === 'string' && x) : []);

export const ruleChanged = (old, now) => old.title !== now.title || old.rule !== now.rule || (old.scope || 'all') !== (now.scope || 'all') || !same(itemsOf(old), itemsOf(now)) || !same(old.check, now.check);

function changedProps(a = {}, b = {}) {
  return [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter((k) => !same(a?.[k], b?.[k]));
}

function itemLines(before = [], after = [], noun, name) {
  const out = [];
  const was = new Map(before.map((x) => [x.id, x]));
  const now = new Map(after.map((x) => [x.id, x]));
  const label = (x) => x.label || x.id;
  for (const x of after) {
    const old = was.get(x.id);
    if (!old) {
      out.push(`Added ${noun} ${q(label(x))} to ${name}`);
      continue;
    }
    if (label(old) !== label(x)) out.push(`Renamed ${noun} ${q(label(old))} to ${q(label(x))} in ${name}`);
    const props = noun === 'example' ? changedProps(old.props, x.props) : changedProps(old.via?.props, x.via?.props);
    if (props.length) out.push(`Changed ${label(x)}'s ${list(props)} in ${name}`);
    if (noun === 'state' && (old.via?.pseudo || '') !== (x.via?.pseudo || '')) out.push(`Changed how ${label(x)} is reached in ${name}`);
    if (noun === 'example' && (old.note || '') !== (x.note || '')) out.push(`Changed the note on ${label(x)} in ${name}`);
  }
  for (const x of before) if (!now.has(x.id)) out.push(`Removed ${noun} ${q(label(x))} from ${name}`);
  return out;
}

function transitionLines(before = [], after = [], name, states = []) {
  const key = (t) => `${t.from}>${t.to}`;
  const label = (id) => states.find((s) => s.id === id)?.label || id;
  const was = new Map(before.map((t) => [key(t), t]));
  const now = new Map(after.map((t) => [key(t), t]));
  const out = [];
  for (const t of after) {
    const old = was.get(key(t));
    if (!old) out.push(`Added the transition ${label(t.from)} to ${label(t.to)} in ${name}`);
    else if (!same(old, t)) out.push(`Changed the transition ${label(t.from)} to ${label(t.to)} in ${name}`);
  }
  for (const t of before) if (!now.has(key(t))) out.push(`Removed the transition ${label(t.from)} to ${label(t.to)} in ${name}`);
  return out;
}

export function groupLabel(name, group) {
  const to = typeof group === 'string' ? group.trim() : '';
  return to ? `Moved ${name} to ${to}` : `Removed ${name} from its group`;
}

export function specLabel(name, before = {}, change = {}) {
  const lines = [];
  if ('examples' in change) lines.push(...itemLines(before.examples, change.examples, 'example', name));
  if ('states' in change) lines.push(...itemLines(before.states, change.states, 'state', name));
  if ('transitions' in change) lines.push(...transitionLines(before.transitions, change.transitions, name, change.states || before.states));
  if ('description' in change && (before.description || '') !== (change.description || '')) lines.push(`Changed what ${name} is for`);
  if ('shell' in change && !same(before.shell, change.shell)) lines.push(`Changed the app shell of ${name}`);
  if ('group' in change && (before.group || '') !== String(change.group || '').trim()) lines.push(groupLabel(name, change.group));
  return sum(lines, `Changed ${name}`);
}

export function tokensLabel(before = [], after = []) {
  const was = new Map(before.map((t) => [t.path, t]));
  const now = new Map(after.map((t) => [t.path, t]));
  const added = after.filter((t) => !was.has(t.path)).map((t) => t.path);
  const removed = before.filter((t) => !now.has(t.path)).map((t) => t.path);
  const changed = after.filter((t) => was.has(t.path) && (was.get(t.path).value !== t.value || (was.get(t.path).dark || '') !== (t.dark || '') || (was.get(t.path).description || '') !== (t.description || ''))).map((t) => t.path);
  const lines = [...changed.map((p) => `Changed token ${p}`), ...added.map((p) => `Added token ${p}`), ...removed.map((p) => `Removed token ${p}`)];
  if (lines.length > 1 && changed.length === lines.length) return `Changed tokens ${list(changed)}`;
  return sum(lines, 'Changed the tokens');
}

export function rulesLabel(before = [], after = []) {
  const was = new Map(before.map((r) => [r.id, r]));
  const now = new Map(after.map((r) => [r.id, r]));
  const name = (r) => q(r.title || r.rule?.slice(0, 40) || r.id);
  const lines = [];
  for (const r of after) {
    const old = was.get(r.id);
    if (!old) lines.push(`Added the rule ${name(r)}`);
    else if (ruleChanged(old, r)) lines.push(`Changed the rule ${name(r)}`);
    else if (levelOf(old) !== levelOf(r)) lines.push(`Made ${name(r)} ${levelOf(r) === 'must' ? 'a must' : 'a preference'}`);
  }
  for (const r of before) if (!now.has(r.id)) lines.push(`Removed the rule ${name(r)}`);
  if (!lines.length && after.length === before.length && after.some((r, i) => r.id !== before[i]?.id)) lines.push('Reordered the rules');
  return sum(lines, 'Changed the rules');
}

export function tokenRoundLabel(name, variant) {
  const letter = String(variant || '').toUpperCase();
  const title = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return title ? `Tokens: ${title} (variant ${letter})` : `Tokens: variant ${letter}`;
}
