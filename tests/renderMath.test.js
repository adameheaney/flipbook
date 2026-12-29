import './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { offScreen, pinnedPart, placesFixed, roomFor, slippedOff, parseColor, over, backdropOf, contrastRatio, neededRatio, textContrast, pastFrame, frameOf, spills, layerNear, layerSpill, samplePoints, isCovered, isCutOff, scrollCut, textProps, longTextMapper, LONG_TEXT, dedupeFindings, capped, ratioText, pendingChecks, wantsCheck, MAX_BACKLOG, shownChars, cutText, hiddenShare, isSqueezed, widthOfDesign, MIN_SHOWN, lookKey, withoutAddress } from '../src/checks/renderMath.ts';
import * as S from '../server/store.js';

const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`);

describe('colors as the browser computes them', () => {
  test('rgb, rgba, the space form, hex, color(srgb) and transparent', () => {
    assert.deepEqual(parseColor('rgb(23, 23, 26)'), [23, 23, 26, 1]);
    assert.deepEqual(parseColor('rgba(0, 0, 0, 0.5)'), [0, 0, 0, 0.5]);
    assert.deepEqual(parseColor('rgb(255 0 0 / 50%)'), [255, 0, 0, 0.5]);
    assert.deepEqual(parseColor('#17171a'), [23, 23, 26, 1]);
    assert.deepEqual(parseColor('#fff'), [255, 255, 255, 1]);
    assert.deepEqual(parseColor('#00000080').map((n) => Math.round(n * 100) / 100), [0, 0, 0, 0.5]);
    assert.deepEqual(parseColor('color(srgb 1 0.5 0 / 0.25)'), [255, 127.5, 0, 0.25]);
    assert.deepEqual(parseColor('transparent'), [0, 0, 0, 0]);
  });
  test('what it cannot read is null, so the probe asks a canvas instead', () => {
    for (const c of ['oklab(0.5 0.1 0.1)', 'rebeccapurple', '', 'rgb(a, b, c)']) assert.equal(parseColor(c), null, c);
  });
});

describe('contrast', () => {
  test('black on white is 21, a color on itself is 1, and the order does not matter', () => {
    near(contrastRatio([0, 0, 0], [255, 255, 255]), 21);
    near(contrastRatio([255, 255, 255], [0, 0, 0]), 21);
    near(contrastRatio([120, 120, 120], [120, 120, 120]), 1);
  });
  test('known pairs: #767676 on white just passes, #dc2626 on white passes, #ef4444 on white does not', () => {
    near(contrastRatio([0x76, 0x76, 0x76], [255, 255, 255]), 4.54);
    assert.ok(contrastRatio([0xdc, 0x26, 0x26], [255, 255, 255]) >= 4.5);
    assert.ok(contrastRatio([0xef, 0x44, 0x44], [255, 255, 255]) < 4.5);
  });
  test('large text needs 3, everything else 4.5', () => {
    assert.equal(neededRatio(14, 400), 4.5);
    assert.equal(neededRatio(18.66, 400), 4.5);
    assert.equal(neededRatio(18.66, 700), 3);
    assert.equal(neededRatio(24, 400), 3);
  });
  test('a see-through layer is laid over what is behind it', () => {
    assert.deepEqual(over([0, 0, 0, 0.5], [255, 255, 255]), [127.5, 127.5, 127.5]);
    assert.deepEqual(backdropOf([[0, 0, 0, 0.5], [255, 255, 255, 1]], [10, 10, 10]), [127.5, 127.5, 127.5]);
    assert.deepEqual(backdropOf([], [10, 20, 30]), [10, 20, 30]);
  });
  test('text is measured against its real backdrop, faded by its own and its ancestors opacity', () => {
    near(textContrast([0, 0, 0, 1], 1, [[255, 255, 255, 1]], [0, 0, 0]), 21);
    assert.ok(textContrast([0xdc, 0x26, 0x26, 1], 1, [], [255, 255, 255]) >= 4.5);
    assert.ok(textContrast([0xdc, 0x26, 0x26, 1], 1, [], [23, 23, 26]) < 4.5);
    near(textContrast([0, 0, 0, 1], 0.5, [], [255, 255, 255]), contrastRatio([127.5, 127.5, 127.5], [255, 255, 255]));
  });
  test('text made invisible on purpose is not measured', () => {
    assert.equal(textContrast([0, 0, 0, 0], 1, [], [255, 255, 255]), null);
    assert.equal(textContrast([0, 0, 0, 1], 0.05, [], [255, 255, 255]), null);
  });
  test('a ratio is cut, never rounded up to a pass', () => {
    assert.equal(ratioText(4.49), '4.4');
    assert.equal(ratioText(2.96), '2.9');
    assert.equal(ratioText(21), '21.0');
  });
});

describe('frames', () => {
  const frame = { left: 14, top: 0, right: 286, bottom: 60 };
  test('inside its frame, within a pixel and a half, is 0', () => {
    assert.equal(pastFrame(frame, { left: 20, top: 0, right: 286, bottom: 40 }), 0);
    assert.equal(pastFrame(frame, { left: 13, top: 0, right: 287.4, bottom: 40 }), 0);
  });
  test('past the right or the left edge is the larger overshoot, in whole pixels', () => {
    assert.equal(pastFrame(frame, { left: 20, top: 0, right: 352.2, bottom: 40 }), 66);
    assert.equal(pastFrame(frame, { left: -30, top: 0, right: 300, bottom: 40 }), 44);
  });
  test('a stage that grew with its content is cut to the document, keeping the left margin on the right', () => {
    assert.deepEqual(frameOf({ left: 29, top: 0, right: 390, bottom: 50 }, 300, 29), { left: 29, top: 0, right: 271, bottom: 50 });
    assert.deepEqual(frameOf({ left: 600, top: 0, right: 800, bottom: 50 }, 1000, 29), { left: 600, top: 0, right: 800, bottom: 50 });
  });
  test('content cut off by a container that stays inside the frame is truncation, not overflow', () => {
    const box = { left: 20, top: 0, right: 500, bottom: 20 };
    assert.equal(spills(frame, box, []), 214);
    assert.equal(spills(frame, box, [{ left: 20, top: 0, right: 280, bottom: 20 }]), 0);
    assert.equal(spills(frame, box, [{ left: 20, top: 0, right: 500, bottom: 20 }]), 214);
    assert.equal(spills(frame, { left: 20, top: 0, right: 100, bottom: 20 }, []), 0);
  });

  test('an open layer belongs to its example only when it opens beside it', () => {
    const stage = { left: 400, top: 600, right: 700, bottom: 660 };
    assert.equal(layerNear({ left: 400, top: 668, right: 640, bottom: 900 }, stage), true);
    assert.equal(layerNear({ left: 0, top: 0, right: 240, bottom: 200 }, stage), false, 'it landed at the top left of the page');
  });

  test('an open layer is past the frame only when it is wider than the page, wherever its trigger sits', () => {
    const at = (left, right) => ({ left, top: 0, right, bottom: 200 });
    assert.equal(layerSpill(at(700, 1503), at(700, 1503), 1000), 0);
    assert.equal(layerSpill(at(27, 326), at(27, 326), 300), 0);
    assert.equal(layerSpill(at(27, 387), at(27, 387), 300), 60);
    assert.equal(layerSpill(at(27, 295), at(40, 367), 300), 40);
    assert.equal(layerSpill(at(-200, 68), at(-272, 0), 300), 40);
  });
});

describe('overlap', () => {
  test('three points across the middle of a control', () => {
    assert.deepEqual(samplePoints({ left: 0, top: 0, right: 100, bottom: 20 }), [[50, 10], [25, 10], [75, 10]]);
  });
  test('covered means the center and one more point are taken by something else', () => {
    assert.equal(isCovered(['other', 'other', 'self']), true);
    assert.equal(isCovered(['other', 'other', 'other']), true);
    assert.equal(isCovered(['other', 'self', 'self']), false);
    assert.equal(isCovered(['self', 'other', 'other']), false);
    assert.equal(isCovered(['none', 'none', 'none']), false);
  });
  test('a control scrolled out of the box that holds it is out of sight, not covered', () => {
    const list = { left: 10, top: 100, right: 210, bottom: 300 };
    assert.equal(isCutOff(100, 80, [list]), true);
    assert.equal(isCutOff(100, 200, [list]), false);
    assert.equal(isCutOff(100, 200, [list, { left: 0, top: 0, right: 50, bottom: 400 }]), true);
    assert.equal(isCutOff(100, 80, []), false);
  });
  test('only a box that scrolls puts a control out of sight: what hidden or clip cuts off can never be reached', () => {
    const list = { left: 10, top: 100, right: 210, bottom: 300 };
    const cut = (x, y, overflowX, overflowY) => isCutOff(x, y, [scrollCut(list, { overflowX, overflowY })]);
    for (const on of ['auto', 'scroll']) {
      assert.equal(cut(100, 320, 'hidden', on), true);
      assert.equal(cut(220, 200, on, 'hidden'), true);
    }
    for (const off of ['hidden', 'clip', 'visible']) {
      assert.equal(cut(100, 320, 'auto', off), false);
      assert.equal(cut(220, 200, off, 'auto'), false);
    }
  });
});

describe('long text', () => {
  const spec = {
    props: [{ name: 'children', type: 'ReactNode' }, { name: 'variant', type: "'primary' | 'ghost'" }, { name: 'leadingIcon', type: 'LucideIcon' }, { name: 'title', type: 'string | undefined' }],
    examples: [
      { id: 'a', props: { variant: 'primary', label: 'Save' } },
      { id: 'b', props: { label: 'Add product', leadingIcon: 'plus' } },
      { id: 'c', props: { variant: 'ghost' } },
    ],
    states: [{ id: 'default', via: {} }],
  };
  test('text props are the ones typed as text and the ones examples give words to, never choices or icons', () => {
    assert.deepEqual(textProps(spec), ['label', 'children', 'title']);
    assert.deepEqual(textProps({ props: [{ name: 'tone', type: "'a' | 'b'" }], examples: [{ id: 'x', props: { tone: 'a', name: 'b' } }] }), ['name']);
    assert.deepEqual(textProps({ props: [{ name: 'label', type: "'on' | 'off'" }], examples: [{ id: 'x', props: { label: 'on' } }] }), []);
  });
  test('every text prop an example sets is made long; the rest of its props are left alone', () => {
    const map = longTextMapper(spec);
    assert.deepEqual(map({ variant: 'primary', label: 'Save' }), { variant: 'primary', label: LONG_TEXT });
    assert.deepEqual(map({ label: 'Add product', leadingIcon: 'plus' }), { label: LONG_TEXT, leadingIcon: 'plus' });
  });
  test('an example that sets no text gets it in the main text prop', () => {
    assert.deepEqual(longTextMapper(spec)({ variant: 'ghost' }), { variant: 'ghost', label: LONG_TEXT });
  });
  test('a design with no text props is not mapped at all', () => {
    assert.equal(longTextMapper({ props: [{ name: 'size', type: 'number' }], examples: [{ id: 'a', props: { size: 3 } }] }), null);
  });
});

describe('findings', () => {
  test('one of each, in the order found, and never the ones cut', () => {
    const list = [
      { rule: 'clipped', text: 'a' },
      { rule: 'clipped', text: 'a' },
      { rule: 'truncation', text: 'b' },
      { rule: 'overflow', text: 'c' },
    ];
    assert.deepEqual(dedupeFindings(list), [{ rule: 'clipped', text: 'a' }, { rule: 'truncation', text: 'b' }, { rule: 'overflow', text: 'c' }]);
    assert.deepEqual(dedupeFindings(list, 1), [{ rule: 'clipped', text: 'a' }]);
  });
  test('many of one kind fold into a count', () => {
    assert.deepEqual(capped(['a', 'b'], 3), ['a', 'b']);
    assert.deepEqual(capped(['a', 'b', 'c', 'd', 'e'], 2), ['a', 'b (and 3 more like it)']);
  });
});

describe('which variants get their rendered check', () => {
  const now = 1_000_000_000;
  const T = 'tok1';
  const run = (id, variants, extra = {}) => ({ id, kind: 'component', name: 'Chip', variants, ...extra });
  test('ready variants not checked against these tokens, newest first, each version once', () => {
    const runs = [
      run('r1', [{ id: 'a', status: 'ready', finishedAt: now - 5000 }, { id: 'b', status: 'generating' }, { id: 'c', status: 'ready', finishedAt: now - 1000, checked: now - 500, checkedTokens: T }]),
      run('r2', [{ id: 'a', status: 'ready', finishedAt: now - 100 }]),
    ];
    const jobs = pendingChecks(runs, new Set(), T);
    assert.deepEqual(jobs.map((j) => j.key), ['r2/a/new@tok1', 'r1/a/new@tok1']);
    assert.equal(jobs[0].tokens, T);
    assert.deepEqual(pendingChecks(runs, new Set(['r2/a/new@tok1']), T).map((j) => j.key), ['r1/a/new@tok1']);
  });
  test('a round an import left is checked like a design round, its missing component named or not', () => {
    const missing = { id: 'a', status: 'ready', finishedAt: now, warnings: [{ rule: 'unknown-component' }] };
    assert.deepEqual(pendingChecks([run('r1', [missing], { import: { from: 'x' } })], new Set(), T).length, 1);
    assert.equal(pendingChecks([run('r1', [{ ...missing, warnings: [{ rule: 'imported-raw-value' }] }], { import: { from: 'x' } })], new Set(), T).length, 1);
    assert.equal(pendingChecks([run('r1', [missing])], new Set(), T).length, 1);
  });
  test('a variant your agent writes again is a new version, checked once more', () => {
    const again = [run('r1', [{ id: 'a', status: 'ready', finishedAt: now, agentWrites: 2 }])];
    assert.deepEqual(pendingChecks(again, new Set(['r1/a/new@tok1']), T).map((j) => j.key), ['r1/a/w2@tok1']);
    assert.deepEqual(pendingChecks(again, new Set(['r1/a/w2@tok1']), T), []);
  });
  test('a token change makes a checked variant due again, under a new key', () => {
    const runs = [run('r1', [{ id: 'a', status: 'ready', finishedAt: now, checked: now, checkedTokens: T }])];
    assert.deepEqual(pendingChecks(runs, new Set(), T), []);
    assert.deepEqual(pendingChecks(runs, new Set(['r1/a/new@tok1']), 'tok2').map((j) => j.key), ['r1/a/new@tok2']);
    const unknown = [run('r1', [{ id: 'a', status: 'ready', finishedAt: now, checked: now }])];
    assert.equal(pendingChecks(unknown, new Set(), T).length, 1, 'a check with no tokens recorded is done again');
  });
  test('old variants are still checked; tokens rounds and decided rounds are left alone', () => {
    assert.equal(pendingChecks([run('r1', [{ id: 'a', status: 'ready', finishedAt: 1 }])], new Set(), T).length, 1);
    assert.equal(pendingChecks([run('r1', [{ id: 'a', status: 'ready' }])], new Set(), T).length, 1);
    assert.deepEqual(pendingChecks([run('r1', [{ id: 'a', status: 'ready', finishedAt: now }], { kind: 'tokens' })], new Set(), T), []);
    assert.deepEqual(pendingChecks([run('r1', [{ id: 'a', status: 'ready', finishedAt: now }], { approved: 'a' })], new Set(), T), []);
  });
  test('an import landed variant is still due; the others of a decided import are not', () => {
    const imp = run('r1', [{ id: 'a', status: 'ready', finishedAt: now }, { id: 'b', status: 'ready', finishedAt: now }], { approved: 'a', import: { from: 'x' } });
    assert.deepEqual(pendingChecks([imp], new Set(), T).map((j) => j.key), ['r1/a/new/landed@tok1']);
  });
  test('a landed port checked once is not due again when the tokens change', () => {
    const imp = run('r1', [{ id: 'a', status: 'ready', finishedAt: now, checked: now, checkedTokens: T }], { approved: 'a', import: { from: 'x' } });
    assert.deepEqual(pendingChecks([imp], new Set(), 'tok2'), []);
    assert.equal(wantsCheck(imp, imp.variants[0], 'tok2'), false);
  });
  test('the server picks the same twelve the tab checks, across every round', () => {
    const runs = [
      run('old', Array.from({ length: 6 }, (_, i) => ({ id: `v${i}`, status: 'ready', finishedAt: now + i }))),
      run('new', Array.from({ length: 10 }, (_, i) => ({ id: `v${i}`, status: 'ready', finishedAt: now + 100 + i }))),
      run('done', [{ id: 'a', status: 'ready', finishedAt: now + 500 }], { approved: 'a' }),
      run('port', [{ id: 'a', status: 'ready', finishedAt: now - 1 }], { import: { from: 'x' } }),
      run('checked', [{ id: 'a', status: 'ready', finishedAt: now + 900, checked: now, checkedTokens: T }]),
    ];
    const tab = pendingChecks(runs, new Set(), T).filter((j) => !j.imported).map((j) => `${j.runId}/${j.variant}`);
    assert.equal(S.CHECK_BACKLOG, MAX_BACKLOG);
    assert.deepEqual([...S.checkWindow(runs, T)].sort(), [...tab].sort());
    assert.ok(S.checkWindow(runs, T).has('old/v5'));
    assert.ok(!S.checkWindow(runs, T).has('old/v3'));
  });
  test('the server and the tab agree on which import variants want a check', () => {
    const imp = { import: { from: 'x' } };
    const cases = [
      run('missing', [{ id: 'a', status: 'ready', finishedAt: now, warnings: [{ rule: 'unknown-component' }] }], imp),
      run('clean', [{ id: 'a', status: 'ready', finishedAt: now, warnings: [{ rule: 'imported-raw-value' }] }], imp),
      run('landed', [{ id: 'a', status: 'ready', finishedAt: now, warnings: [{ rule: 'unknown-component' }] }], { ...imp, approved: 'a' }),
      run('design', [{ id: 'a', status: 'ready', finishedAt: now, warnings: [{ rule: 'unknown-component' }] }]),
    ];
    for (const r of cases) assert.equal(S.variantWantsCheck(r, r.variants[0], T), wantsCheck(r, r.variants[0], T), r.id);
    assert.deepEqual(cases.map((r) => wantsCheck(r, r.variants[0], T)), [true, true, true, true]);
  });
  test('the design backlog keeps only the newest twelve', () => {
    const many = [run('r1', Array.from({ length: 20 }, (_, i) => ({ id: `v${i}`, status: 'ready', finishedAt: now + i })))];
    const jobs = pendingChecks(many, new Set(), T);
    assert.equal(MAX_BACKLOG, 12);
    assert.equal(jobs.length, 12);
    assert.equal(jobs[0].variant, 'v19');
    assert.equal(jobs[11].variant, 'v8');
  });
});

describe('truncated and clipped content', () => {
  test('counts the characters that end before the ellipsis', () => {
    const rights = [108, 116, 124, 132];
    assert.equal(shownChars(rights, 121), 2);
    assert.equal(shownChars(rights, 124), 3);
    assert.equal(shownChars(rights, 90), 0);
    assert.equal(shownChars(rights, 500), 4);
    assert.ok(shownChars(rights, 121) < MIN_SHOWN);
  });
  test('says what is left the way the person sees it', () => {
    assert.equal(cutText('Priority', 2), 'Pr…');
    assert.equal(cutText('In review', 3), 'In…');
    assert.equal(cutText('List', 0), '…');
  });
  test('the share of a selected item that is out of view', () => {
    const clip = { left: 0, top: 0, right: 200, bottom: 40 };
    assert.equal(hiddenShare(clip, { left: 20, top: 0, right: 80, bottom: 40 }), 0);
    assert.equal(hiddenShare(clip, { left: 180, top: 0, right: 260, bottom: 40 }), 0.75);
    assert.equal(hiddenShare(clip, { left: 240, top: 0, right: 300, bottom: 40 }), 1);
  });
  test('text stacked about a word to a line in a narrow column is squeezed; a short label or a normal paragraph is not', () => {
    assert.equal(isSqueezed(120, 6, 32, 7, widthOfDesign([120], 300, 472)), true, 'a design that shrank with the frame leaves room beside it');
    assert.equal(isSqueezed(120, 6, 32, 7, widthOfDesign([120], 300, 120)), false, 'a design of a fixed width has none to give');
    assert.equal(isSqueezed(204, 5, 40, 6, widthOfDesign([268], 300, 1140)), false, 'a headline that fills a padded card as wide as the frame');
    assert.equal(isSqueezed(120, 6, 32, 7, widthOfDesign([120, 160], 300)), true);
    assert.deepEqual([widthOfDesign([0], 300), widthOfDesign([], 300)], [300, 300]);
    assert.equal(isSqueezed(62, 9, 13, 11), true);
    assert.equal(isSqueezed(62, 2, 13, 3), false);
    assert.equal(isSqueezed(220, 4, 13, 30), false);
    assert.equal(isSqueezed(80, 4, 13, 12), false, 'three words to a line still reads');
    assert.equal(isSqueezed(312, 4, 60, 5, 390), false, 'a big headline that has the whole frame has nothing beside it');
    assert.equal(isSqueezed(180, 5, 40, 6, 390), true, 'a headline in half the frame is squeezed');
    assert.equal(isSqueezed(62, 9, 13, 11, 300), true);
    assert.equal(isSqueezed(260, 5, 40, 6, 292), false, 'nor has one alone in a narrow component');
    assert.equal(isSqueezed(62, 9, 13, 11, 62), true, 'running text is never a headline');
  });
});

test('a finding from the narrow frame says so, with the mark of its cell or without', async () => {
  const { inNarrowFrame, markCell } = await import('../src/checks/renderMath.ts');
  assert.equal(inNarrowFrame('In "Default", "Long" is cut', 300), 'In "Default" in a frame 300px wide, "Long" is cut');
  assert.equal(inNarrowFrame(`In "Default"${markCell('default')}, "Long" is cut`, 300), `In "Default"${markCell('default')} in a frame 300px wide, "Long" is cut`);
});

test('what sits in a part pinned to the screen is measured against the screen', () => {
  const stage = { at: 'static', parentElement: null };
  const sidebar = { at: 'fixed', parentElement: stage };
  const link = { at: 'relative', parentElement: { at: 'static', parentElement: sidebar } };
  const own = { at: 'absolute', parentElement: stage };
  const pinned = (el) => pinnedPart(el, stage, (n) => ({ position: n.at, transform: n.moved ?? 'none' }));
  assert.deepEqual([sidebar, link, own, stage].map(pinned), [sidebar, sidebar, null, null]);
  sidebar.parentElement = { at: 'static', moved: 'matrix(1, 0, 0, 1, 0, 0)', parentElement: stage };
  assert.equal(pinned(link), null, 'a transform around it places it, not the screen');
  sidebar.parentElement.at = 'fixed';
  assert.equal(pinned(link), sidebar.parentElement);
  sidebar.parentElement = stage;
  sidebar.moved = 'matrix(1, 0, 0, 1, 5, 0)';
  assert.equal(pinned(link), sidebar, 'its own transform does not');
  stage.at = 'fixed';
  assert.equal(pinned(own), null, 'only what is inside the example counts');

  const box = (left, right) => ({ left, right, top: 0, bottom: 100 });
  const frame = box(16, 284);
  assert.deepEqual(roomFor(frame, false, 300), frame);
  assert.equal(spills(roomFor(frame, true, 300), box(0, 300), []), 0, 'a sidebar may reach the edge of the screen');
  assert.equal(spills(roomFor(frame, true, 300), box(0, 480), []), 180, 'a dialog wider than the screen is still found');
  assert.deepEqual([box(-260, 0), box(300, 560), box(299, 560)].map((b) => offScreen(b, 300)), [true, true, false]);
  assert.equal(slippedOff(box(420, 620), 420, 300), true, 'a toast that stands past the edge of a phone');
  assert.equal(slippedOff(box(300, 560), 0, 300), false, 'a sidebar that moves out when the frame narrows');
  assert.equal(slippedOff(box(420, 620), undefined, 300), false, 'what waited off the screen all along');
});

test('the pinned parts of a whole design are found by reading each element about once', () => {
  const walk = (el, stage) => {
    let pinned = null;
    for (let n = el; n && n !== stage; n = n.parentElement) {
      if (pinned && n.transform !== 'none') pinned = null;
      if (!pinned && n.position === 'fixed') pinned = n;
    }
    return pinned;
  };
  let seed = 7;
  const chance = (one, of) => (seed = (seed * 48271) % 2147483647) % of < one;
  const stage = { position: 'fixed', transform: 'none', parentElement: null };
  const all = [stage];
  for (let i = 0; i < 2000; i++) all.push({ position: chance(1, 12) ? 'fixed' : 'static', transform: chance(1, 12) ? 'scale(1)' : 'none', parentElement: all[Math.max(0, all.length - 1 - (seed % 3))] });
  let reads = 0;
  const known = new Map();
  for (const el of all) assert.equal(pinnedPart(el, stage, (n) => (reads++, n), known), walk(el, stage));
  assert.ok(reads < all.length * 3, `${reads} reads`);
});

test('what places a fixed part', () => {
  for (const cs of [{ transform: 'matrix(1, 0, 0, 1, 0, 0)' }, { filter: 'blur(1px)' }, { willChange: 'opacity, transform' }, { contain: 'layout style' }, { backdropFilter: 'blur(2px)' }, { transformStyle: 'preserve-3d' }, { contentVisibility: 'auto' }]) assert.equal(placesFixed(cs), true);
  assert.equal(placesFixed({ transform: 'none', filter: 'none', willChange: 'scroll-position', contain: 'size' }), false);
});

test('a drawing with nothing in it is not a look, so two of them never count as the same', () => {
  assert.equal(lookKey([[], [], []]), '');
  assert.equal(lookKey([['a'], ['b'], []]), '');
  assert.equal(lookKey([['a'], ['b'], ['c']]), lookKey([['a'], ['b'], ['c']]));
  assert.notEqual(lookKey([['a'], ['b'], ['c']]), lookKey([['a'], ['b'], ['d']]));
});

test('a look does not hold the address or the version of a file it draws', () => {
  const at = (origin, v) => withoutAddress(`url("${origin}/fs/a.svg?v=${v}")|${origin}/b.png|x?v=${v}&w=2`, origin);
  assert.equal(at('http://localhost:5199', '1'), at('flipbook://designs', '22'));
  assert.equal(withoutAddress('A sale? v=1', ''), 'A sale? v=1');
});
