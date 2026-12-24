import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAnyColor } from '../src/anyColor.ts';
import { contrastRatio } from '../src/checks/renderMath.ts';
import { QUIET, phaseOf } from '../src/flipbook/setup/look.ts';
import { matchAccent, readyColors } from '../src/flipbook/tokens/colors.ts';
import { changedSince, putBack, setValue } from '../src/flipbook/tokens/edits.ts';
import { failed, readSaid } from '../src/flipbook/ui/failed.ts';
import { writeOver } from '../src/flipbook/direction/writeOver.ts';

const token = (path, value, dark) => ({ path, name: path.replaceAll('.', '-'), type: 'color', value, description: '', ...(dark !== undefined && { dark }) });
const rawOf = (flat) => flat.reduce((raw, t) => {
  const one = setValue(raw, { path: t.path, type: t.type, mode: 'light', value: t.value });
  return t.dark === undefined ? one : setValue(one, { path: t.path, type: t.type, mode: 'dark', value: t.dark });
}, {});
const after = (flat, drafts) => flat.map((t) => drafts.filter((d) => d.path === t.path).reduce((x, d) => ({ ...x, [d.mode === 'dark' ? 'dark' : 'value']: d.value }), t));
const contrast = (a, b) => contrastRatio(parseAnyColor(a), parseAnyColor(b));

describe('a save that failed', () => {
  test('can be sent again when Flipbook didn’t answer, and only then', () => {
    let sent = 0;
    const lost = failed(new TypeError('Failed to fetch'), () => sent++);
    assert.equal(lost.text, 'Flipbook didn’t answer, so that may not have happened.');
    assert.equal(lost.action.label, 'Try again');
    lost.action.run();
    assert.equal(sent, 1);
    assert.deepEqual(failed(new Error('That name is taken.'), () => {}), { text: 'That name is taken.', bad: true });
    assert.doesNotMatch(readSaid(new TypeError('Failed to fetch')), /fetch/);
  });

  test('writing a file over says the same when Flipbook stopped', async () => {
    const live = { get: () => ({ project: { product: 'a' }, stopped: true }), retry: async () => false };
    await assert.rejects(writeOver({ api: {}, live }, 'product', 'product', () => 'b'), (e) => e instanceof TypeError && /didn’t answer/.test(e.message));
  });
});

test('an agent that never answers counts as quiet after a while, unless you chose to wait', () => {
  const now = 1_000_000_000;
  const of = (more) => phaseOf({ asked: 0, waited: 0, heard: 0, now, ...more });
  assert.equal(of({ asked: now - QUIET + 1 }), 'ask');
  assert.equal(of({ asked: now - QUIET }), 'quiet');
  assert.equal(of({ asked: now - QUIET, heard: now - QUIET - 5 }), 'quiet');
  assert.equal(of({ asked: now - QUIET, waited: now - 1 }), 'ask');
  assert.equal(of({}), 'ask');
});

describe('putting tokens back', () => {
  const was = [token('color.text', '#111111', '#eeeeee'), token('color.bg', '#ffffff')];
  const now = [token('color.text', '#222222'), token('color.bg', '#fafafa', '#000000'), token('color.link', '#0000ff'), token('color.info', '{color.link}')];
  const before = new Map([['color.text', was[0]], ['color.bg', was[1]], ['color.link', null], ['color.gone', token('color.gone', '#abcdef')]]);

  test('it knows what changed, and leaves out what is not there any more', () => {
    assert.deepEqual(changedSince(now, before), ['color.text', 'color.bg', 'color.link']);
    assert.deepEqual(changedSince(was, before), []);
  });

  test('every one goes back at once, in light and dark, and one that is new goes away', () => {
    assert.deepEqual(putBack(rawOf(now), now, before, changedSince(now, before)), rawOf([...was, token('color.info', '#0000ff')]));
  });

  test('only the ones asked for go back', () => {
    assert.deepEqual(putBack(rawOf(now), now, before, ['color.bg']), rawOf([now[0], was[1], now[2], now[3]]));
  });
});

describe('colors to try', () => {
  const ramp = (name, values) => values.map((v, i) => token(`color.${name}.${(i + 1) * 100}`, v));

  test('they come from the palette, one of each color first, and never twice', () => {
    const flat = [...ramp('blue', ['#aaaaff', '#5555ff', '#0000ff']), ...ramp('red', ['#ffaaaa', '#ff5555', '#ff0000']), token('color.sea.100', '#5555ff'), token('color.accent', '#123456')];
    const paths = readyColors(flat, 'color.accent').map((t) => t.path);
    assert.deepEqual(paths.slice(0, 2), ['color.blue.200', 'color.red.200']);
    assert.equal(paths.length, 5);
    assert.ok(!paths.includes('color.sea.100'));
  });

  test('there are none without a palette, and never one that would go around in a circle', () => {
    assert.deepEqual(readyColors([token('color.accent', '#123456')], 'color.accent'), []);
    assert.deepEqual(readyColors([token('color.accent', '#123456'), token('color.blue.500', '{color.accent}')], 'color.accent'), []);
  });
});

describe('matching the accent', () => {
  const start = [token('color.accent', '#111111'), token('color.accent-hover', '#222222'), token('color.on-accent', '#ffffff')];
  const move = (value, dark) => [token('color.accent', value, dark), ...start.slice(1)];
  const match = (flat, was = start[0]) => matchAccent(flat, 'color.accent', was);

  test('nothing is offered before the accent changed, or for another token', () => {
    assert.equal(match(start), null);
    assert.equal(match(move('#ffcc00')).what, 'hover and text');
    assert.equal(matchAccent(move('#ffcc00'), 'color.accent', undefined), null);
    assert.equal(matchAccent(move('#ffcc00'), 'color.on-accent', start[2]), null);
  });

  test('text reads on the accent and on its hover, and then there is nothing left to match', () => {
    for (const value of ['#ffcc00', '#1f4fd8', '#777777', '#7a7a7a', '#000000', '#ffffff', '#00ff00', '#303030', '#ff0000']) {
      const flat = move(value);
      const found = match(flat);
      const [accent, hover, text] = after(flat, found?.drafts ?? []);
      assert.ok(contrast(text.value, accent.value) >= 4.5, value);
      assert.ok(contrast(text.value, hover.value) >= 4.5, value);
      assert.notEqual(hover.value, accent.value);
      assert.equal(match([accent, hover, text]), null, value);
    }
  });

  test('text that already reads stays', () => {
    assert.equal(match(move('#1f4fd8')).what, 'hover');
  });

  test('only the side that changed is touched', () => {
    const flat = move('#111111', '#ffcc00');
    const { drafts } = match(flat);
    assert.ok(drafts.length && drafts.every((d) => d.mode === 'dark'));
    const light = move('#ffcc00', '#111111');
    const done = after(light, match(light, token('color.accent', '#1f4fd8', '#111111')).drafts);
    assert.equal(done[1].dark, '#222222');
    assert.equal(done[2].dark, '#ffffff');
  });

  test('a partner that follows the accent, or is not there, is left alone', () => {
    const follows = [token('color.accent', '#ffcc00'), token('color.accent-hover', 'color-mix(in srgb, {color.accent} 90%, black)')];
    assert.equal(match(follows), null);
    assert.equal(match([token('color.accent', '#ffcc00'), start[2]]).what, 'text');
  });
});
