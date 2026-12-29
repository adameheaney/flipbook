import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hearRules, hearSheets } from '../src/preview/previewStyles.ts';
import { runtimeCopies } from '../src/preview/runtimeCopies.ts';

const next = () => new Promise((done) => setImmediate(done));

function world({ library = 'data-emotion' } = {}) {
  const counts = { reads: 0, writes: 0 };
  class Sheet {
    constructor(ownerNode, lines) {
      Object.assign(this, { ownerNode, cssRules: [] });
      for (const line of lines) this.insertRule(line, this.cssRules.length);
    }
    insertRule(line, at = 0) {
      if (line === 'refused') throw new SyntaxError(line);
      this.cssRules.splice(at, 0, { line, get cssText() { return (counts.reads++, this.line); } });
      return at;
    }
    deleteRule(at) {
      this.cssRules.splice(at, 1);
    }
  }
  class Copied extends Sheet {}
  const head = (Kind) => {
    const list = [];
    const make = (kind = '') => {
      let text = '';
      const el = { nodeName: 'STYLE', dataset: {}, media: '', kind, sheet: new Kind(null, []), matches: (s) => Boolean(kind) && s.includes(kind), remove: () => list.splice(list.indexOf(el), 1) };
      el.sheet.ownerNode = el;
      Object.defineProperty(el, 'textContent', { get: () => text, set: (now) => (counts.writes++, (text = now), (el.sheet = new Kind(el, now.split('\n').filter(Boolean)))) });
      return el;
    };
    const find = (s) => list.filter((el) => (s === 'style[data-from]' ? el.dataset.from : s.startsWith('style[data-from="') ? s === `style[data-from="${el.dataset.from}"]` : el.matches(s)));
    return { list, make, appendChild: (el) => list.push(el), querySelectorAll: find, querySelector: (s) => find(s)[0] ?? null };
  };
  const main = head(Sheet);
  let lates = [];
  const polls = new Map();
  const copies = runtimeCopies(main, { later: (run) => lates.push(run), every: (run) => (polls.set(polls.size + 1, run), polls.size), stop: (id) => polls.delete(id) });
  const { insertRule } = Sheet.prototype;
  Object.defineProperty(Copied.prototype, 'insertRule', { value: function (...args) { return insertRule.apply(this, args); } });
  hearRules(Sheet.prototype, copies.ruleAdded);
  hearSheets(Sheet.prototype, ['deleteRule'], copies.sheetChanged);
  const preview = (more = {}) => {
    const doc = { head: head(Copied), createElement: () => doc.head.make() };
    const told = [];
    const entry = { doc, root: '', styles: [{ id: 'own.css', text: '.own {}' }], ready: true, restyled: (own) => told.push(own), ...more };
    copies.mounted.add(entry);
    copies.sync(entry);
    told.length = 0;
    const lines = () => doc.head.list.filter((el) => el.dataset.from !== 'own.css').map((el) => el.sheet.cssRules.map((r) => r.line).join(' '));
    return { entry, told, lines };
  };
  const library1 = (kind = library) => {
    const el = main.make(kind);
    main.appendChild(el);
    copies.syncSoon();
    return el;
  };
  const settle = async () => {
    await next();
    for (const run of lates.splice(0)) run();
    await next();
  };
  const spent = async (run) => {
    Object.assign(counts, { reads: 0, writes: 0 });
    await run();
    return { ...counts };
  };
  return { copies, preview, style: library1, settle, spent, polls, lates, main };
}

test('a rule a library adds reaches every preview at once, and nothing is read or written again for it', async () => {
  const at = world();
  const style = at.style();
  for (let i = 0; i < 100; i++) style.sheet.insertRule(`.r${i}{}`, i);
  const previews = Array.from({ length: 60 }, () => at.preview());
  await at.settle();
  const spent = await at.spent(async () => {
    style.sheet.insertRule('.new{}', 100);
    for (const one of previews) assert.match(one.lines()[0], /\.r99\{\} \.new\{\}$/);
    await at.settle();
  });
  assert.deepEqual(spent, { reads: 0, writes: 0 });
  assert.deepEqual(previews[0].told, [false], 'its place is checked once, without measuring it anew');
});

test('nothing runs while nothing changes, unless a library edits its rules in place', async () => {
  const at = world();
  const style = at.style();
  style.sheet.insertRule('.a{}');
  at.preview();
  await at.settle();
  assert.equal(at.polls.size, 0);
  assert.equal(at.lates.length, 0);

  const jss = at.style('data-jss');
  jss.sheet.insertRule('.b{}');
  const live = { on: false };
  const one = at.preview({ live: () => live.on });
  at.copies.mounted.delete([...at.copies.mounted][0]);
  await at.settle();
  assert.equal(at.polls.size, 1);
  const [look] = at.polls.values();
  jss.sheet.cssRules[0].line = '.b{color:red}';
  assert.deepEqual(await at.spent(look), { reads: 0, writes: 0 }, 'nothing draws, so nothing can change');
  live.on = true;
  look();
  assert.equal(one.lines()[1], '.b{color:red}');
  assert.equal((await at.spent(look)).writes, 0);
  jss.remove();
  look();
  assert.equal(at.polls.size, 0);
});

test('a rule taken away, a rule refused by a copy and a style written anew all reach the previews', async () => {
  const at = world();
  const style = at.style();
  style.sheet.insertRule('.a{}');
  style.sheet.insertRule('.b{}', 1);
  const one = at.preview();
  await at.settle();
  style.sheet.deleteRule(0);
  await at.settle();
  assert.deepEqual(one.lines(), ['.b{}']);
  assert.deepEqual(one.told.splice(0), [true]);

  one.entry.doc.head.list[1].sheet.cssRules.push({ line: '.extra{}' });
  style.sheet.insertRule('.c{}', 1);
  style.sheet.insertRule('.d{}', 2);
  await at.settle();
  assert.deepEqual(one.lines(), ['.b{} .c{} .d{}'], 'a copy out of step is written whole');

  style.textContent = '.e{}';
  at.copies.syncSoon();
  await at.settle();
  assert.deepEqual(one.lines(), ['.e{}']);

  const first = at.style();
  at.main.list.reverse();
  first.sheet.insertRule('.first{}');
  at.copies.syncSoon();
  await at.settle();
  assert.deepEqual(one.lines(), ['.first{}', '.e{}'], 'each copy follows its own style when their order changes');
  first.remove();
  at.copies.syncSoon();
  await at.settle();
  assert.deepEqual(one.lines(), ['.e{}']);
});

test('a preview that shows forced states gets the whole style again, so new hover rules are forced too', async () => {
  const at = world();
  const style = at.style();
  style.sheet.insertRule('.a{}');
  const forced = at.preview({ forced: () => true });
  await at.settle();
  const spent = await at.spent(async () => {
    style.sheet.insertRule('.a:hover{}', 1);
    assert.deepEqual(forced.lines(), ['.a{} .a:hover{}'], 'it is there at once');
    await at.settle();
  });
  assert.equal(spent.writes, 1);
  assert.deepEqual(forced.told, [true]);
});

test('a rule inside a group is heard as a change of its stylesheet', () => {
  const heard = [];
  const sheet = { ownerNode: { nodeName: 'STYLE', matches: () => true } };
  const group = { insertRule: () => 3, parentStyleSheet: sheet };
  hearSheets(group, ['insertRule'], (one) => heard.push(one));
  assert.equal(group.insertRule('.a{}'), 3);
  group.parentStyleSheet = null;
  group.insertRule('.a{}');
  group.parentStyleSheet = { ownerNode: { nodeName: 'STYLE', matches: () => false } };
  group.insertRule('.a{}');
  assert.deepEqual(heard, [sheet]);
});
