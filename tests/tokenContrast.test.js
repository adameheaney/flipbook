import './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { contrastRatio, parseColor, specimenContrast, specimenContrastWords } from '../server/checks/tokenContrast.js';

const tok = (path, value, dark) => ({ path, name: path.replace(/\./g, '-'), value, ...(dark !== undefined ? { dark } : {}) });

const ROLES = [
  tok('color.gray.0', '#ffffff'),
  tok('color.gray.900', '#111111'),
  tok('color.bg', '{color.gray.0}', '{color.gray.900}'),
  tok('color.surface', '#f5f5f5', '#1c1c1c'),
  tok('color.text', '{color.gray.900}', '{color.gray.0}'),
  tok('color.text-muted', '#555555', '#bbbbbb'),
  tok('color.danger-text', '#b91c1c', '#fca5a5'),
  tok('color.success', '#166534', '#4ade80'),
  tok('color.accent', '#2563eb', '#60a5fa'),
  tok('color.on-accent', '#ffffff', '#111111'),
];

describe('reading colors', () => {
  test('reads hex, rgb, hsl, oklch and a few names', () => {
    assert.deepEqual(parseColor('#fff'), [255, 255, 255, 1]);
    assert.deepEqual(parseColor('#00000080').slice(0, 3), [0, 0, 0]);
    assert.ok(Math.abs(parseColor('#00000080')[3] - 128 / 255) < 1e-9);
    assert.deepEqual(parseColor('rgb(10 20 30 / 50%)'), [10, 20, 30, 0.5]);
    assert.deepEqual(parseColor('rgba(10, 20, 30, 0.5)'), [10, 20, 30, 0.5]);
    assert.deepEqual(parseColor('hsl(0 100% 50%)'), [255, 0, 0, 1]);
    assert.deepEqual(parseColor('oklch(1 0 0)'), [255, 255, 255, 1]);
    assert.deepEqual(parseColor('white'), [255, 255, 255, 1]);
    assert.equal(parseColor('var(--x)'), null);
    assert.equal(parseColor('color-mix(in oklab, red, blue)'), null);
  });

  test('measures contrast the WCAG way', () => {
    assert.equal(Math.round(contrastRatio([0, 0, 0], [255, 255, 255]) * 10) / 10, 21);
    assert.equal(Math.floor(contrastRatio([0x76, 0x76, 0x76], [255, 255, 255]) * 100) / 100, 4.54);
  });
});

describe('the specimen sheet contrast', () => {
  test('a sound set passes in light and dark', () => {
    const c = specimenContrast([], ROLES);
    assert.deepEqual(c.themes, ['light', 'dark']);
    assert.deepEqual(c.findings, []);
    assert.deepEqual(c.unread, []);
    assert.equal(c.measured, 16);
    assert.deepEqual(specimenContrastWords(c), ['The text on the specimen sheet passes 4.5:1 on its backgrounds, in light and dark.']);
  });

  test('names a failing pair, its theme, its ratio and where it shows', () => {
    const flat = ROLES.map((t) => (t.path === 'color.on-accent' ? tok('color.on-accent', '#ffffff', '#ffffff') : t));
    const c = specimenContrast([], flat);
    assert.equal(c.findings.length, 1);
    assert.deepEqual({ ...c.findings[0], text: undefined }, { theme: 'dark', fg: 'color.on-accent', bg: 'color.accent', ratio: 2.5, need: 4.5, text: undefined });
    assert.match(specimenContrastWords(c)[0], /^Specimen sheet, dark: color\.on-accent on color\.accent is 2\.5:1, needs 4\.5:1 \(the primary button\)\.$/);
  });

  test('the badge text is measured on its 14% tint over the surface', () => {
    const flat = ROLES.map((t) => (t.path === 'color.success' ? tok('color.success', '#1b7f3b') : t.path === 'color.surface' ? tok('color.surface', '#f5f5f3') : t)).filter((t) => t.dark === undefined || !t.path.startsWith('color.'));
    const c = specimenContrast([], flat.map(({ dark, ...t }) => t));
    const badge = c.findings.find((f) => f.fg === 'color.success');
    assert.equal(badge.ratio, 3.8);
    assert.match(badge.text, /the badge, on a 14% tint of color\.success/);
    assert.deepEqual(c.themes, ['light'], 'no dark values, so only light is measured');
  });

  test('says which pairs it could not measure, and why', () => {
    const flat = ROLES.filter((t) => t.path !== 'color.danger-text').map((t) => (t.path === 'color.text-muted' ? tok('color.text-muted', 'color-mix(in oklab, #000 60%, #fff)') : t));
    const c = specimenContrast([], flat);
    assert.ok(c.unread.includes('color.danger-text on color.surface: color.danger-text is not a token'));
    assert.ok(!c.unread.some((u) => /\bin (light|dark): color\.danger-text is not a token/.test(u)), 'a missing role is the same in both themes, so no theme is named');
    assert.ok(c.unread.some((u) => /^color\.text-muted on color\.bg in light: /.test(u)));
    assert.ok(c.unread.some((u) => /^color\.text-muted on color\.bg in (light|dark): color\.text-muted \(color-mix\(in oklab, #000 60%, #fff\)\) is not a color Flipbook can read$/.test(u)));
  });

  test('roles are found by the CSS variable the sheet draws, so nested groups count', () => {
    const nested = ROLES.map((t) => (t.path === 'color.danger-text' ? tok('color.danger.text', '#fca5a5') : t.path === 'color.on-accent' ? tok('color.on.accent', '#ffffff', '#ffffff') : t));
    const c = specimenContrast([], nested);
    assert.ok(!c.unread.some((u) => /not a token/.test(u)), c.unread.join('\n'));
    assert.ok(c.findings.some((f) => f.fg === 'color.danger-text' && f.theme === 'light' && /^color\.danger-text on color\.surface/.test(f.text)));
    assert.ok(c.findings.some((f) => f.fg === 'color.on-accent' && f.theme === 'dark'));
  });

  test('the danger text is measured on the page too, and an unreadable value names its theme', () => {
    const flat = ROLES.map((t) => (t.path === 'color.danger-text' ? tok('color.danger-text', '#b91c1c', 'var(--x)') : t));
    const c = specimenContrast([], flat);
    assert.ok(c.unread.includes('color.danger-text on color.bg in dark: color.danger-text (var(--x)) is not a color Flipbook can read'), c.unread.join('\n'));
    const weak = specimenContrast([], ROLES.map((t) => (t.path === 'color.danger-text' ? tok('color.danger-text', '#f87171', '#fca5a5') : t)));
    assert.ok(weak.findings.some((f) => f.bg === 'color.bg' && /the line naming missing role tokens/.test(f.text)));
  });

  test('a hover color only counts when the token exists', () => {
    assert.ok(!specimenContrast([], ROLES).findings.concat().some((f) => f.bg === 'color.accent-hover'));
    const c = specimenContrast([], [...ROLES, tok('color.accent-hover', '#93c5fd', '#93c5fd')]);
    assert.ok(c.findings.some((f) => f.bg === 'color.accent-hover' && f.theme === 'light'));
  });

  test('a failure today\'s tokens already have is marked as such', () => {
    const weak = ROLES.map((t) => (t.path === 'color.text-muted' ? tok('color.text-muted', '#aaaaaa', '#bbbbbb') : t));
    const c = specimenContrast(weak, weak);
    assert.ok(c.findings.every((f) => /today's tokens fail it the same way/.test(f.text)));
    const fresh = specimenContrast(ROLES, weak);
    assert.ok(fresh.findings.length && fresh.findings.every((f) => !/today's/.test(f.text)));
  });
});

describe('the pairs of the other standard roles', () => {
  const found = (extra) => specimenContrast([], [...ROLES.filter((t) => !extra.some((x) => x.path === t.path)).map(({ dark, ...t }) => t), ...extra]).findings.map((f) => `${f.fg} on ${f.bg}`);

  test('a see-through soft fill is measured over the card it sits on', () => {
    const out = found([tok('color.bg', '#000000'), tok('color.surface', '#444444'), tok('color.accent-soft', 'rgba(255, 255, 255, 0.1)'), tok('color.accent-text', '#999999')]);
    assert.ok(out.includes('color.accent-text on color.accent-soft'));
  });

  test('a solid badge is measured only when the sheet draws it', () => {
    const pale = [tok('color.info', '#ffff00'), tok('color.on-info', '#ffffff')];
    assert.ok(!found(pale).includes('color.on-info on color.info'));
    assert.ok(found([...pale, tok('color.info-soft', '#eef'), tok('color.info-text', '#113')]).includes('color.on-info on color.info'));
  });

  test('a role that is not there is not reported as unread', () => {
    assert.deepEqual(specimenContrast([], ROLES).unread, []);
  });
});
