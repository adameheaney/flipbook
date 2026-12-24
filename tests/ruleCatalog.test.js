import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import './setup.js';
import * as S from '../server/store.js';
import { RULE_CATALOG, RULE_GROUPS, ruleCatalog, ruleCatalogGuide, CATALOG_ID_PREFIX as SERVER_PREFIX } from '../server/checks/ruleCatalog.js';
import { CATALOG_ID_PREFIX, addedAs, catalogCheckLine, catalogRuleId, ruleFromCatalog } from '../src/ruleCatalog.ts';

const words = (text) => text.trim().split(/\s+/).length;

describe('the rules Flipbook recommends', () => {
  test('every rule has its own id, a group that exists, a short title and checkable words', () => {
    assert.ok(RULE_CATALOG.length >= 60, `${RULE_CATALOG.length} rules`);
    assert.equal(new Set(RULE_CATALOG.map((r) => r.id)).size, RULE_CATALOG.length);
    assert.equal(new Set(RULE_CATALOG.map((r) => r.title)).size, RULE_CATALOG.length);
    const groups = RULE_GROUPS.map((g) => g.id);
    for (const r of RULE_CATALOG) {
      assert.match(r.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, r.id);
      assert.ok(groups.includes(r.group), r.id);
      assert.ok(['must', 'prefer'].includes(r.level), r.id);
      assert.ok(S.RULE_SCOPES.includes(r.scope), r.id);
      assert.ok(r.title.length <= 40 && words(r.rule) >= 8, r.id);
      assert.doesNotMatch(`${r.title} ${r.rule}`, /\u2014/, r.id);
    }
    for (const g of RULE_GROUPS) assert.ok(RULE_CATALOG.filter((r) => r.group === g.id).length >= 4, g.id);
  });

  test('only the rules Flipbook can check say so', () => {
    const checked = ruleCatalog().rules.filter((r) => r.checks.length).map((r) => `${r.id}:${r.checks.map((c) => c.id).join()}`);
    assert.deepEqual(checked, ['works-at-320:overflow', 'page-states:page-states', 'text-heavy:overflow']);
  });

  test('a rule from the catalog is saved as an ordinary rule of the person', () => {
    const catalog = ruleCatalog();
    assert.equal(CATALOG_ID_PREFIX, SERVER_PREFIX);
    const entry = ruleCatalog().rules[0];
    assert.equal(addedAs(entry, [{ id: `studio-${entry.id}`, title: 'Mine', rule: 'Reworded.', scope: 'all' }])?.title, 'Mine');
    const now = new Date('2026-12-21T10:00:00Z');
    const all = catalog.rules.map((r) => ruleFromCatalog(r, now));
    const saved = S.normalizeStandards(all, []);
    assert.deepEqual(saved, all);
    assert.deepEqual(all[1], { id: 'flipbook-touch-targets', title: 'Touch targets', rule: catalog.rules[1].rule, scope: 'all', level: 'must', source: { by: 'person', at: '2026-12-21T10:00:00.000Z' } });
  });

  test('added is known by the id, or by the same words under another id', () => {
    const [narrow, touch, hover] = ruleCatalog().rules;
    const mine = [{ id: catalogRuleId(narrow), title: 'Renamed', rule: 'Reworded.', scope: 'all' }, { id: 'standard-x', title: 'Mine', rule: ` ${touch.rule.toUpperCase()} `, scope: 'all' }];
    assert.equal(addedAs(narrow, mine).id, 'flipbook-works-at-320');
    assert.equal(addedAs(touch, mine).id, 'standard-x');
    assert.equal(addedAs(hover, mine), null);
  });

  test('each rule says how it is checked, or that it is guidance', () => {
    const [narrow, touch] = ruleCatalog().rules;
    assert.equal(catalogCheckLine(narrow), 'Checked automatically when a design is rendered: text that runs out of its frame or is cut off.');
    assert.equal(catalogCheckLine(touch), 'Guidance only, not checked automatically.');
  });

  test('the agent gets every rule by group, with what to pass to flipbook_rules', () => {
    const text = ruleCatalogGuide();
    for (const g of RULE_GROUPS) assert.ok(text.includes(`## ${g.name}`), g.name);
    for (const r of RULE_CATALOG) assert.ok(text.includes(`- ${r.title} (${r.level}, `), r.id);
    assert.match(text, /- Loading, empty and error \(must, scope page\): /);
    assert.match(text, /flipbook_rules/);
  });
});
