import { ROOT, put, read, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import { FLAVORS, FLAVOR_GROUPS } from '../server/directions/flavorData.js';
import { PATTERNS, PATTERN_USES } from '../server/directions/patternData.js';
import { LIBRARIES, LIBRARY_KINDS } from '../server/directions/libraryData.js';
import { REFERENCES, REFERENCE_GROUPS } from '../server/directions/referenceData.js';
import * as F from '../server/directions/flavors.js';
import { buildPrompt, DESIGN_FORMAT } from '../server/rounds/context.js';

const BRAND_DENY = [
  'apple', 'ios', 'macos', 'google', 'material design', 'material you', 'android', 'microsoft', 'windows', 'fluent', 'metro', 'ibm', 'carbon', 'stripe', 'linear', 'notion', 'airbnb', 'spotify', 'bloomberg', 'figma', 'vercel', 'github',
  'slack', 'duolingo', 'tailwind', 'bootstrap', 'gumroad', 'shopify', 'polaris', 'atlassian', 'jira', 'uber', 'twitter', 'facebook', 'meta', 'instagram', 'amazon', 'netflix', 'tesla', 'braun', 'muji', 'nintendo', 'robinhood', 'vs code',
  'visual studio', 'jetbrains', 'xcode', 'salesforce', 'dropbox', 'discord', 'tiktok', 'snapchat', 'pinterest', 'helvetica', 'ikea', 'samsung', 'sony', 'adobe', 'superhuman', 'arc browser', 'cloudscape', 'ant design',
];

const words = (t) => t.trim().split(/\s+/).length;

describe('the built-in flavors', () => {
  test('between 16 and 24, each in a known group, ids unique and kebab-case', () => {
    assert.ok(FLAVORS.length >= 16 && FLAVORS.length <= 24, String(FLAVORS.length));
    assert.equal(new Set(FLAVORS.map((f) => f.id)).size, FLAVORS.length);
    assert.equal(new Set(FLAVORS.map((f) => f.name.toLowerCase())).size, FLAVORS.length);
    for (const f of FLAVORS) {
      assert.match(f.id, /^[a-z][a-z0-9-]*$/);
      assert.ok(FLAVOR_GROUPS.includes(f.group), `${f.id}: ${f.group}`);
    }
    for (const g of FLAVOR_GROUPS) assert.ok(FLAVORS.some((f) => f.group === g), `nothing in ${g}`);
  });

  test('every flavor has every field: a name, a one-liner, guidance, a specimen and references that were read', () => {
    for (const f of FLAVORS) {
      assert.ok(f.name && f.name.length <= 24, f.id);
      assert.ok(f.line && f.line.length <= 100 && /[.]$/.test(f.line), `${f.id}: one-liner`);
      assert.ok(f.specimen && typeof f.specimen === 'object', `${f.id}: specimen`);
      assert.ok(Array.isArray(f.refs) && f.refs.length >= 1 && f.refs.length <= 2, `${f.id}: references`);
      for (const r of f.refs) assert.ok(r.title && /^https:\/\//.test(r.url), `${f.id}: ${r.url}`);
    }
  });

  test('guidance is 80 to 160 words and covers the axes a designer decides', () => {
    for (const f of FLAVORS) {
      const n = words(f.guidance);
      assert.ok(n >= 80 && n <= 160, `${f.id}: ${n} words`);
      for (const axis of ['Layout:', 'Density:', 'Type:', 'Shape:', 'Color:', 'Depth:', 'Imagery:', 'Motion', 'Avoid:', 'Suits']) assert.ok(f.guidance.includes(axis), `${f.id} does not say ${axis}`);
    }
  });

  test('no brand names, no em dashes, no raw values in what the designer and the person read', () => {
    for (const f of FLAVORS) {
      const text = `${f.name} ${f.line} ${f.guidance}`;
      for (const brand of BRAND_DENY) assert.doesNotMatch(text, new RegExp(`\\b${brand.replace(/ /g, '\\s+')}\\b`, 'i'), `${f.id} names ${brand}`);
      assert.doesNotMatch(text, /\u2014/, f.id);
      assert.doesNotMatch(f.guidance, /#[0-9a-f]{3,8}\b/i, `${f.id} gives a raw color`);
    }
  });

});

describe('choosing and spreading flavors', () => {
  beforeEach(resetRoot);

  test('ids or names in any case, unknown ones dropped, each once, three at most', () => {
    assert.deepEqual(F.cleanFlavors(['Editorial', 'swiss', 'nope', 'editorial', 'TERMINAL', 'flat']), ['editorial', 'swiss', 'terminal']);
    assert.deepEqual(F.cleanFlavors('Swiss grid, dense tool'), ['swiss', 'dense-tool']);
    assert.deepEqual(F.cleanFlavors([{ id: 'calm', name: 'Calm' }]), ['calm']);
    assert.deepEqual(F.cleanFlavors(null), []);
  });

  test('one flavor: every variant follows it', () => {
    assert.deepEqual(F.spreadFlavors(['calm'], 3), [['calm'], ['calm'], ['calm']]);
  });

  test('as many variants as flavors: one each; more variants: round again', () => {
    assert.deepEqual(F.spreadFlavors(['a', 'b', 'c'], 3), [['a'], ['b'], ['c']]);
    assert.deepEqual(F.spreadFlavors(['a', 'b', 'c'], 4), [['a'], ['b'], ['c'], ['a']]);
  });

  test('fewer variants than flavors: the last combines what is left; one variant combines all', () => {
    assert.deepEqual(F.spreadFlavors(['a', 'b', 'c'], 2), [['a'], ['b', 'c']]);
    assert.deepEqual(F.spreadFlavors(['a', 'b'], 1), [['a', 'b']]);
    assert.deepEqual(F.spreadFlavors([], 2), [[], []]);
  });

  test('a variant of a round knows its flavor, and a refinement inherits the flavor of what it picked', () => {
    const run = { id: 'r1', flavors: F.recordFlavors(['editorial', 'terminal', 'playful']), planned: 3, variants: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
    assert.deepEqual(F.variantFlavors(run, 'b'), [{ id: 'terminal', name: 'Terminal' }]);
    const getRun = (id) => {
      if (id !== 'r1') throw new Error('gone');
      return run;
    };
    assert.deepEqual(F.flavorsOfPicks([{ runId: 'r1', variant: 'c' }], getRun), ['playful']);
    assert.deepEqual(F.flavorsOfPicks([{ runId: 'r1', variant: 'a' }, { runId: 'r1', variant: 'c' }, { runId: 'version', variant: 'v2' }], getRun), ['editorial', 'playful']);
  });
});

describe('flavors in the prompts', () => {
  beforeEach(() => {
    resetRoot();
    S.createArtifact('component', 'PricingCard', 'Shows a plan and its price.');
  });
  const base = { kind: 'component', name: 'PricingCard', brief: 'A pricing card', picks: [] };

  test('no flavor: the prompt says nothing about flavors', () => {
    const prompt = buildPrompt({ ...base, count: 3 });
    assert.doesNotMatch(prompt, /flavor/i);
    assert.equal(F.flavorSection({ flavors: [] }), '');
  });

  test('one flavor: its full guidance, the rule about tokens, and every variant follows it', () => {
    const prompt = buildPrompt({ ...base, count: 3, flavors: [{ id: 'editorial', name: 'Editorial' }] });
    const editorial = FLAVORS.find((f) => f.id === 'editorial');
    assert.match(prompt, /## Flavor: Editorial/);
    assert.ok(prompt.includes(editorial.guidance));
    assert.match(prompt, /Every variant follows it, and they differ within it/);
    assert.match(prompt, /When it wants a value the tokens lack, use the closest token. The rendered checks/);
    assert.match(prompt, /The rendered checks still apply/);
    assert.ok(prompt.indexOf('## Brief') < prompt.indexOf('## Flavor: Editorial') && prompt.indexOf('## Flavor: Editorial') < prompt.indexOf('## Design tokens'));
    assert.doesNotMatch(DESIGN_FORMAT, /## Flavor/);
  });

  test('several flavors and as many variants: one flavor per variant, each with its guidance', () => {
    const flavors = ['editorial', 'terminal', 'playful'];
    const prompt = buildPrompt({ ...base, count: 3, flavors });
    assert.match(prompt, /Variant A: Editorial\.\nVariant B: Terminal\.\nVariant C: Playful\./);
    for (const id of flavors) assert.ok(prompt.includes(FLAVORS.find((f) => f.id === id).guidance), id);
    assert.doesNotMatch(prompt, /So write exactly/);
  });

  test('several flavors on one variant are combined, the first leading', () => {
    const prompt = buildPrompt({ ...base, count: 1, flavors: ['swiss', 'glass'] });
    assert.match(prompt, /One variant that combines them: Swiss grid, Glass\. Swiss grid leads/);
  });

  test('how much one flavor and three flavors add to a prompt', () => {
    const plain = buildPrompt({ ...base, count: 3 }).length;
    const one = buildPrompt({ ...base, count: 3, flavors: ['editorial'] }).length - plain;
    const three = buildPrompt({ ...base, count: 3, flavors: ['editorial', 'terminal', 'playful'] }).length - plain;
    assert.ok(one > 800 && one < 1600, `one flavor adds ${one} characters`);
    assert.ok(three > 2000 && three < 3600, `three flavors add ${three} characters`);
  });

});

describe("the person's own flavors", () => {
  beforeEach(() => {
    resetRoot();
    fs.rmSync(path.join(ROOT, 'flavors.json'), { force: true });
  });

  test('none in a fresh workspace, and no file', () => {
    assert.deepEqual(F.readOwn('flavor'), []);
    assert.equal(fs.existsSync(path.join(ROOT, 'flavors.json')), false);
  });

  test('saved in the workspace as flavors.json, read back, usable by id or by name', () => {
    const saved = F.saveOwn('flavor', { name: 'Warm editorial', line: 'Editorial, but friendly.', guidance: 'Large serif headings, cream surfaces, and one warm accent used for prices only.' });
    assert.equal(saved.id, 'y-warm-editorial');
    assert.equal(saved.group, 'Yours');
    assert.deepEqual(JSON.parse(read('flavors.json')), { flavors: [{ id: 'y-warm-editorial', name: 'Warm editorial', line: 'Editorial, but friendly.', guidance: 'Large serif headings, cream surfaces, and one warm accent used for prices only.' }] });
    assert.deepEqual(F.cleanFlavors(['warm editorial', 'swiss']), ['y-warm-editorial', 'swiss']);
    assert.deepEqual(F.recordFlavors(['y-warm-editorial']), [{ id: 'y-warm-editorial', name: 'Warm editorial' }]);
    const prompt = F.flavorSection({ flavors: ['y-warm-editorial'], count: 1 });
    assert.match(prompt, /## Flavor: Warm editorial/);
    assert.match(prompt, /cream surfaces/);
    assert.equal(F.flavorCatalog().own.length, 1);
  });

  test('changed and removed; the file goes with the last one', () => {
    const a = F.saveOwn('flavor', { name: 'Mine', guidance: 'Everything is a rounded pill.' });
    F.saveOwn('flavor', { name: 'Second', guidance: 'Everything is a square with a border.' });
    const changed = F.saveOwn('flavor', { id: a.id, name: 'Mine too', guidance: 'Everything is a rounded pill with a border.' });
    assert.equal(changed.id, a.id);
    assert.deepEqual(F.readOwn('flavor').map((f) => f.name), ['Mine too', 'Second']);
    F.removeOwn('flavor', a.id);
    assert.deepEqual(F.readOwn('flavor').map((f) => f.name), ['Second']);
    F.removeOwn('flavor', 'y-second');
    assert.equal(fs.existsSync(path.join(ROOT, 'flavors.json')), false);
    assert.throws(() => F.removeOwn('flavor', 'y-second'), (e) => e.status === 404);
  });

  test('refuses a flavor without a name or guidance, a taken name, and an id that is not there', () => {
    assert.throws(() => F.saveOwn('flavor', { name: '', guidance: 'Some real guidance here.' }), (e) => e.status === 400);
    assert.throws(() => F.saveOwn('flavor', { name: 'Thin', guidance: 'no' }), (e) => e.status === 400);
    assert.throws(() => F.saveOwn('flavor', { name: 'editorial', guidance: 'Some real guidance here.' }), (e) => e.status === 400);
    assert.throws(() => F.saveOwn('flavor', { id: 'y-none', name: 'None', guidance: 'Some real guidance here.' }), (e) => e.status === 404);
  });

  test('a damaged file, or entries that are not flavors, read as none; a built-in id cannot be taken over', () => {
    put('flavors.json', '{');
    assert.deepEqual(F.readOwn('flavor'), []);
    put('flavors.json', { flavors: [null, { id: 'swiss', name: 'Fake', guidance: 'x y z' }, { id: 'y-ok', name: 'Ok', guidance: 'Plain and square.' }, { id: 'Bad Id', name: 'x', guidance: 'x' }] });
    assert.deepEqual(F.readOwn('flavor').map((f) => f.id), ['y-ok']);
  });
});

describe('libraries and references, beside the flavors', () => {
  beforeEach(() => {
    resetRoot();
    for (const f of ['flavors.json', 'libraries.json', 'references.json']) fs.rmSync(path.join(ROOT, f), { force: true });
    S.createArtifact('component', 'PricingCard', 'Shows a plan and its price.');
  });
  const lib = LIBRARIES[0];
  const ref = REFERENCES[0];
  const base = { kind: 'component', name: 'PricingCard', brief: 'A pricing card', picks: [] };

  test('the catalog has every type, each entry carrying it, and one shared cap', () => {
    const c = F.flavorCatalog();
    assert.equal(c.max, 3);
    assert.ok(c.flavors.every((f) => f.type === 'flavor'));
    assert.deepEqual(c.libraries.kinds, LIBRARY_KINDS);
    assert.equal(c.libraries.list.length, LIBRARIES.length);
    assert.ok(c.libraries.list.every((l) => l.type === 'library'));
    assert.deepEqual(c.libraries.own, []);
    assert.deepEqual(c.references.groups, REFERENCE_GROUPS);
    assert.equal(c.references.list.length, REFERENCES.length);
    assert.ok(c.references.list.every((r) => r.type === 'reference'));
    assert.deepEqual(c.references.own, []);
  });

  test('a request names any of them by id or name, three at most, and a run records the type of all but flavors', () => {
    assert.deepEqual(F.cleanFlavors(['editorial', lib.name.toUpperCase(), ref.id, 'swiss']), ['editorial', lib.id, ref.id]);
    assert.deepEqual(F.recordFlavors(['editorial', lib.id, ref.id]), [{ id: 'editorial', name: 'Editorial' }, { id: lib.id, name: lib.name, type: 'library' }, { id: ref.id, name: ref.name, type: 'reference' }]);
  });

  test('one library or one reference: a heading that names its type, the rebuild rules, its guidance and pages', () => {
    const one = buildPrompt({ ...base, count: 2, flavors: [lib.id] });
    assert.ok(one.includes(`## Library: ${lib.name}\n`));
    assert.ok(one.includes(lib.guidance));
    assert.ok(one.includes(lib.refs[0].url));
    assert.match(one, /never install or import it/);
    assert.match(one, /never its logo, name or typeface/);
    const other = buildPrompt({ ...base, count: 2, flavors: [ref.id] });
    assert.ok(other.includes(`## Reference: ${ref.name}\n`));
    const flavor = buildPrompt({ ...base, count: 2, flavors: ['editorial'] });
    assert.match(flavor, /## Flavor: Editorial\n/);
    assert.doesNotMatch(flavor, /never install or import it/);
  });

  test('a mix is spread one per variant, each line naming its type', () => {
    const prompt = buildPrompt({ ...base, count: 3, flavors: ['editorial', lib.id, ref.id] });
    assert.match(prompt, /## Directions\n/);
    assert.ok(prompt.includes(`Variant A: Editorial.\nVariant B: ${lib.name} (library).\nVariant C: ${ref.name} (reference).`));
  });

  test('own libraries and references: saved in their own files with a link, read back, usable, removed', () => {
    const l = F.saveOwn('library', { name: 'Our kit', link: 'https://example.com/kit', line: 'The house kit.', guidance: 'Square buttons with a thick border and tight padding.' });
    assert.equal(l.id, 'yl-our-kit');
    assert.deepEqual({ group: l.group, own: l.own, type: l.type, link: l.link }, { group: 'Yours', own: true, type: 'library', link: 'https://example.com/kit' });
    assert.deepEqual(JSON.parse(read('libraries.json')), { libraries: [{ id: 'yl-our-kit', name: 'Our kit', link: 'https://example.com/kit', line: 'The house kit.', guidance: 'Square buttons with a thick border and tight padding.' }] });
    const r = F.saveOwn('reference', { name: 'Our old app', guidance: 'Big friendly cards on a pale background.' });
    assert.equal(r.id, 'yr-our-old-app');
    assert.equal(r.link, '');
    assert.equal(F.flavorCatalog().libraries.own[0].id, 'yl-our-kit');
    assert.equal(F.flavorCatalog().references.own[0].id, 'yr-our-old-app');
    assert.deepEqual(F.cleanFlavors(['our kit', 'yr-our-old-app']), ['yl-our-kit', 'yr-our-old-app']);
    assert.match(F.flavorSection({ flavors: ['yl-our-kit'], count: 1 }), /## Library: Our kit\n[\s\S]*https:\/\/example\.com\/kit/);
    F.removeOwn('library', 'yl-our-kit');
    assert.equal(fs.existsSync(path.join(ROOT, 'libraries.json')), false);
    assert.throws(() => F.removeOwn('library', 'yl-our-kit'), (e) => e.status === 404);
    assert.throws(() => F.removeOwn('library', 'yr-our-old-app'), (e) => e.status === 404);
  });

  test('refuses a link that is not http or https, a name another direction has, and an unknown type', () => {
    assert.throws(() => F.saveOwn('library', { name: 'Kit', link: 'javascript:alert(1)', guidance: 'Some real guidance here.' }), (e) => e.status === 400);
    assert.throws(() => F.saveOwn('reference', { name: ref.name, guidance: 'Some real guidance here.' }), (e) => e.status === 400 && /reference named/.test(e.message));
    assert.throws(() => F.saveOwn('library', { name: 'Editorial', guidance: 'Some real guidance here.' }), (e) => e.status === 400 && /flavor named/.test(e.message));
    assert.throws(() => F.saveOwn('theme', { name: 'X', guidance: 'Some real guidance here.' }), (e) => e.status === 400);
  });

  test('a damaged file reads as none, and an own library needs its prefix', () => {
    put('libraries.json', '{');
    assert.deepEqual(F.readOwn('library'), []);
    put('references.json', { references: [{ id: ref.id, name: 'Fake', guidance: 'x y z' }, { id: 'y-plain', name: 'Plain', guidance: 'x y z' }, { id: 'yr-ok', name: 'Ok', link: 'ftp://x', guidance: 'Plain and square.' }] });
    assert.deepEqual(F.readOwn('reference').map((r) => [r.id, r.link]), [['yr-ok', '']]);
  });
});

describe('patterns', () => {
  beforeEach(() => {
    resetRoot();
    S.createArtifact('component', 'PricingCard', 'Shows a plan and its price.');
  });
  const base = { kind: 'component', name: 'PricingCard', brief: 'A pricing card', picks: [] };
  const drop = PATTERNS.find((p) => p.id === 'page-drop');
  const push = PATTERNS.find((p) => p.id === 'side-push');

  test('the catalog lists them by use, each carrying its type, beside the other types unchanged', () => {
    const c = F.flavorCatalog();
    assert.deepEqual(c.patterns.uses, PATTERN_USES);
    assert.equal(c.patterns.list.length, PATTERNS.length);
    assert.ok(c.patterns.list.every((p) => p.type === 'pattern' && p.uses.every((u) => PATTERN_USES.includes(u))));
    assert.deepEqual(c.patterns.own, []);
    assert.deepEqual(Object.keys(c), ['groups', 'flavors', 'own', 'libraries', 'references', 'patterns', 'sites', 'max']);
    assert.equal(F.findDirection('Page drop').id, 'page-drop');
    assert.deepEqual(F.recordFlavors(['editorial', 'page-drop']), [{ id: 'editorial', name: 'Editorial' }, { id: 'page-drop', name: drop.name, type: 'pattern' }]);
  });

  test('only patterns: spread among themselves like flavors', () => {
    assert.deepEqual(F.spreadFlavors(['page-drop'], 3), [['page-drop'], ['page-drop'], ['page-drop']]);
    assert.deepEqual(F.spreadFlavors(['page-drop', 'side-push'], 3), [['page-drop'], ['side-push'], ['page-drop']]);
    assert.deepEqual(F.spreadFlavors(['page-drop', 'side-push', 'bottom-bar'], 2), [['page-drop'], ['side-push', 'bottom-bar']]);
    assert.equal(F.variantCount(['page-drop', 'side-push']), 2);
  });

  test('one flavor and one pattern: every variant gets both, and the count is one', () => {
    assert.deepEqual(F.spreadFlavors(['page-drop', 'editorial'], 3), [['editorial', 'page-drop'], ['editorial', 'page-drop'], ['editorial', 'page-drop']]);
    assert.equal(F.variantCount(['editorial', 'page-drop']), 1);
  });

  test('two flavors and one pattern: the flavors spread, the pattern goes with each', () => {
    assert.deepEqual(F.spreadFlavors(['editorial', 'swiss', 'page-drop'], 2), [['editorial', 'page-drop'], ['swiss', 'page-drop']]);
    assert.deepEqual(F.spreadFlavors(['editorial', 'swiss', 'page-drop'], 3), [['editorial', 'page-drop'], ['swiss', 'page-drop'], ['editorial', 'page-drop']]);
    assert.equal(F.variantCount(['editorial', 'swiss', 'page-drop']), 2);
    assert.deepEqual(F.spreadFlavors(['editorial', 'page-drop', 'side-push'], 2), [['editorial', 'page-drop'], ['editorial', 'side-push']]);
  });

  test('flavors and patterns share the cap of three', () => {
    assert.deepEqual(F.cleanFlavors(['editorial', 'page-drop', 'swiss', 'side-push']), ['editorial', 'page-drop', 'swiss']);
    assert.deepEqual(F.cleanFlavors(['page-drop', 'side-push', 'bottom-bar', 'editorial']), ['page-drop', 'side-push', 'bottom-bar']);
  });

  test('a variant keeps its pattern, and a refinement inherits it', () => {
    const run = { id: 'r1', flavors: F.recordFlavors(['editorial', 'swiss', 'page-drop']), planned: 2, variants: [{ id: 'a' }, { id: 'b' }] };
    assert.deepEqual(F.variantFlavors(run, 'b').map((f) => f.id), ['swiss', 'page-drop']);
    const getRun = () => run;
    assert.deepEqual(F.flavorsOfPicks([{ runId: 'r1', variant: 'b' }], getRun), ['swiss', 'page-drop']);
  });

  test('one pattern: its heading, the motion rules and its guidance with its pages', () => {
    const prompt = buildPrompt({ ...base, count: 2, flavors: ['page-drop'] });
    assert.ok(prompt.includes(`## Pattern: ${drop.name}\n`));
    assert.match(prompt, /a motion pattern to this request: how a surface arrives and how the page reacts\./);
    assert.match(prompt, /Build the motion with motion\/react and the motion tokens/);
    assert.match(prompt, /reduced motion/);
    assert.match(prompt, /The checks cannot see motion/);
    assert.match(prompt, /the shell has the navigation/);
    assert.ok(prompt.includes(`### ${drop.name} (pattern)\n`));
    assert.ok(prompt.includes(`Read more: ${drop.refs[0].title} (${drop.refs[0].url})`));
    assert.doesNotMatch(prompt, /never install or import it/);
    assert.doesNotMatch(buildPrompt({ ...base, count: 2, flavors: ['editorial'] }), /Build the motion with/);
  });

  test('one flavor with one pattern: every variant follows both', () => {
    const prompt = buildPrompt({ ...base, count: 3, flavors: ['editorial', 'page-drop'] });
    assert.ok(prompt.includes(`## Directions: Editorial with ${drop.name}\n`));
    assert.match(prompt, /Every variant follows both: Editorial sets the look, and Page drop how things move/);
    assert.match(prompt, /Build the motion with/);
  });

  test('two flavors and one pattern, or one flavor and two patterns: each variant names its flavor with its pattern', () => {
    const prompt = buildPrompt({ ...base, count: 2, flavors: ['editorial', 'swiss', 'page-drop'] });
    assert.ok(prompt.includes(`Variant A: Editorial with ${drop.name}.\nVariant B: Swiss grid with ${drop.name}.`));
    assert.match(prompt, /## Directions\n/);
  });

  test('own patterns: saved in patterns.json with a link, read back, usable, listed, removed', () => {
    const p = F.saveOwn('pattern', { name: 'Our fold', link: 'https://example.com/fold', line: 'The page folds up.', guidance: 'The page folds up like paper and the menu sits behind it.' });
    assert.equal(p.id, 'yp-our-fold');
    assert.deepEqual({ own: p.own, type: p.type, link: p.link }, { own: true, type: 'pattern', link: 'https://example.com/fold' });
    assert.deepEqual(JSON.parse(read('patterns.json')), { patterns: [{ id: 'yp-our-fold', name: 'Our fold', link: 'https://example.com/fold', line: 'The page folds up.', guidance: 'The page folds up like paper and the menu sits behind it.' }] });
    assert.equal(F.flavorCatalog().patterns.own[0].id, 'yp-our-fold');
    assert.deepEqual(F.spreadFlavors(['editorial', 'yp-our-fold'], 2), [['editorial', 'yp-our-fold'], ['editorial', 'yp-our-fold']]);
    assert.match(F.flavorSection({ flavors: ['our fold'], count: 1 }), /## Pattern: Our fold\n[\s\S]*https:\/\/example\.com\/fold/);
    F.removeOwn('pattern', 'yp-our-fold');
    assert.equal(fs.existsSync(path.join(ROOT, 'patterns.json')), false);
    put('patterns.json', { patterns: [{ id: 'yr-wrong', name: 'Wrong', guidance: 'x y z' }, { id: drop.id, name: 'Fake', guidance: 'x y z' }] });
    assert.deepEqual(F.readOwn('pattern'), []);
  });

  test("a loose name a flavor and a pattern share goes to the flavor, unless patterns were asked for", () => {
    assert.equal(F.findDirection("layered").id, "elevation");
    assert.equal(F.findDirection("layered", undefined, "pattern").id, "layered-drawer");
  });

  test("a one-variant round still applies its pattern in full", () => {
    const text = F.flavorSection({ flavors: ["editorial", "swiss", "page-drop"], count: 1 });
    assert.match(text, /Its motion: Page drop, applied in full\./);
    assert.doesNotMatch(text, /Page drop[^\n]*take from the others/);
  });
});

test('a flavors.json that does not parse is never written over', () => {
  resetRoot();
  const broken = '{ "flavors": [{ "id": "own-soft" }, ] }';
  put('flavors.json', broken);
  assert.throws(() => F.saveOwn('flavor', { name: 'Quiet', guidance: 'Quiet surfaces and thin lines.' }), (e) => e.status === 409 && /flavors\.json does not parse/.test(e.message));
  assert.equal(read('flavors.json'), broken);
  fs.rmSync(path.join(ROOT, 'flavors.json'));
});
