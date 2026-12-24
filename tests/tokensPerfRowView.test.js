import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { tokenIndex } from '../src/tokenRowView.ts';

const tok = (path, value, type, extra = {}) => ({ path, name: path.replace(/\./g, '-'), value, type, description: '', ...extra });

const base = () => [
  tok('color.blue.500', '#3366ff', 'color'),
  tok('color.blue.600', '#2255ee', 'color'),
  tok('color.bg', '#ffffff', 'color', { dark: '#101010' }),
  tok('color.text', '#111111', 'color'),
  tok('color.accent', '{color.blue.500}', 'color'),
  tok('color.link', '{color.blue.500}', 'color', { dark: '{color.blue.600}' }),
  tok('space.2', '8px', 'dimension'),
  tok('control.padding', '{space.2}', 'dimension'),
  tok('state.hover', '8%', 'number'),
  tok('layer.top', '30', 'number'),
  tok('layer.base', '0', 'number'),
  tok('layer.mid', '10', 'number'),
];

describe('token index', () => {
  test('resolves aliases in light and dark, and lists who uses a token', () => {
    const index = tokenIndex(base());
    assert.equal(index.resolve('{color.accent}'), '#3366ff');
    assert.equal(index.resolveDark('{color.link}'), '#2255ee');
    assert.deepEqual(index.usedBy.get('color.blue.500').map((t) => t.path), ['color.accent', 'color.link']);
  });

  test('stops on a loop instead of running forever', () => {
    const index = tokenIndex([tok('a.one', '{a.two}', 'color'), tok('a.two', '{a.one}', 'color')]);
    assert.match(index.resolve('{a.one}'), /\{a\./);
  });
});

