import './setup.js';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { flavorCatalog } from '../server/directions/flavors.js';
import { insertSection, replaceSection } from '../src/productSections.ts';
import { DOCS, bare, editing, partsOf, placeFor, titleIn, withTitle } from '../src/flipbook/direction/parts.ts';
import { blocksOf, inlineOf } from '../src/flipbook/direction/markdown.ts';
import { patternProblem, reachLine, ruleChanged, savedRules } from '../src/flipbook/direction/rules.ts';
import { IDEA_TABS, allIdeas, groupsOf, ideasShown, linkOf, saidIn, tagsOf, traitsOf, urlIn } from '../src/flipbook/direction/ideas.ts';
import { writeOver } from '../src/flipbook/direction/writeOver.ts';
import { createDrafts } from '../src/flipbook/shell/drafts.ts';
import { createKept } from '../src/flipbook/shell/kept.ts';

const names = (parts) => parts.map((p) => `${p.heading}${p.index}`);

describe('the documents', () => {
  test('an empty one asks four questions, in order', () => {
    assert.deepEqual(names(partsOf('', 'product')), ['What it is-1', 'Who it is for-1', 'How it speaks-1', 'What matters most-1']);
    assert.equal(partsOf('', 'brief')[0].ask, DOCS.brief.asks[0][1]);
  });

  test('a question stays in its place once others are answered, and its answer lands there in the file', () => {
    const text = '# The Margin\n\n## Who it is for\n\nReaders.\n\n## What matters most\n\nThe text.\n';
    const parts = partsOf(text, 'product');
    assert.deepEqual(names(parts), ['What it is-1', 'Who it is for1', 'How it speaks-1', 'What matters most2']);
    assert.equal(placeFor(parts, 'What it is'), 1);
    assert.equal(placeFor(parts, 'How it speaks'), 2);
    assert.equal(placeFor(partsOf('## The feeling\n\nInk.\n', 'brief'), 'Motion'), -1);
    const next = insertSection(text, 2, { heading: 'How it speaks', body: 'Warmly.' });
    assert.equal(next, '# The Margin\n\n## Who it is for\n\nReaders.\n\n## How it speaks\n\nWarmly.\n\n## What matters most\n\nThe text.\n');
    assert.equal(insertSection('', -1, { heading: 'Look', body: 'Ink.' }), '## Look\n\nInk.\n');
    assert.equal(insertSection('## B\n\nb\n', 0, { heading: 'A', body: 'a' }), '## A\n\na\n\n## B\n\nb\n');
  });

  test('a document with headings of its own is shown as it is, with nothing asked', () => {
    assert.deepEqual(names(partsOf('Opening words.\n\n## Audience\n\nPeople.\n', 'product')), ['0', 'Audience1']);
    assert.deepEqual(names(partsOf('Opening words.\n\n## What it is\n\nA blog.\n', 'product')), ['0', 'What it is1', 'Who it is for-1', 'How it speaks-1', 'What matters most-1']);
  });

  test('the title is shown as the title and kept when the opening text is changed', () => {
    const text = '# The Margin\n\nA blog.\n\n## Audience\n\nPeople.\n';
    assert.equal(titleIn(text), 'The Margin');
    assert.equal(titleIn('## Audience\n\nPeople'), '');
    assert.equal(bare('# The Margin\n\nA blog.'), 'A blog.');
    assert.equal(bare('# The Margin'), '');
    const edit = { base: { heading: '', body: '# The Margin\n\nA blog.' }, near: 0, heading: '', body: 'A small blog.', asked: false };
    assert.equal(replaceSection(text, 0, withTitle(text, edit)), '# The Margin\n\nA small blog.\n\n## Audience\n\nPeople.\n');
  });

  test('a part that changed outside while it is being edited is noticed, wherever it moved', () => {
    const edit = { base: { heading: 'Look', body: 'Ink.' }, near: 0, heading: 'Look', body: 'Mine', asked: false };
    assert.deepEqual(editing('## Look\n\nInk.\n', edit), { at: 0, changed: false });
    assert.deepEqual(editing('## New\n\nx\n\n## Look\n\nInk.\n', edit), { at: 1, changed: false });
    assert.deepEqual(editing('## Look\n\nTheirs.\n', edit), { at: 0, changed: true });
    assert.deepEqual(editing('', edit), { at: -1, changed: true });
    assert.deepEqual(editing('', { ...edit, base: null }), { at: -1, changed: false });
  });
});

describe('the words of a document', () => {
  test('paragraphs, lists, small headings and code', () => {
    const kinds = (t) => blocksOf(t).map((b) => b.kind);
    assert.deepEqual(kinds('One\ntwo\n\nthree\n- a\n- b\n\n1. c\n### Small\n```\n- not a list\n```'), ['p', 'p', 'ul', 'ol', 'h', 'pre']);
    assert.equal(blocksOf('One\ntwo')[0].inline[0].text, 'One two');
    assert.equal(blocksOf('- a\n  goes on\n- b')[0].items[0].inline[0].text, 'a goes on');
    assert.deepEqual(blocksOf('```\nopen'), [{ kind: 'pre', text: 'open' }]);
    assert.deepEqual(blocksOf('  \n'), []);
  });

  test('numbers, nesting and tables stay as they were written', () => {
    const items = (t) => blocksOf(t).flatMap((b) => b.items ?? []).map((i) => `${i.depth}${i.n ?? '-'}${i.inline[0].text}`);
    assert.deepEqual(items('1. a\n\n2. b\n\n5. c'), ['01a', '02b', '05c']);
    assert.deepEqual(items('- a\n  - b\n    - c\n- d'), ['0-a', '1-b', '2-c', '0-d']);
    assert.deepEqual(items('1. a\n   - b\n2. c'), ['01a', '1-b', '02c']);
    assert.deepEqual(blocksOf('Before\n| a | b |\n|---|---|\nAfter'), [{ kind: 'p', inline: [{ kind: 'text', text: 'Before' }] }, { kind: 'pre', text: '| a | b |\n|---|---|' }, { kind: 'p', inline: [{ kind: 'text', text: 'After' }] }]);
  });

  test('marks inside a line, and only web links', () => {
    assert.deepEqual(inlineOf('A **bold** and *soft* `x*y*` [site](https://a.b)').map((x) => x.kind), ['text', 'strong', 'text', 'em', 'text', 'code', 'text', 'link']);
    assert.deepEqual(inlineOf('2 * 3 * 4 and snake_case_name'), [{ kind: 'text', text: '2 * 3 * 4 and snake_case_name' }]);
    assert.deepEqual(inlineOf('[x](javascript:alert)').map((x) => x.kind), ['text']);
  });
});

describe('rules', () => {
  const rule = { id: 'r', title: 'Focus', rule: 'Show it.', scope: 'all', level: 'must' };

  test('what a rule covers, in words', () => {
    assert.equal(reachLine(rule), 'Must');
    assert.equal(reachLine({ ...rule, level: 'prefer', scope: 'component' }), 'Prefer, components only');
    assert.equal(reachLine({ ...rule, scope: 'page' }), 'Must, scenes and shells only');
    assert.equal(reachLine({ ...rule, scope: 'page', items: ['Home', 'Post'] }), 'Must, only Home, Post');
  });

  test('saving changes only what the person changed', () => {
    const now = [{ ...rule, rule: 'Theirs.' }, { ...rule, id: 'b' }];
    assert.deepEqual(savedRules(now, { base: rule, rule: { ...rule, title: 'Mine' } })[0], { ...rule, title: 'Mine', rule: 'Theirs.' });
    assert.equal(savedRules(now, { base: null, rule: { ...rule, id: 'c', title: ' ' } })[2].title, 'Untitled rule');
    assert.deepEqual(savedRules([], { base: rule, rule }).map((r) => r.id), ['r']);
    assert.equal('check' in JSON.parse(JSON.stringify(savedRules([{ ...rule, check: { pattern: 'x' } }], { base: { ...rule, check: { pattern: 'x' } }, rule: { ...rule, check: undefined } })[0])), false);
  });

  test('saving a new rule twice keeps one, and a change to the same words is noticed', () => {
    assert.equal(savedRules([rule], { base: null, rule: { ...rule, title: 'Again' } }).length, 1);
    const edit = { base: rule, rule: { ...rule, rule: 'Mine.' } };
    assert.equal(ruleChanged([rule], edit), '');
    assert.equal(ruleChanged([{ ...rule, title: 'Theirs' }], edit), '');
    assert.equal(ruleChanged([{ ...rule, rule: 'Theirs.' }], edit), 'changed');
    assert.equal(ruleChanged([{ ...rule, rule: 'Mine.' }], edit), '');
    assert.equal(ruleChanged([], edit), 'gone');
    assert.equal(ruleChanged([], { base: null, rule }), '');
  });

  test('a broken pattern is said before it is saved', () => {
    assert.equal(patternProblem('cursor:\\s*pointer'), '');
    assert.match(patternProblem('('), /^This pattern doesn’t work/);
  });
});

describe('ideas', () => {
  const catalog = flavorCatalog();

  test('every tab has groups that hold something', () => {
    for (const { id } of IDEA_TABS) {
      const groups = groupsOf(catalog, id);
      assert.ok(groups.length > 1, id);
      for (const g of groups) assert.ok(ideasShown(catalog, id, g.id, '').length, `${id} ${g.id}`);
    }
    assert.equal(allIdeas(catalog).length, IDEA_TABS.reduce((n, t) => n + ideasShown(catalog, t.id, '', '').length, 0));
  });

  test('the tags on a card are the names of the groups it is found under', () => {
    for (const { id } of IDEA_TABS) {
      for (const g of groupsOf(catalog, id)) for (const e of ideasShown(catalog, id, g.id, '')) assert.ok(tagsOf(e, catalog).includes(g.label), `${e.id} ${g.label}`);
    }
    const [library] = catalog.libraries.list;
    assert.deepEqual(tagsOf(allIdeas(catalog).find((e) => e.id === library.id), catalog), [catalog.libraries.kinds.find((k) => k.id === library.kind).name]);
    const own = { type: 'pattern', id: 'yp-mine', name: 'Mine', link: '', line: '', guidance: 'Slide.', group: 'Yours', own: true };
    const withOwn = { ...catalog, patterns: { ...catalog.patterns, own: [own] } };
    assert.deepEqual(tagsOf(allIdeas(withOwn).find((e) => e.id === own.id), withOwn), ['Yours']);
  });

  test('ideas read again after one is added are a new list, and the ones already read stay the same', () => {
    const [first] = allIdeas(catalog);
    assert.equal(allIdeas(catalog)[0], first);
    const own = { ...catalog.flavors[0], id: 'mine', name: 'Zzq mine', own: true };
    const after = { ...catalog, own: [own, ...catalog.own] };
    assert.deepEqual([catalog, after].map((c) => ideasShown(c, 'flavors', '', 'zzq').length), [0, 1]);
    assert.equal(ideasShown(after, 'flavors', '', '')[0].id, 'mine');
    assert.ok(groupsOf(after, 'flavors').some((g) => g.label === 'Yours'));
  });

  test('finding looks through every kind', () => {
    const one = catalog.references.list[0];
    assert.ok(ideasShown(catalog, 'flavors', '', one.name).some((e) => e.id === one.id));
    assert.deepEqual(ideasShown(catalog, 'flavors', '', 'zzqx'), []);
  });

  test('each one says what it is', () => {
    for (const e of allIdeas(catalog)) {
      assert.ok(traitsOf(e, catalog).length, e.id);
      assert.ok(saidIn(e.data.guidance).length, e.id);
      assert.ok(!linkOf(e) || linkOf(e).startsWith('http'));
    }
  });

  test('a dropped or pasted address is a link, other text is not', () => {
    assert.equal(urlIn('# from the page\nhttps://a.b/c\n'), 'https://a.b/c');
    assert.equal(urlIn('see https://a.b'), '');
    assert.equal(urlIn('javascript:alert(1)'), '');
  });
});

test('what was read stays while it is read again, and the last question wins', async () => {
  const answers = [];
  const kept = createKept(() => new Promise((ok, no) => answers.push({ ok, no })));
  const first = kept.load();
  const second = kept.load();
  answers[1].ok('new');
  answers[0].ok('old');
  await Promise.all([first, second]);
  assert.deepEqual(kept.get(), { data: 'new', error: '' });
  const third = kept.load();
  answers[2].no(new Error('Down'));
  await third;
  assert.deepEqual(kept.get(), { data: 'new', error: 'Down' });
});

test('a draft outlives the page, stays in its workspace, and works where the browser keeps nothing', () => {
  const kept = new Map();
  const keep = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  let space = 'a';
  const drafts = createDrafts(keep, () => space);
  drafts.set('product', { body: 'x' });
  assert.equal(drafts.get('product'), drafts.get('product'));
  assert.deepEqual(createDrafts(keep, () => 'a').get('product'), { body: 'x' });
  space = 'b';
  assert.equal(drafts.get('product'), null);
  space = 'a';
  drafts.set('product', null);
  assert.equal(kept.size, 0);
  const shut = createDrafts({ getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => {} }, () => '');
  shut.set('product', 'y');
  assert.equal(shut.get('product'), 'y');
});

describe('writing a file over', () => {
  const setup = (texts, answers) => {
    const sent = [];
    let project = { product: texts.shift() };
    return {
      sent,
      tools: {
        live: { get: () => ({ project }), retry: async () => { if (texts.length) project = { product: texts.shift() }; return project.product !== null; } },
        api: { put: async (path, body) => { sent.push(body); const a = answers.shift(); if (a instanceof Error) throw a; return a; } },
      },
    };
  };

  test('it says what it was based on, and makes the change again when the file moved in between', async () => {
    const { sent, tools } = setup(['a', 'a', 'b', 'b!'], [new Error('409'), { step: 's' }]);
    assert.deepEqual(await writeOver(tools, 'product', 'product', (now) => `${now}!`), { step: 's' });
    assert.deepEqual(sent, [{ product: 'a!', was: 'a' }, { product: 'b!', was: 'b' }]);
  });

  test('nothing is sent when nothing changes, when the person has to choose, or when the workspace can’t be read', async () => {
    const { sent, tools } = setup(['a'], []);
    assert.deepEqual(await writeOver(tools, 'product', 'product', (now) => now), { same: true });
    assert.equal(await writeOver(tools, 'product', 'product', () => null), null);
    const lost = setup([null], []);
    await assert.rejects(writeOver(lost.tools, 'product', 'product', () => 'x'), /nothing was saved/);
    assert.deepEqual([...sent, ...lost.sent], []);
  });

  test('an error that is not about the file is passed on', async () => {
    const { tools } = setup(['a'], [new Error('Disk full')]);
    await assert.rejects(writeOver(tools, 'product', 'product', () => 'x'), /Disk full/);
  });
});
