import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { previewKey, parsePropType, readTsProps, propShapes, parseDefault, propRows, forceOptions, forceLayers, followCall, handlerProps, sameValue } from '../src/specProps.ts';

describe('parsePropType', () => {
  test('a union of string literals is a set of choices, in either quote style', () => {
    assert.deepEqual(parsePropType("'neutral' | 'blue' | 'red'"), { kind: 'choice', options: ['neutral', 'blue', 'red'] });
    assert.deepEqual(parsePropType('"sm" | "md" | "lg"'), { kind: 'choice', options: ['sm', 'md', 'lg'] });
    assert.deepEqual(parsePropType('| "a"\n  | "b"'), { kind: 'choice', options: ['a', 'b'] });
  });

  test('boolean, optional boolean and number', () => {
    assert.deepEqual(parsePropType('boolean'), { kind: 'boolean' });
    assert.deepEqual(parsePropType('boolean | undefined'), { kind: 'boolean' });
    assert.deepEqual(parsePropType('number'), { kind: 'number' });
    assert.deepEqual(parsePropType('1 | 2 | 3'), { kind: 'choice', options: [1, 2, 3] });
  });

  test('anything open stays free text', () => {
    for (const t of ['string', 'ReactNode', 'LucideIcon', '() => void', "'a' | string", '', undefined, "Record<'a' | 'b', string>", 'number | "auto"']) assert.deepEqual(parsePropType(t), { kind: 'open' }, String(t));
  });

  test('aliases from the code resolve', () => {
    assert.deepEqual(parsePropType('BadgeSize | undefined', { BadgeSize: '"md" | "lg"' }), { kind: 'choice', options: ['md', 'lg'] });
  });
});

describe('readTsProps and propShapes', () => {
  const source = [
    'export type BadgeCategory =',
    '  | "neutral"',
    '  | "blue";',
    'export type Props = {',
    '  /** Category color pair. */',
    '  category?: BadgeCategory;',
    '  pulse?: boolean;',
    '  label: string;',
    '  onClose?: () => void;',
    '};',
  ].join('\n');

  test('reads aliases and members', () => {
    const { aliases, members } = readTsProps(source);
    assert.equal(aliases.BadgeCategory, '| "neutral" | "blue"');
    assert.equal(members.category, 'BadgeCategory');
    assert.equal(members.onClose, '() => void');
  });

  test('spec.json wins, the code fills in the rest', () => {
    const shapes = propShapes([{ name: 'pulse', type: 'string' }, { name: 'size', type: "'md' | 'lg'" }], source);
    assert.deepEqual(shapes.category, { kind: 'choice', options: ['neutral', 'blue'] });
    assert.deepEqual(shapes.size, { kind: 'choice', options: ['md', 'lg'] });
    assert.deepEqual(shapes.pulse, { kind: 'open' }, 'the spec says string');
    assert.equal(shapes.label, undefined, 'free text needs no entry');
  });
});

describe('previewKey', () => {
  const spec = { examples: [{ id: 'red', label: 'Red', props: { category: 'red', children: 'Blocked' } }], states: [{ id: 'default' }] };

  test('changes when an example prop changes', () => {
    const edited = { ...spec, examples: [{ ...spec.examples[0], props: { category: 'red', children: 'Denied' } }] };
    assert.notEqual(previewKey(spec), previewKey(edited));
  });

  test('changes when a state changes', () => {
    assert.notEqual(previewKey(spec), previewKey({ ...spec, states: [{ id: 'default' }, { id: 'hover', via: { pseudo: 'hover' } }] }));
  });

  test('ignores what the mockups do not read, such as the layout', () => {
    assert.equal(previewKey(spec), previewKey({ ...spec, layout: { 'ex:red': { x: 10, y: 20 } } }));
  });

  test('a spec without examples or states still has a key', () => {
    assert.equal(typeof previewKey({}), 'string');
    assert.equal(previewKey({}), previewKey({ examples: [], states: [] }));
  });
});

describe('parseDefault', () => {
  test('reads quoted text, booleans and numbers; unknown is undefined', () => {
    assert.equal(parseDefault("'md'"), 'md');
    assert.equal(parseDefault('false'), false);
    assert.equal(parseDefault('3'), 3);
    assert.equal(parseDefault('-1.5'), -1.5);
    for (const t of ['undefined', '', undefined, 'someFn']) assert.equal(parseDefault(t), undefined, String(t));
  });
});

describe('propRows', () => {
  const defs = [
    { name: 'size', type: "'md' | 'sm'", default: "'md'", description: 'How big.' },
    { name: 'loading', type: 'boolean', default: 'false' },
    { name: 'label', type: 'string' },
    { name: 'children', type: 'ReactNode' },
    { name: 'onCheckedChange', type: '(checked: boolean) => void' },
    { name: 'icon', type: 'ReactElement' },
    { name: 'ref', type: 'Ref<HTMLButtonElement>' },
    { name: 'items', type: 'string[]' },
    { name: 'style', type: '{ color: string }' },
  ];
  const rows = propRows(defs, { ...propShapes(defs), extra: { kind: 'number' } });

  test('spec order first, extras after, with shape and fallback', () => {
    assert.deepEqual(rows.map((r) => r.name), [...defs.map((d) => d.name), 'extra']);
    assert.deepEqual(rows[0].shape, { kind: 'choice', options: ['md', 'sm'] });
    assert.equal(rows[0].fallback, 'md');
    assert.equal(rows[1].fallback, false);
    assert.equal(rows[0].description, 'How big.');
  });

  test('text, nodes, choices and switches are editable; functions, elements, refs and objects are not', () => {
    const editable = Object.fromEntries(rows.map((r) => [r.name, r.editable]));
    assert.deepEqual(editable, { size: true, loading: true, label: true, children: true, onCheckedChange: false, icon: false, ref: false, items: false, style: false, extra: true });
  });
});

describe('forceOptions and forceLayers', () => {
  const states = [
    { id: 'default', label: 'Default' },
    { id: 'hover', via: { pseudo: 'hover' } },
    { id: 'loading', label: 'Loading', via: { props: { loading: true } } },
    { id: 'kb', label: 'Keyboard', via: { focus: '.inner' } },
    { id: 'off', label: 'Off', via: { props: { disabled: true }, pseudo: 'hover' } },
  ];
  const options = forceOptions(states);

  test('the three generic ones first, then the states that add something', () => {
    assert.deepEqual(options.map((o) => o.id), ['hover', 'focus-visible', 'active', 'loading', 'kb', 'off']);
    assert.equal(options[0].generic, true);
    assert.deepEqual(options[3], { id: 'loading', label: 'Loading', props: { loading: true } });
    assert.equal(options[4].focus, '.inner');
  });

  test('a state that is only a pseudo-class other than the generic three is kept', () => {
    const own = forceOptions([{ id: 'default' }, { id: 'inside', label: 'Focus inside', via: { pseudo: 'focus-within' } }, { id: 'pressed', via: { pseudo: 'active' } }]);
    assert.deepEqual(own.map((o) => o.id), ['hover', 'focus-visible', 'active', 'inside']);
    assert.deepEqual(own[3], { id: 'inside', label: 'Focus inside', pseudo: 'focus-within' });
    assert.deepEqual(forceLayers(own, ['inside']), { props: {}, pseudo: ['focus-within'] });
  });

  test('forceLayers merges in option order', () => {
    assert.deepEqual(forceLayers(options, []), { props: {}, pseudo: [] });
    const out = forceLayers(options, ['off', 'hover', 'loading', 'kb']);
    assert.deepEqual(out, { props: { loading: true, disabled: true }, pseudo: ['hover', 'focus-visible'], focus: '.inner' });
  });
  test('a named focus alone forces focus-visible, so its chip shows something', () => {
    assert.deepEqual(forceLayers(options, ['kb']).pseudo, ['focus-visible']);
    assert.deepEqual(forceLayers(options, ['focus-visible', 'kb']).pseudo, ['focus-visible']);
  });
});

describe('Playground chips and handlers', () => {
  const states = [
    { id: 'default', via: {} },
    { id: 'checked', label: 'Checked', via: { props: { checked: true } } },
    { id: 'checked-hover', label: 'Checked, hover', via: { pseudo: 'hover', props: { checked: true } } },
    { id: 'loading-hover', label: 'Loading, hover', via: { pseudo: 'hover', props: { loading: true } } },
  ];
  test('a state that is another chip plus hover, focus or pressed is left out', () => {
    assert.deepEqual(forceOptions(states).map((o) => o.id), ['hover', 'focus-visible', 'active', 'checked', 'loading-hover']);
  });
  test('a change handler call is followed into its prop', () => {
    assert.deepEqual(followCall('onCheckedChange', [false], ['checked']), { prop: 'checked', value: false });
    assert.deepEqual(followCall('onOpenChange', [true], ['open']), { prop: 'open', value: true });
    assert.deepEqual(followCall('onChange', ['b'], ['value']), { prop: 'value', value: 'b' });
    assert.equal(followCall('onChange', [{ type: 'change', target: {} }], ['value']), null);
    assert.equal(followCall('onCheckedChange', [true], ['size']), null);
  });
});

describe('Playground listening', () => {
  const row = (name, type) => ({ name, type, shape: { kind: 'open' }, editable: false, fallback: undefined });
  test('only change handlers that are functions are listened to', () => {
    assert.deepEqual(handlerProps([row('onCheckedChange', '(checked: boolean) => void'), row('onChange', '(v: string) => void'), row('onRemove', '() => void'), row('onColorChange', '{ r: number }')]), ['onCheckedChange', 'onChange']);
  });
  test('arrays and objects are the same by what is in them', () => {
    assert.equal(sameValue([1, 2], [1, 2]), true);
    assert.equal(sameValue({ a: 1 }, { a: 2 }), false);
    assert.equal(sameValue(false, undefined), false);
  });
});
