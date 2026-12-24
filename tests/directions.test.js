import './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { FLAVORS } from '../server/directions/flavorData.js';
import { LIBRARIES, LIBRARY_KINDS } from '../server/directions/libraryData.js';
import { REFERENCES, REFERENCE_GROUPS } from '../server/directions/referenceData.js';
import { PATTERNS, PATTERN_USES } from '../server/directions/patternData.js';
import { ROLES } from '../server/tokenRoles.js';

const words = (t) => t.trim().split(/\s+/).length;
const MODES = ['look', 'anatomy', 'both'];

function checkCommon(e) {
  assert.match(e.id, /^[a-z0-9][a-z0-9-]*$/, e.id);
  assert.ok(typeof e.name === 'string' && e.name.length > 0 && e.name.length <= 40, `${e.id}: name`);
  assert.ok(MODES.includes(e.mode), `${e.id}: mode ${e.mode}`);
  assert.ok(typeof e.line === 'string' && e.line.length > 0 && e.line.length < 100, `${e.id}: one-liner of ${e.line?.length} characters`);
  const n = words(e.guidance || '');
  assert.ok(n >= 80 && n <= 160, `${e.id}: ${n} words of guidance`);
  assert.ok(Array.isArray(e.refs) && e.refs.length >= 1 && e.refs.length <= 3, `${e.id}: references`);
  for (const r of e.refs) assert.ok(typeof r.title === 'string' && r.title && /^https:\/\/\S+$/.test(r.url), `${e.id}: ${r.url}`);
  for (const text of [e.name, e.line, e.guidance, ...e.refs.map((r) => r.title)]) assert.doesNotMatch(text, /\u2014/, `${e.id} has an em dash`);
  assert.doesNotMatch(e.guidance, /#[0-9a-f]{3,8}\b/i, `${e.id} gives a raw color`);
}

describe('the built-in libraries', () => {
  test('there are some, each of a known kind, with every field', () => {
    assert.ok(LIBRARIES.length >= 1);
    const kinds = LIBRARY_KINDS.map((k) => k.id);
    assert.equal(new Set(kinds).size, kinds.length);
    for (const k of LIBRARY_KINDS) assert.ok(k.name, k.id);
    for (const l of LIBRARIES) {
      checkCommon(l);
      assert.ok(kinds.includes(l.kind), `${l.id}: kind ${l.kind}`);
      assert.ok(['yes', 'partly', 'no'].includes(l.rebuildable), `${l.id}: rebuildable ${l.rebuildable}`);
      for (const field of ['builtOn', 'styling', 'frameworks', 'license']) assert.ok(typeof l[field] === 'string' && l[field], `${l.id}: ${field}`);
    }
  });
});

describe('the built-in references', () => {
  test('there are some, each in a known group, with every field', () => {
    assert.ok(REFERENCES.length >= 1);
    assert.equal(new Set(REFERENCE_GROUPS).size, REFERENCE_GROUPS.length);
    for (const r of REFERENCES) {
      checkCommon(r);
      assert.ok(['system', 'app'].includes(r.kind), `${r.id}: kind ${r.kind}`);
      assert.ok(REFERENCE_GROUPS.includes(r.group), `${r.id}: group ${r.group}`);
      assert.ok(typeof r.platforms === 'string' && r.platforms, `${r.id}: platforms`);
    }
  });
});

describe('the built-in patterns', () => {
  test('there are some, each with known uses, a one-liner, a preview and pages', () => {
    assert.ok(PATTERNS.length >= 1);
    assert.equal(new Set(PATTERN_USES).size, PATTERN_USES.length);
    for (const p of PATTERNS) {
      assert.match(p.id, /^[a-z0-9][a-z0-9-]*$/, p.id);
      assert.ok(typeof p.name === 'string' && p.name.length > 0 && p.name.length <= 40, `${p.id}: name`);
      assert.ok(Array.isArray(p.uses) && p.uses.length >= 1 && p.uses.every((u) => PATTERN_USES.includes(u)), `${p.id}: uses`);
      assert.ok(typeof p.line === 'string' && p.line.length > 0 && p.line.length < 100 && /[.]$/.test(p.line), `${p.id}: one-liner`);
      assert.ok(typeof p.preview === 'string' && p.preview, `${p.id}: preview`);
      assert.ok(Array.isArray(p.refs), `${p.id}: references`);
      for (const r of p.refs) assert.ok(typeof r.title === 'string' && r.title && /^https:\/\/\S+$/.test(r.url), `${p.id}: ${r.url}`);
      for (const text of [p.name, p.line, p.guidance, ...p.refs.map((r) => r.title)]) assert.doesNotMatch(text, /\u2014/, `${p.id} has an em dash`);
    }
  });

  test('every pattern has guidance for the designer', () => {
    for (const p of PATTERNS) assert.ok(words(p.guidance || '') >= 30, `${p.id}: ${words(p.guidance || '')} words of guidance`);
  });
});

test('the motion tokens a built-in direction names are standard roles', () => {
  const plain = new Set(['and', 'closest', 'keep', 'long', 'radius']);
  const unknown = (text) => [...text.matchAll(/([a-z-]+) (duration|easing)s?\b/gi)].filter(([, name, kind]) => !plain.has(name.toLowerCase()) && !ROLES.some((r) => r.path === `motion.${kind.toLowerCase()}.${name.toLowerCase()}`)).map(([found]) => found);
  assert.deepEqual(unknown('the slow duration, the standard easing, the move duration and the exit easing'), ['slow duration', 'standard easing']);
  for (const e of [...FLAVORS, ...LIBRARIES, ...REFERENCES, ...PATTERNS]) assert.deepEqual(unknown(`${e.line} ${e.guidance}`), [], e.id);
});

test('ids and names are unique across flavors, libraries, references and patterns, and none uses an own prefix', () => {
  const all = [...FLAVORS, ...LIBRARIES, ...REFERENCES, ...PATTERNS];
  const ids = all.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, `repeated: ${ids.filter((id, i) => ids.indexOf(id) !== i).join(', ')}`);
  const names = all.map((e) => e.name.toLowerCase());
  assert.equal(new Set(names).size, names.length, `repeated: ${names.filter((n, i) => names.indexOf(n) !== i).join(', ')}`);
  for (const id of ids) assert.doesNotMatch(id, /^y[lrp]?-/, `${id} looks like one of the person's own`);
});

describe('finding a direction by the words a person uses', async () => {
  const { findDirection, saveOwn } = await import('../server/directions/flavors.js');
  const has = (id) => [...FLAVORS, ...LIBRARIES, ...REFERENCES].some((e) => e.id === id);

  test('an exact id or name wins, then one loose match, never a guess between several', () => {
    if (has('base-ui')) assert.equal(findDirection('Base UI')?.id, 'base-ui');
    if (has('material-3')) assert.equal(findDirection('Material Design')?.id, 'material-3');
    if (has('shadcn')) assert.equal(findDirection('shadcn style')?.id, 'shadcn');
    if (has('radix-primitives')) assert.equal(findDirection('Radix')?.id, 'radix-primitives');
    if (REFERENCES.filter((r) => /^apple/i.test(r.name)).length > 1) assert.equal(findDirection('Apple'), null);
    assert.equal(findDirection('zz'), null);
    assert.equal(findDirection('nothing like this at all'), null);
  });

  test('a type that is not one of the three is refused as a bad request', () => {
    for (const type of ['constructor', 'toString', '__proto__', 'nope']) {
      assert.throws(() => saveOwn(type, { name: 'X', guidance: 'three words here' }), (e) => e.status === 400, type);
    }
  });
});
