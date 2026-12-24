import { resetRoot, TMP } from './setup.js';
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { buildSpec, buildDemo, findUsages } from '../server/port/spec.js';
import { readFolder } from '../server/rounds/context.js';
import { lintFiles, BREAKS, iconsReady } from '../server/checks/lint.js';
import { scanRepo } from '../server/scan/scan.js';

before(async () => {
  resetRoot();
  await iconsReady;
});

const BUTTON_TSX = `import type { ButtonHTMLAttributes, ReactNode } from 'react';
import "./Button.css";

const buttonVariants = { primary: 'ds-button--primary', secondary: 'ds-button--secondary', danger: 'ds-button--danger' } as const;
const buttonSizes = { sm: 'ds-button--sm', md: 'ds-button--md', lg: 'ds-button--lg' } as const;

export type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof buttonVariants;
  size?: keyof typeof buttonSizes;
  loading?: boolean;
  icon?: ReactNode;
};

export function Button({ variant = 'primary', size = 'md', loading = false, icon, className, children, ...rest }: Props) {
  return (
    <button data-part="root" className={['ds-button', buttonVariants[variant], buttonSizes[size], className].filter(Boolean).join(' ')} disabled={loading || rest.disabled} {...rest}>
      {icon}
      {children}
    </button>
  );
}
`;
const BUTTON_CSS = `.ds-button { display: inline-flex; }
.ds-button:hover { opacity: 0.9; }
.ds-button:focus-visible { outline: 2px solid; }
.ds-button:active { transform: scale(0.98); }
`;
const BUTTON_COMPONENT = {
  id: 'src/Button.tsx#Button',
  name: 'Button',
  role: 'component',
  props: [
    { name: 'variant', type: 'keyof typeof buttonVariants', optional: true, default: "'primary'" },
    { name: 'size', type: 'keyof typeof buttonSizes', optional: true, default: "'md'" },
    { name: 'loading', type: 'boolean', optional: true, default: 'false' },
    { name: 'icon', type: 'ReactNode', optional: true },
    { name: 'className', type: '', optional: true },
    { name: 'children', type: '', optional: true },
  ],
};

const CHECK_TSX = `import { useState, type ReactNode } from 'react';
import "./Checkbox.css";

export type ToggleSize = 'sm' | 'md';

export interface Props {
  value?: boolean;
  defaultValue?: boolean;
  onChange?: (value: boolean) => void;
  /** Shows the mixed state. A click still toggles value. */
  indeterminate?: boolean;
  label?: ReactNode;
  description?: ReactNode;
  size?: ToggleSize;
  disabled?: boolean;
}

/** A checkbox with its label and an optional description. */
export function Checkbox({ value, defaultValue = false, onChange, indeterminate = false, label, description, size = 'md', disabled }: Props) {
  const [inner, setInner] = useState(defaultValue);
  const checked = value ?? inner;
  return (
    <label className="ds-checkbox" data-part="root" data-size={size}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => { setInner(e.currentTarget.checked); onChange?.(e.currentTarget.checked); }} />
      {label != null && <span>{label}</span>}
      {description != null && <span>{description}</span>}
    </label>
  );
}
`;
const CHECK_COMPONENT = {
  id: 'src/Checkbox.tsx#Checkbox',
  name: 'Checkbox',
  role: 'component',
  props: [
    { name: 'value', type: 'boolean', optional: true },
    { name: 'defaultValue', type: 'boolean', optional: true, default: 'false' },
    { name: 'onChange', type: '(value: boolean) => void', optional: true },
    { name: 'indeterminate', type: 'boolean', optional: true, default: 'false' },
    { name: 'label', type: 'ReactNode', optional: true },
    { name: 'description', type: 'ReactNode', optional: true },
    { name: 'size', type: 'ToggleSize', optional: true, default: "'md'" },
    { name: 'disabled', type: '', optional: true },
    { name: 'ref', type: 'Ref<HTMLInputElement>', optional: true },
  ],
};

const importsOf = (code) => [...code.matchAll(/^import[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);

describe('buildSpec', () => {
  test('a variant map becomes one use case per value, default first, and a size stays a prop', () => {
    const spec = buildSpec({ name: 'Button', kind: 'component', component: BUTTON_COMPONENT, tsx: BUTTON_TSX, css: BUTTON_CSS });
    assert.deepEqual(spec.examples.filter((e) => e.kind === 'use').map((e) => e.props.variant), ['primary', 'secondary', 'danger']);
    assert.ok(spec.examples.filter((e) => e.kind === 'use').every((e) => e.when));
    assert.ok(spec.props.some((p) => p.name === 'size'));
    assert.equal('toggles' in spec, false);
    assert.equal(spec.props.find((p) => p.name === 'variant').type, "'primary' | 'secondary' | 'danger'");
    assert.ok(!spec.props.some((p) => p.name === 'className'));
    assert.ok(spec.props.some((p) => p.name === 'children'));
    assert.deepEqual(spec.states.map((s) => s.id), ['default', 'hover', 'focus', 'pressed', 'loading', 'disabled']);
    assert.deepEqual(spec.states.find((s) => s.id === 'pressed').via, { pseudo: 'active' });
    assert.ok(!/\u2014/.test(JSON.stringify(spec)));
  });

  test('boolean value and mixed become states, docs become descriptions, and text gets edge cases', () => {
    const spec = buildSpec({ name: 'Checkbox', kind: 'component', component: CHECK_COMPONENT, tsx: CHECK_TSX, css: '.ds-checkbox:hover { color: red; }' });
    assert.equal(spec.description, 'A checkbox with its label and an optional description.');
    assert.equal(spec.props.find((p) => p.name === 'indeterminate').description, 'Shows the mixed state.');
    assert.equal(spec.props.find((p) => p.name === 'size').type, "'sm' | 'md'");
    assert.equal(spec.props.find((p) => p.name === 'disabled').type, 'boolean');
    assert.ok(!spec.props.some((p) => p.name === 'ref' || p.name === 'children'));
    const states = Object.fromEntries(spec.states.map((s) => [s.id, s.via]));
    assert.deepEqual(states.checked, { props: { value: true } });
    assert.deepEqual(states.mixed, { props: { indeterminate: true } });
    assert.deepEqual(states.hover, { pseudo: 'hover' });
    assert.equal(states.focus, undefined);
    assert.deepEqual(spec.examples.map((e) => [e.id, e.kind]), [['basic', 'use'], ['long-label', 'edge'], ['no-label', 'edge']]);
    assert.ok(spec.examples.filter((e) => e.kind === 'edge').every((e) => e.note));
  });

  test('a tone typed by a Record key resolves to its values', () => {
    const tsx = `type Tone = StatusTone;
const ICON: Record<Tone, string> = { info: 'info', good: 'check', bad: 'x' };
export function Alert({ tone = 'info', title, children }: { tone?: Tone; title?: string; children?: React.ReactNode }) {
  return <div data-tone={tone} data-icon={ICON[tone]}><b>{title}</b>{children}</div>;
}`;
    const spec = buildSpec({ name: 'Alert', component: { props: [{ name: 'tone', type: 'Tone', optional: true, default: "'info'" }, { name: 'title', type: 'string', optional: true }] }, tsx });
    assert.deepEqual(spec.examples.filter((e) => e.kind === 'use').map((e) => e.id), ['info', 'good', 'bad']);
    assert.ok(spec.props.some((p) => p.name === 'children'));
    assert.equal(spec.examples.find((e) => e.kind === 'edge').props.title.length > 40, true);
  });

  test('real literal props from usages become the example text', () => {
    const usages = [
      { file: 'a.tsx', props: { variant: 'danger' }, children: 'Delete project' },
      { file: 'b.tsx', props: { variant: 'primary' }, children: 'Publish' },
      { file: 'c.tsx', props: { variant: 'primary' }, children: 'Publish' },
    ];
    const spec = buildSpec({ name: 'Button', component: BUTTON_COMPONENT, tsx: BUTTON_TSX, css: BUTTON_CSS, usages });
    assert.equal(spec.examples.find((e) => e.id === 'danger').props.children, 'Delete project');
    const demo = buildDemo({ name: 'Button', spec, tsx: BUTTON_TSX });
    assert.match(demo, /props\.children \?\? "Publish"/);
  });

  test('a shell lists its slots', () => {
    const tsx = `export type Props = { current?: 'home' | 'settings'; title?: string; children?: React.ReactNode };
export function AppShell({ current = 'home', title, children }: Props) { return <div data-current={current}><h1>{title}</h1><main>{children}</main></div>; }`;
    const spec = buildSpec({ name: 'AppShell', kind: 'shell', component: { props: [{ name: 'current', type: "'home' | 'settings'", optional: true, default: "'home'" }, { name: 'title', type: 'string', optional: true }, { name: 'children', type: 'ReactNode', optional: true }] }, tsx });
    assert.deepEqual(spec.slots.map((s) => s.prop), ['current', 'title']);
    assert.deepEqual(spec.slots[0].options, ['home', 'settings']);
    const demo = buildDemo({ name: 'AppShell', kind: 'shell', spec, tsx });
    assert.match(demo, /\{props\.children\}/);
  });
});

describe('buildDemo', () => {
  test('seeds controlled state from props, passes the callback on, and imports only react and the component', () => {
    const spec = buildSpec({ name: 'Checkbox', component: CHECK_COMPONENT, tsx: CHECK_TSX });
    const demo = buildDemo({ name: 'Checkbox', spec, tsx: CHECK_TSX });
    assert.deepEqual(importsOf(demo), ['react', './Checkbox']);
    assert.match(demo, /import \{ Checkbox, type Props \} from '\.\/Checkbox';/);
    assert.match(demo, /useState\(props\.value \?\? props\.defaultValue \?\? false\)/);
    assert.match(demo, /props\.onChange\?\.\(\.\.\.args\)/);
    assert.match(demo, /\{\.\.\.\(props as Props\)\}/);
    assert.match(demo, /label="Email me about new replies"/);
    assert.match(demo, /^export default function Demo\(props: Partial<Props>\)/m);
  });

  test('falls back to ComponentProps when the module exports no Props, and fills required lists', () => {
    const tsx = `interface TabItem { id: string; label: string }
export function Tabs({ items, value, onChange }: { items: TabItem[]; value?: string; onChange?: (id: string) => void }) {
  return <div>{items.map((i) => <button key={i.id} aria-pressed={i.id === value} onClick={() => onChange?.(i.id)}>{i.label}</button>)}</div>;
}`;
    const spec = buildSpec({ name: 'Tabs', component: { props: [{ name: 'items', type: 'TabItem[]', optional: false }, { name: 'value', type: 'string', optional: true }, { name: 'onChange', type: '(id: string) => void', optional: true }] }, tsx });
    const demo = buildDemo({ name: 'Tabs', spec, tsx });
    assert.deepEqual(importsOf(demo), ['react', 'react', './Tabs']);
    assert.match(demo, /type Props = ComponentProps<typeof Tabs>;/);
    assert.match(demo, /\{ id: 'overview', label: 'Overview' \}/);
    assert.match(demo, /useState\(props\.value \?\? "overview"\)/);
  });

  test('the assembled reply parses and lints with no breaking findings', () => {
    for (const [name, component, tsx, css] of [
      ['Button', BUTTON_COMPONENT, BUTTON_TSX, BUTTON_CSS],
      ['Checkbox', CHECK_COMPONENT, CHECK_TSX, '.ds-checkbox { display: inline-flex; }\n'],
    ]) {
      const spec = buildSpec({ name, component, tsx, css });
      const demo = buildDemo({ name, spec, tsx });
      const r = readFolder({ [`${name}.tsx`]: tsx, [`${name}.css`]: css, [`${name}.demo.tsx`]: demo }, JSON.stringify(spec, null, 2), name);
      assert.equal(r.files[`${name}.demo.tsx`], demo.trim() + '\n');
      assert.deepEqual(r.spec.examples.map((e) => e.id), spec.examples.map((e) => e.id));
      const found = lintFiles(r.files, { kind: 'component', name });
      assert.deepEqual(found.filter((w) => BREAKS.has(w.rule) || w.file.endsWith('.demo.tsx')), []);
    }
  });
});

describe('sample data from galleries and stories', () => {
  const REPO = path.join(TMP, 'gallery-repo');
  const files = {
    'package.json': JSON.stringify({ name: 'g', dependencies: { react: '^19.0.0' } }),
    'src/components/Pill.jsx': "export function Pill({ destination, title }) {\n  if (!destination) return null;\n  return <span title={title}>{destination.name}</span>;\n}\n",
    'src/components/Facts.jsx': "export function Facts({ items = [], dense = false }) {\n  return <dl>{items.map((i) => <div key={i.label}><dt>{i.label}</dt><dd>{i.value}</dd></div>)}</dl>;\n}\n",
    'src/components/Tag.jsx': "export function Tag({ code, tone, hidden }) {\n  if (hidden) return null;\n  return <b data-tone={tone}>{code}</b>;\n}\n",
    'src/docs/Theme.jsx': "import { Pill } from 'some-ui-kit';\nexport function Theme() {\n  return <Pill destination={{ name: 'Not ours', type: 'x', extra: 1, more: 2, most: 3 }} count={10n} />;\n}\n",
    'src/App.jsx': "import { Pill } from './components/Pill.jsx';\nimport { Facts } from './components/Facts.jsx';\nimport { Tag } from './components/Tag.jsx';\nexport function App({ run }) {\n  return <main><Pill destination={run.destination} title=\"Where files go\" /><Facts items={run.facts} dense /><Tag code={run.code} /></main>;\n}\n",
    'src/dev/Gallery.jsx': "import { Pill } from '../components/Pill.jsx';\nimport { Facts } from '../components/Facts.jsx';\nconst ITEMS = [\n  { label: 'For', value: <b>Bloomingdale's</b>, onPick: () => {} },\n  { label: 'Finished', value: <><b>9:44</b><i>in 2 minutes</i></> },\n];\nexport function Gallery() {\n  return <><Pill destination={{ name: 'Nordstrom SFTP', type: 'sftp' }} /><Facts items={ITEMS} /></>;\n}\n",
    'src/components/Tag.stories.jsx': "import { Tag } from './Tag.jsx';\nexport default { component: Tag, args: { tone: 'info' } };\nexport const Basic = { args: { code: 'ULEU' } };\nexport const Hidden = { args: { code: 'FA27', hidden: true } };\n",
  };
  before(() => {
    for (const [f, t] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(REPO, f)), { recursive: true });
      fs.writeFileSync(path.join(REPO, f), t);
    }
  });
  const demoOf = (scan, name) => {
    const c = scan.components.find((x) => x.name === name);
    const tsx = fs.readFileSync(path.join(REPO, c.file), 'utf8');
    const spec = buildSpec({ name, kind: 'component', component: c, tsx, usages: findUsages(REPO, scan, c.id) });
    return buildDemo({ name, spec, tsx });
  };

  test('lists gallery and story files in the scan', () => {
    const scan = scanRepo(REPO);
    assert.deepEqual([...scan.galleries].sort(), ['src/components/Tag.stories.jsx', 'src/dev/Gallery.jsx', 'src/docs/Theme.jsx']);
  });

  test('a literal object in a gallery becomes the demo data a prop the app fills from a variable', () => {
    const demo = demoOf(scanRepo(REPO), 'Pill');
    assert.match(demo, /const DESTINATION = \{ name: 'Nordstrom SFTP', type: 'sftp' \};/);
    assert.match(demo, /destination=\{DESTINATION\}/);
  });

  test('a local constant is followed, a JSX value keeps its text and a function is left out', () => {
    const demo = demoOf(scanRepo(REPO), 'Facts');
    assert.match(demo, /\{ label: 'For', value: 'Bloomingdale\\'s' \}/);
    assert.match(demo, /\{ label: 'Finished', value: '9:44 in 2 minutes' \}/);
    assert.doesNotMatch(demo, /onPick/);
  });

  test('a same-named component from a package is not a sample of the repository one', () => {
    const scan = scanRepo(REPO);
    const c = scan.components.find((x) => x.name === 'Pill');
    assert.ok(!findUsages(REPO, scan, c.id).some((u) => u.file === 'src/docs/Theme.jsx'));
    assert.doesNotMatch(demoOf(scan, 'Pill'), /Not ours/);
  });

  test('takes one use as a whole and leaves out true and false flags', () => {
    const demo = demoOf(scanRepo(REPO), 'Tag');
    assert.doesNotMatch(demo, /hidden/);
    assert.ok(/code="ULEU"/.test(demo) !== /code="FA27"/.test(demo), 'the values come from one story');
  });

  test('Storybook args, the default ones merged under each story', () => {
    const scan = scanRepo(REPO);
    const c = scan.components.find((x) => x.name === 'Tag');
    assert.ok(findUsages(REPO, scan, c.id).some((u) => u.gallery && u.samples?.code === 'ULEU' && u.samples?.tone === 'info'));
    assert.match(demoOf(scan, 'Tag'), /code="ULEU"/);
  });
});

describe('findUsages', () => {
  const REPO = path.resolve(import.meta.dirname, 'fixtures/tw-app');

  test('finds JSX call sites in the files that use the component, with literal props and text', () => {
    const scan = scanRepo(REPO);
    const got = findUsages(REPO, scan, 'src/components/ui/Button.tsx#Button');
    assert.deepEqual(got, [
      { file: 'src/components/ui/Card.tsx', props: { variant: 'secondary', size: 'sm', className: 'mt-4' }, children: 'Open task' },
      { file: 'src/pages/Settings.tsx', props: { type: 'submit' }, children: 'Save' },
    ]);
    assert.equal(findUsages(REPO, scan, 'src/components/ui/Button.tsx#Button'), got);
    assert.deepEqual(findUsages(REPO, scan, 'src/components/profile/Avatar.tsx#Avatar'), [{ file: 'src/layouts/AppLayout.tsx', props: { name: 'Rae Okafor' } }]);
    assert.equal(findUsages(REPO, scan, 'src/components/ui/Button.tsx#Button', 1).length, 1);
    assert.deepEqual(findUsages(REPO, scan, 'nope#Nope'), []);
  });

  test('finds a default export through its import name', () => {
    const scan = scanRepo(REPO);
    const got = findUsages(REPO, scan, 'src/components/ui/Badge.tsx#default');
    assert.equal(got.length, 1);
    assert.equal(got[0].file, 'src/components/ui/Card.tsx');
  });
});

describe('demo values for required props', () => {
  const demoFor = (name, props, tsx, extra = {}) => {
    const spec = buildSpec({ name, component: { props }, tsx });
    const missing = [];
    const demo = buildDemo({ name, spec, tsx, missing, ...extra });
    return { spec, demo, missing };
  };

  test('follows an element type into the module it is imported from', () => {
    const repo = path.join(TMP, 'menu-repo');
    fs.mkdirSync(path.join(repo, 'src/overlays'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'src/overlays/Menu.tsx'), `export interface MenuItem { id: string; label: string; danger?: boolean; onSelect: () => void }\nexport type MenuEntry = MenuItem | '-';\n`);
    const tsx = `import type { MenuEntry } from '@ds/Menu/Menu';
export type Props = { name: string; items: MenuEntry[] };
export function NavUser({ name, items }: Props) { return <div>{name}{items.map((i) => (i === '-' ? <hr /> : <button key={i.id} onClick={i.onSelect}>{i.label}</button>))}</div>; }`;
    const source = { path: 'src/shell/nav.tsx', role: 'component', text: `import { type MenuEntry } from '../overlays/Menu';\nexport function NavUser({ name, items }: { name: string; items: MenuEntry[] }) { return null; }\n` };
    const props = [{ name: 'name', type: 'string', optional: false }, { name: 'items', type: 'MenuEntry[]', optional: false }];
    const got = demoFor('NavUser', props, tsx, { sources: [source], repo });
    assert.deepEqual(got.missing, []);
    assert.match(got.demo, /\{ id: 'profile', label: 'Profile', onSelect: \(\) => \{\} \}/);
    assert.match(got.demo, /items=\{ITEMS\}/);
    const alone = demoFor('NavUser', props, tsx);
    assert.deepEqual(alone.missing, [{ name: 'items', type: 'MenuEntry[]' }]);
    assert.doesNotMatch(alone.demo, /items=/);
  });

  test('builds a single required object with its nested list', () => {
    const tsx = `export interface NavItem { id: string; label: string; href?: string; children?: NavItem[]; onSelect?: () => void }
export interface NavSection { id: string; label?: string; items: NavItem[]; pin?: 'bottom' }
export type Props = { section: NavSection };
export function NavSectionView({ section }: Props) { return <nav>{section.items.map((i) => <a key={i.id}>{i.label}</a>)}</nav>; }`;
    const got = demoFor('NavSectionView', [{ name: 'section', type: 'NavSection', optional: false }], tsx);
    assert.deepEqual(got.missing, []);
    assert.match(got.demo, /const SECTION = \{/);
    assert.match(got.demo, /id: 'workspace',/);
    assert.match(got.demo, /\{ id: 'overview', label: 'Overview', href: '#' \}/);
    assert.match(got.demo, /section=\{SECTION\}/);
    assert.doesNotMatch(got.demo, /children:|pin:/);
  });

  test('gives a required number a sensible value and a date a fixed recent date', () => {
    const number = demoFor('AnimatedNumber', [{ name: 'value', type: 'number', optional: false }], `export type Props = { value: number };\nexport function AnimatedNumber({ value }: Props) { return <span>{value.toFixed(0)}</span>; }`);
    assert.match(number.demo, /value=\{1280\}/);
    const date = demoFor('RelativeTime', [{ name: 'value', type: 'Date | string | number', optional: false }], `export type Props = { value: Date | string | number };\nexport function RelativeTime({ value }: Props) { return <time>{new Date(value).toISOString()}</time>; }`);
    assert.match(date.demo, /value=\{new Date\('2026-12-15T09:30:00\.000Z'\)\}/);
    assert.deepEqual([...number.missing, ...date.missing], []);
  });

  test('takes text for a component whose props inherit an element that renders its children', () => {
    const tsx = `import type { ComponentPropsWithRef } from 'react';
export interface EyebrowProps extends ComponentPropsWithRef<'span'> { tone?: 'accent' | 'muted' }
export type Props = EyebrowProps;
export function Eyebrow({ tone = 'accent', className, ...rest }: EyebrowProps) { return <span {...rest} className={className} data-tone={tone} />; }`;
    const got = demoFor('Eyebrow', [{ name: 'tone', type: "'accent' | 'muted'", optional: true, default: "'accent'" }, { name: 'className', type: '', optional: true }], tsx);
    assert.ok(got.spec.props.some((p) => p.name === 'children'));
    assert.match(got.demo, /\{props\.children \?\? "[^"]+"\}/);
    const input = demoFor('Search', [], `import type { ComponentProps } from 'react';\nexport type Props = ComponentProps<'input'>;\nexport function Search(props: Props) { return <input {...props} />; }`);
    assert.ok(!input.spec.props.some((p) => p.name === 'children'));
  });

  test('builds a few rows for a compound component', () => {
    const tsx = `import type { ComponentPropsWithRef, ReactNode } from 'react';
export interface AccordionProps extends ComponentPropsWithRef<'div'> { variant?: 'plain' | 'bordered' }
export type Props = AccordionProps;
export function Accordion({ variant = 'bordered', children, ...rest }: AccordionProps) { return <div {...rest} data-variant={variant}>{children}</div>; }
export interface AccordionItemProps extends Omit<ComponentPropsWithRef<'details'>, 'title'> { value: string; title: ReactNode; meta?: ReactNode }
function AccordionItem({ value, title, children }: AccordionItemProps) { return <details data-value={value}><summary>{title}</summary>{children}</details>; }
Accordion.Item = AccordionItem;`;
    const got = demoFor('Accordion', [{ name: 'variant', type: "'plain' | 'bordered'", optional: true, default: "'bordered'" }, { name: 'children', type: '', optional: true }], tsx);
    assert.deepEqual(got.missing, []);
    assert.match(got.demo, /<Accordion\.Item value="overview" title="Overview">Everything about overview in one place\.<\/Accordion\.Item>/);
    assert.equal(got.demo.match(/<Accordion\.Item /g).length, 3);
    assert.ok(!got.spec.examples.some((e) => 'children' in e.props));
  });

  test('lists each required prop it cannot fill', () => {
    const tsx = `export type Props = { model: WorkspaceModel; render: (x: number) => string; label: string };
export function Panel({ model, render, label }: Props) { return <div title={label}>{render(model.size)}</div>; }`;
    const got = demoFor('Panel', [{ name: 'model', type: 'WorkspaceModel', optional: false }, { name: 'render', type: '(x: number) => string', optional: false }, { name: 'label', type: 'string', optional: false }], tsx);
    assert.deepEqual(got.missing, [{ name: 'model', type: 'WorkspaceModel' }]);
    assert.match(got.demo, /render=\{\(\) => \('Design'\)\}/);
  });
});

describe('demo values for library, nullable, recursive and generic types', () => {
  const demoFor = (name, props, tsx) => {
    const spec = buildSpec({ name, component: { props }, tsx });
    const missing = [];
    const demo = buildDemo({ name, spec, tsx, missing });
    return { demo, missing };
  };

  test('fills handlers, style, element and icon component types from libraries', () => {
    const tsx = `import type { MouseEventHandler, Dispatch, SetStateAction, CSSProperties, ElementType, ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';
export type Props = { onPick: MouseEventHandler<HTMLButtonElement>; setOpen: Dispatch<SetStateAction<boolean>>; look: CSSProperties; as: ElementType; glyph: LucideIcon; Empty: ComponentType<{ size?: number }> };
export function Tile({ onPick, setOpen, look, glyph: Glyph, Empty }: Props) { return <button onClick={onPick} style={look}><Glyph /><Empty /></button>; }`;
    const props = [
      { name: 'onPick', type: 'React.MouseEventHandler<HTMLButtonElement>', optional: false },
      { name: 'setOpen', type: 'Dispatch<SetStateAction<boolean>>', optional: false },
      { name: 'look', type: 'CSSProperties', optional: false },
      { name: 'tag', type: 'ElementType', optional: false },
      { name: 'glyph', type: 'LucideIcon', optional: false },
      { name: 'Empty', type: 'ComponentType<{ size?: number }>', optional: false },
    ];
    const got = demoFor('Tile', props, tsx);
    assert.deepEqual(got.missing, []);
    assert.match(got.demo, /onPick=\{\(\) => \{\}\}/);
    assert.match(got.demo, /setOpen=\{\(\) => \{\}\}/);
    assert.match(got.demo, /glyph=\{Star\}/);
    assert.match(got.demo, /Empty=\{Star\}/);
    assert.match(got.demo, /tag="span"/);
    assert.match(got.demo, /const LOOK = \{\};/);
    assert.match(got.demo, /^import \{ Star \} from 'lucide-react';$/m);
  });

  test('fills icon types from other icon packages with a lucide icon', () => {
    const cases = [
      [`import type { IconType } from 'react-icons';`, 'IconType'],
      [`import type { TablerIcon } from '@tabler/icons-react';`, 'TablerIcon'],
      [`import type { Icon } from '@tabler/icons-react';`, 'Icon'],
      [`import type { Icon as PhosphorIcon } from '@phosphor-icons/react';`, 'PhosphorIcon'],
      [`import { HomeIcon } from '@heroicons/react/24/outline';`, 'typeof HomeIcon'],
      [`import { FaBeer } from 'react-icons/fa';`, 'typeof FaBeer'],
      [`import type { ComponentType } from 'react';\ntype IconProps = { size?: number };`, 'React.ComponentType<IconProps>'],
      [`type IconType = any;`, 'IconType'],
    ];
    for (const [head, type] of cases) {
      const tsx = `${head}\nexport type Props = { icon: ${type}; label: string };\nexport function NavItem({ icon: I, label }: Props) { return <a><I />{label}</a>; }`;
      const got = demoFor('NavItem', [{ name: 'icon', type, optional: false }, { name: 'label', type: 'string', optional: false }], tsx);
      assert.deepEqual(got.missing, [], type);
      assert.match(got.demo, /icon=\{Star\}/, type);
      assert.match(got.demo, /^import \{ Star \} from 'lucide-react';$/m, type);
    }
    const plain = demoFor('Card', [{ name: 'as', type: 'typeof Button', optional: false }], `import { Button } from './Button';\nexport type Props = { as: typeof Button };\nexport function Card({ as: B }: Props) { return <B />; }`);
    assert.doesNotMatch(plain.demo, /lucide-react/);
  });

  test('gives null to a required value that can be null and has nothing else to sample', () => {
    const got = demoFor('Dock', [{ name: 'dock', type: 'HTMLElement | null', optional: false }], `export type Props = { dock: HTMLElement | null };\nexport function Dock({ dock }: Props) { return <div>{dock ? 'in' : 'out'}</div>; }`);
    assert.deepEqual(got.missing, []);
    assert.match(got.demo, /dock=\{null\}/);
  });

  test('stops a recursive type with an empty list', () => {
    const tsx = `export type NavItem = { label: string; href: string; children: NavItem[] };
export type Props = { items: NavItem[] };
export function Tree({ items }: Props) { return <ul>{items.map((i) => <li key={i.label}>{i.label}</li>)}</ul>; }`;
    const got = demoFor('Tree', [{ name: 'items', type: 'NavItem[]', optional: false }], tsx);
    assert.deepEqual(got.missing, []);
    assert.match(got.demo, /\{ label: 'Overview', href: '#', children: \[\] \}/);
  });

  test('seeds a controlled object from its type and flags a required controlled value it cannot fill', () => {
    const tsx = `export type Option = { id: string; label: string };
export type Props = { value: Option | null; onChange: (next: Option | null) => void };
export function Picker({ value, onChange }: Props) { return <button onClick={() => onChange(null)}>{value?.label}</button>; }`;
    const got = demoFor('Picker', [{ name: 'value', type: 'Option | null', optional: false }, { name: 'onChange', type: '(next: Option | null) => void', optional: false }], tsx);
    assert.deepEqual(got.missing, []);
    assert.match(got.demo, /const VALUE = \{ id: 'design', label: 'Design' \};/);
    assert.match(got.demo, /useState\(props\.value \?\? VALUE\)/);
    const gap = demoFor('Picker', [{ name: 'value', type: 'Store', optional: false }, { name: 'onChange', type: '(next: Store) => void', optional: false }], `export type Props = { value: Store; onChange: (next: Store) => void };\nexport function Picker({ value }: Props) { return <b>{value.name}</b>; }`);
    assert.deepEqual(gap.missing, [{ name: 'value', type: 'Store' }]);
  });

  test('reads a method signature as a function', () => {
    const got = demoFor('Row', [{ name: 'onSelect', type: '(id: string): void', optional: false }], `export type Props = { onSelect(id: string): void };\nexport function Row({ onSelect }: Props) { return <button onClick={() => onSelect('a')}>Pick</button>; }`);
    assert.deepEqual(got.missing, []);
    assert.match(got.demo, /onSelect=\{\(\) => \{\}\}/);
  });

  test('a type of its own named like a built-in wins over the built-in', () => {
    const tsx = `export type Pick = { id: string; label: string; score: number };
export type Props = { picks: Pick[] };
export function Picks({ picks }: Props) { return <ol>{picks.map((p) => <li key={p.id}>{p.label}</li>)}</ol>; }`;
    const got = demoFor('Picks', [{ name: 'picks', type: 'Pick[]', optional: false }], tsx);
    assert.deepEqual(got.missing, []);
    assert.match(got.demo, /\{ id: 'design', label: 'Design', score: 12 \}/);
  });

  test('fills a list of an unbound generic with text rows', () => {
    const tsx = `export type Column<T> = { key: string; title: string; render?: (row: T) => string };
export type Props<T> = { rows: T[]; columns: Column<T>[] };
export function Table<T>({ rows, columns }: Props<T>) { return <table>{rows.length}{columns.length}</table>; }`;
    const got = demoFor('Table', [{ name: 'rows', type: 'T[]', optional: false }, { name: 'columns', type: 'Column<T>[]', optional: false }], tsx);
    assert.deepEqual(got.missing, []);
    assert.match(got.demo, /rows=\{ROWS\}/);
    assert.match(got.demo, /\{ key: 'overview', title: 'Overview' \}/);
    assert.match(got.demo, /'Overview',/);
  });
});

test('the long and empty text examples go to a prop shown as text, not one that only labels the element', () => {
  const labels = (name, tsx, props) => buildSpec({ name, tsx, component: { props } }).examples.map((e) => e.label);
  const label = { name: 'label', type: 'string', optional: true };
  const icon = "export function Icon({ name, label }: { name: string; label?: string }) {\n  const a11y = label ? ({ role: 'img', 'aria-label': label } as const) : ({ 'aria-hidden': true } as const);\n  return <svg {...a11y}><use href={name} /></svg>;\n}\n";
  assert.deepEqual(labels('Icon', icon, [{ name: 'name', type: 'string', optional: false }, label]), ['Basic']);
  const tip = 'export const Tip = memo(function Tip({ title }: { title?: string }) {\n  return <span title={title} aria-label={title} />;\n});\n';
  assert.deepEqual(labels('Tip', tip, [{ name: 'title', type: 'string', optional: true }]), ['Basic']);
  const area = "export function ScrollArea({ label, children }: { label?: string; children?: React.ReactNode }) {\n  return <div role={label ? 'region' : undefined} aria-label={label}>{children}</div>;\n}\n";
  assert.deepEqual(labels('ScrollArea', area, [label, { name: 'children', type: 'ReactNode', optional: true }]), ['Basic', 'Long text', 'No text'], 'the text it shows is its children');
  const field = 'export function Field({ label }: { label?: string }) {\n  return <div><span>{label}</span><input aria-label={label} /></div>;\n}\n';
  assert.deepEqual(labels('Field', field, [label]), ['Basic', 'Long label', 'No label']);
  const chip = 'export function Chip(props: { label?: string }) {\n  const text = props.label;\n  return <button title={text}><Inner caption={text} /></button>;\n}\n';
  assert.deepEqual(labels('Chip', chip, [label]), ['Basic', 'Long label', 'No label'], 'handed on to another component, through a variable');
  const handler = 'export function Handler({ label }: { label?: string }) {\n  const go = () => { console.log(label); };\n  return <Button onClick={go} onFocus={() => track(label)} />;\n}\n';
  assert.deepEqual(labels('Handler', handler, [label]), ['Basic'], 'only read in event handlers');
  const rest = 'export function Rest({ size, ...rest }: { size?: string; label?: string }) {\n  return <Inner size={size} {...rest} />;\n}\n';
  assert.deepEqual(labels('Rest', rest, [label]), ['Basic', 'Long label', 'No label'], 'spread on to another component');
  const restDom = 'export function RestDom({ size, ...rest }: { size?: string; label?: string }) {\n  return <div className={size} {...rest} />;\n}\n';
  assert.deepEqual(labels('RestDom', restDom, [label]), ['Basic'], 'spread on to an element');
  const short = 'export function Short({ title }: { title?: string }) {\n  const a = { title };\n  return <span {...a} />;\n}\n';
  assert.deepEqual(labels('Short', short, [{ name: 'title', type: 'string', optional: true }]), ['Basic'], 'a shorthand title key');
});
