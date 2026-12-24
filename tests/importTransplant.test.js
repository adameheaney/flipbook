import fs from 'node:fs';
import path from 'node:path';
import { put, ROOT } from './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { stripTypeScriptTypes } from 'node:module';
import { parseSync } from 'oxc-parser';
import { transplant } from '../server/port/transplant.js';
import { readFolder } from '../server/rounds/context.js';
import { lintFiles, disallowedImports, BREAKS } from '../server/checks/lint.js';

const file = (path, text, role = 'helper') => ({ path, text, role });
const run = (files, opts, extra = {}) => transplant({ id: opts.component?.id, name: opts.name, files, compiledCss: '', uses: [], ...extra }, opts);
const parses = (name, tsx) => !parseSync(`${name}.tsx`, tsx).errors.some((e) => e.severity === 'Error');
const blocking = (r) => r.flags.filter((f) => f.blocks).map((f) => f.rule);

function accepted(r, name) {
  const parsed = readFolder(r.files, JSON.stringify(r.spec), name);
  const tsx = parsed.files[`${name}.tsx`];
  assert.ok(parses(name, tsx), 'the port parses');
  assert.deepEqual([...disallowedImports(tsx)], []);
  assert.deepEqual(lintFiles(parsed.files, { kind: 'component', name }).filter((w) => BREAKS.has(w.rule) && w.rule !== 'unknown-component'), []);
  assert.match(tsx, new RegExp(`export (function|const) ${name}\\b`));
  assert.match(tsx, /export (type|interface) Props\b/);
  return tsx;
}

const CHECKBOX = `import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cx, useControllable, type ToggleSize } from './useControllable';
import { describeProps } from './describe';
import './check.css';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'value' | 'onChange'> {
  value?: boolean;
  defaultValue?: boolean;
  onChange?: (value: boolean) => void;
  /** Shows the mixed state. */
  indeterminate?: boolean;
  label?: ReactNode;
  size?: ToggleSize;
}

export function Checkbox({ value, defaultValue = false, onChange, indeterminate = false, label, size = 'md', className, ...rest }: CheckboxProps) {
  const [checked, setChecked] = useControllable(value, defaultValue, onChange);
  const inner = useRef<HTMLInputElement | null>(null);
  // The browser clears indeterminate on click.
  useEffect(() => {
    if (inner.current) inner.current.indeterminate = indeterminate;
  });
  const d = describeProps(useId(), label != null, rest);
  return (
    <label className={cx('k-check', className)} data-size={size}>
      {/* the box */}
      <input {...rest} ref={inner} type="checkbox" className="k-check__input" checked={checked} {...d.input} onChange={(e) => setChecked(e.currentTarget.checked)} />
      {label != null ? <span id={d.labelId} className="k-check__label">{label}</span> : null}
    </label>
  );
}
`;
const CONTROLLABLE = `import { useCallback, useState } from 'react';

/** Controlled when value is defined. */
export function useControllable<T>(value: T | undefined, defaultValue: T, onChange?: (next: T) => void) {
  const [inner, setInner] = useState<T>(defaultValue);
  const controlled = value !== undefined;
  const set = useCallback((next: T) => {
    if (!controlled) setInner(next);
    onChange?.(next);
  }, [controlled, onChange]);
  return [controlled ? value : inner, set] as const;
}

export const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

export type ToggleSize = 'sm' | 'md';
`;
const DESCRIBE = `export function describeProps(base: string, hasLabel: boolean, own: { 'aria-labelledby'?: string }) {
  const labelId = \`\${base}-l\`;
  return { labelId, input: { 'aria-labelledby': hasLabel ? labelId : own['aria-labelledby'] } };
}
`;

describe('transplant', () => {
  test('merges a component and its helpers into one module Flipbook accepts', () => {
    const component = { id: 'ui/toggles/Checkbox.tsx#Checkbox', name: 'Checkbox', props: [], uses: [] };
    const r = run(
      [file('ui/toggles/Checkbox.tsx', CHECKBOX, 'component'), file('ui/toggles/useControllable.ts', CONTROLLABLE), file('ui/toggles/describe.ts', DESCRIBE), file('ui/toggles/check.css', '.k-check { display: inline-flex; }', 'style')],
      { name: 'Checkbox', component },
    );
    const tsx = accepted(r, 'Checkbox');
    assert.deepEqual(blocking(r), []);
    assert.doesNotMatch(tsx, /from '\.\/(useControllable|describe)'/);
    assert.match(tsx, /^import \{ useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode, useCallback, useState \} from 'react';$/m);
    assert.doesNotMatch(tsx, /\.css'/);
    assert.match(tsx, /^function useControllable<T>/m);
    assert.match(tsx, /^const cx = /m);
    assert.match(tsx, /^export type ToggleSize/m);
    assert.match(tsx, /^export type Props = CheckboxProps;$/m);
    assert.match(tsx, /<label data-part="checkbox" className=\{cx\('k-check', className\)\}/);
    assert.doesNotMatch(tsx, /\/\/|\/\*|\{\s*\}/);
    assert.ok(tsx.indexOf('function useControllable') < tsx.indexOf('export function Checkbox'));
  });

  test('turns a default export into the named export and lifts inline props into Props', () => {
    const r = run(
      [
        file('src/Badge.tsx', `import { cn } from '@/lib/utils';\nimport { tones } from './tones';\n\ntype Tone = keyof typeof tones;\n\nexport default function Badge({ tone = 'neutral', children }: { tone?: Tone; children?: React.ReactNode }) {\n  return <span className={cn('px-2', tones[tone])}>{children}</span>;\n}\n`, 'component'),
        file('src/lib/utils.ts', `import { clsx, type ClassValue } from 'clsx';\nimport { twMerge } from 'tailwind-merge';\n\nexport function cn(...inputs: ClassValue[]) {\n  return twMerge(clsx(inputs));\n}\n`),
        file('src/tones.ts', `export const tones = { neutral: 'bg-gray-100', danger: 'bg-red-100' } as const;\n`),
      ],
      { name: 'Badge', component: { id: 'src/Badge.tsx#default', name: 'Badge', uses: [] } },
      { compiledCss: '.px-2 { padding-inline: 8px; }' },
    );
    const tsx = accepted(r, 'Badge');
    assert.deepEqual(blocking(r), []);
    assert.match(tsx, /^export function Badge\(\{ tone = 'neutral', children \}: Props\)/m);
    assert.match(tsx, /^export type Props = \{ tone\?: Tone; children\?: React\.ReactNode \};$/m);
    assert.match(tsx, /^function clsx\(/m);
    assert.match(tsx, /^const twMerge = \(\.\.\.args: any\[\]\): string => clsx\(\.\.\.args\);$/m);
    assert.match(tsx, /^type ClassValue = any;$/m);
    assert.match(tsx, /^const tones = /m);
    assert.doesNotMatch(tsx, /export default/);
  });

  test('imports the components it renders from the design system by their Flipbook names', () => {
    const component = {
      id: 'ui/review/BeforeAfter.tsx#BeforeAfter',
      name: 'BeforeAfter',
      uses: ['icons/src/Icon.tsx#Icon', 'ui/review/shared.tsx#Heading', 'ui/display/Spinner.tsx#Spinner', 'ui/review/BeforeAfter.tsx#Confirm'],
    };
    const r = run(
      [file('ui/review/BeforeAfter.tsx', `import { Icon, type IconName } from '@kiln/icons';\nimport { Heading, type HeadingLevel } from './shared';\nimport { Spinner } from '../display/Spinner';\n\nexport function BeforeAfter({ icon, level }: { icon: IconName; level?: HeadingLevel }) {\n  return (\n    <section>\n      <Heading level={level}>Changes</Heading>\n      <Icon name={icon} />\n      <Spinner />\n      <Confirm />\n    </section>\n  );\n}\n`, 'component')],
      { name: 'BeforeAfter', component, flipbookNames: { 'ui/review/shared.tsx#Heading': 'ReviewHeading' } },
      { uses: [{ name: 'Icon', flipbook: 'Icon' }, { name: 'ReviewHeading', flipbook: 'ReviewHeading' }, { name: 'Spinner', flipbook: 'Spinner' }, { name: 'Confirm', flipbook: 'Confirm' }] },
    );
    const tsx = accepted(r, 'BeforeAfter');
    assert.deepEqual(blocking(r), []);
    assert.match(tsx, /^import \{ Icon \} from '@ds\/Icon\/Icon';$/m);
    assert.match(tsx, /^import \{ ReviewHeading as Heading, type HeadingLevel \} from '@ds\/ReviewHeading\/ReviewHeading';$/m);
    assert.match(tsx, /^import \{ Spinner \} from '@ds\/Spinner\/Spinner';$/m);
    assert.match(tsx, /^import \{ Confirm \} from '@ds\/Confirm\/Confirm';$/m);
    assert.match(tsx, /^type IconName = any;$/m);
    assert.match(tsx, /<section data-part="before-after">/);
  });

  test('renames a helper whose name clashes and keeps identical copies once', () => {
    const r = run(
      [
        file('a/Panel.tsx', `import { cx } from './cx';\nimport { join, Shared } from './other';\nimport { Shared as Again } from './third';\n\nexport function Panel({ on }: { on?: boolean }) {\n  return <div className={cx('a', on && 'b')} title={join(Shared, Again)} />;\n}\n`, 'component'),
        file('a/cx.ts', `export function cx(...p: Array<string | false | undefined>) {\n  return p.filter(Boolean).join(' ');\n}\n`),
        file('a/other.ts', `const cx = (a: string, b: string) => a + b;\nexport const Shared = 'x';\nexport function join(a: string, b: string) {\n  return cx(a, b);\n}\n`),
        file('a/third.ts', `export const Shared = 'x';\n`),
      ],
      { name: 'Panel', component: { id: 'a/Panel.tsx#Panel', name: 'Panel', uses: [] } },
    );
    const tsx = accepted(r, 'Panel');
    assert.match(tsx, /^function cx\(/m);
    assert.match(tsx, /^const cx2 = \(a: string, b: string\) => a \+ b;$/m);
    assert.match(tsx, /return cx2\(a, b\);/);
    assert.match(tsx, /className=\{cx\('a', on && 'b'\)\}/);
    assert.equal(tsx.match(/const Shared = 'x';/g).length, 1);
    assert.match(tsx, /title=\{join\(Shared, Shared\)\}/);
  });

  test('gives the component its Flipbook name when the export name differs', () => {
    const r = run(
      [
        file('ui/block/Block.tsx', `import { slot } from './slot';\n\nexport function Block(props: BlockProps) {\n  return <div>{slot(Block.name)}</div>;\n}\n\nexport interface BlockProps { title?: string }\n`, 'component'),
        file('ui/block/slot.ts', `export const slot = (s: string) => s;\n`),
      ],
      { name: 'BlockBlock', component: { id: 'ui/block/Block.tsx#Block', name: 'BlockBlock', uses: [] } },
    );
    const tsx = accepted(r, 'BlockBlock');
    assert.match(tsx, /^export function BlockBlock\(props: BlockProps\)/m);
    assert.match(tsx, /slot\(BlockBlock\.name\)/);
    assert.match(tsx, /^export type Props = BlockProps;$/m);
  });

  test('keeps a package the workspace has installed, icons included, and still maps the design system first', () => {
    put('node_modules/@phosphor-icons/react/package.json', { name: '@phosphor-icons/react', version: '2.1.10' });
    put('node_modules/@acme/kit/package.json', { name: '@acme/kit', version: '1.0.0' });
    const r = run(
      [file('src/Saved.tsx', `import { BookmarkSimple } from '@phosphor-icons/react';\nimport { Button } from '@acme/kit';\n\nexport function Saved() {\n  return <Button><BookmarkSimple weight="fill" /></Button>;\n}\n`, 'component')],
      { name: 'Saved', component: { id: 'src/Saved.tsx#Saved', name: 'Saved', uses: ['@acme/kit#Button'] } },
      { uses: [{ name: 'Button', flipbook: 'Button' }] },
    );
    assert.deepEqual(blocking(r), []);
    const tsx = r.files['Saved.tsx'];
    assert.match(tsx, /^import \{ BookmarkSimple \} from '@phosphor-icons\/react';$/m);
    assert.match(tsx, /^import \{ Button \} from '@ds\/Button\/Button';$/m);
    assert.doesNotMatch(tsx, /@acme\/kit/);
    assert.doesNotMatch(tsx, /lucide-react/);
  });

  test('an installed package never maps to an approved component by name alone', () => {
    put('node_modules/@phosphor-icons/react/package.json', { name: '@phosphor-icons/react', version: '2.1.10' });
    const ids = ['src/components/ui/calendar.tsx#Calendar', 'src/components/ui/button.tsx#Button'];
    const r = run(
      [file('src/components/date-picker.tsx', `import { Calendar as CalendarIcon } from '@phosphor-icons/react';\nimport { Calendar } from '@/components/ui/calendar';\nimport { Button } from '@/components/ui/button';\n\nexport function DatePicker() {\n  return <div><Button><CalendarIcon size={16} /> Pick</Button><Calendar /></div>;\n}\n`, 'component')],
      { name: 'DatePicker', component: { id: 'src/components/date-picker.tsx#DatePicker', name: 'DatePicker', uses: ids } },
      { uses: [{ name: 'Calendar', flipbook: 'Calendar' }, { name: 'Button', flipbook: 'Button' }] },
    );
    assert.deepEqual(blocking(r), []);
    const tsx = r.files['DatePicker.tsx'];
    assert.match(tsx, /^import \{ Calendar as CalendarIcon \} from '@phosphor-icons\/react';$/m);
    assert.match(tsx, /^import \{ Calendar \} from '@ds\/Calendar\/Calendar';$/m);
    assert.match(tsx, /<CalendarIcon size=\{16\} \/>/);
  });

  test('a package linked from the repository still maps its components by name', () => {
    const real = path.join(ROOT, 'repo-packages', 'ui');
    fs.mkdirSync(real, { recursive: true });
    fs.writeFileSync(path.join(real, 'package.json'), JSON.stringify({ name: '@acme/linked-ui', version: '1.0.0' }));
    fs.mkdirSync(path.join(ROOT, 'node_modules', '@acme'), { recursive: true });
    fs.symlinkSync(real, path.join(ROOT, 'node_modules', '@acme', 'linked-ui'), 'junction');
    const r = run(
      [file('src/Panel.tsx', `import { Badge } from '@acme/linked-ui';\n\nexport function Panel() {\n  return <section><Badge>2</Badge></section>;\n}\n`, 'component')],
      { name: 'Panel', component: { id: 'src/Panel.tsx#Panel', name: 'Panel', uses: ['packages/ui/src/Badge.tsx#Badge'] } },
    );
    assert.deepEqual(blocking(r), []);
    assert.match(r.files['Panel.tsx'], /^import \{ Badge \} from '@ds\/Badge\/Badge';$/m);
  });

  test('an icon from an installed package is not swapped for a helper of the same name', () => {
    put('node_modules/@phosphor-icons/react/package.json', { name: '@phosphor-icons/react', version: '2.1.10' });
    const r = run(
      [
        file('src/Rating.tsx', `import { Star } from '@phosphor-icons/react';\nimport { Meter } from './meter';\n\nexport function Rating({ value }: { value: number }) {\n  return <div><Star weight="fill" size={20} /><Meter value={value} /></div>;\n}\n`, 'component'),
        file('src/meter.tsx', `function Star({ on }: { on?: boolean }) {\n  return <i className={on ? 'on' : 'off'}>*</i>;\n}\nexport function Meter({ value }: { value: number }) {\n  return <span>{[1, 2, 3].map((n) => <Star key={n} on={n <= value} />)}</span>;\n}\n`),
      ],
      { name: 'Rating', component: { id: 'src/Rating.tsx#Rating', name: 'Rating', uses: [] } },
    );
    assert.deepEqual(blocking(r), []);
    const tsx = accepted(r, 'Rating');
    const icon = /^import \{ Star(?: as (\w+))? \} from '@phosphor-icons\/react';$/m.exec(tsx);
    assert.ok(icon, 'the icon import stays');
    const local = icon[1] || 'Star';
    assert.match(tsx, new RegExp(`<${local} weight="fill" size=\\{20\\} />`));
    assert.match(tsx, /function (\w+)\(\{ on \}/);
    assert.notEqual(/function (\w+)\(\{ on \}/.exec(tsx)[1], local);
  });

  test('keeps the stylesheet of an installed package and leaves out one that is not installed', () => {
    put('node_modules/react-day-picker/package.json', { name: 'react-day-picker', version: '9.0.0' });
    const r = run(
      [file('src/Cal.tsx', `import { DayPicker } from 'react-day-picker';\nimport 'react-day-picker/style.css';\nimport 'missing-kit/dist/kit.css';\n\nexport function Cal() {\n  return <DayPicker mode="single" />;\n}\n`, 'component')],
      { name: 'Cal', component: { id: 'src/Cal.tsx#Cal', name: 'Cal', uses: [] } },
    );
    const tsx = accepted(r, 'Cal');
    assert.match(tsx, /^import 'react-day-picker\/style\.css';$/m);
    assert.doesNotMatch(tsx, /missing-kit/);
    assert.deepEqual(r.flags.map((f) => [f.rule, f.blocks]), [['package-css', false]]);
    assert.match(r.flags[0].text, /"missing-kit\/dist\/kit\.css" is a stylesheet from a package; it was left out/);
  });

  test('import() of an installed package is kept, of anything else still flagged', () => {
    put('node_modules/canvas-confetti/package.json', { name: 'canvas-confetti', version: '1.9.0' });
    const r = run(
      [
        file('src/Party.tsx', `import { fire } from './fire';\n\nexport function Party() {\n  const go = async () => { const confetti = (await import('canvas-confetti')).default; confetti(); };\n  return <button onClick={go} onFocus={fire}>Go</button>;\n}\n`, 'component'),
        file('src/fire.ts', `export async function fire() {\n  const m = await import('canvas-confetti');\n  m.default();\n}\n`),
      ],
      { name: 'Party', component: { id: 'src/Party.tsx#Party', name: 'Party', uses: [] } },
    );
    assert.deepEqual(r.flags, []);
    const tsx = accepted(r, 'Party');
    assert.match(tsx, /async function fire\(\) \{\n  const m = await import\('canvas-confetti'\);/);
    assert.match(tsx, /\(await import\('canvas-confetti'\)\)\.default/);
    const other = run(
      [file('src/Lazy.tsx', `export function Lazy() {\n  const go = () => import('./heavy');\n  return <button onClick={go}>Go</button>;\n}\n`, 'component')],
      { name: 'Lazy', component: { id: 'src/Lazy.tsx#Lazy', name: 'Lazy', uses: [] } },
    );
    assert.deepEqual(blocking(other), ['dynamic-import']);
  });

  test('packages that need the running app stay flagged when installed', () => {
    const app = ['react-query', 'recoil', '@stripe/react-stripe-js', '@trpc/react-query', 'next-i18next', 'wouter', '@vercel/analytics', '@vercel/speed-insights', '@supabase/auth-helpers-react', '@supabase/auth-ui-react', 'firebase', 'react-firebase-hooks', '@react-oauth/google', 'react-helmet', 'react-helmet-async', 'swr'];
    for (const name of [...app, 'zustand', 'jotai', 'react-hook-form', '@tanstack/react-table']) put(`node_modules/${name}/package.json`, { name, version: '1.0.0' });
    const r = run(
      [file('src/Head.tsx', `import { Helmet } from 'react-helmet-async';\nimport { useForm } from 'react-hook-form';\n\nexport function Head() {\n  const f = useForm();\n  return <div><Helmet><title>Hi</title></Helmet>{String(!!f)}</div>;\n}\n`, 'component')],
      { name: 'Head', component: { id: 'src/Head.tsx#Head', name: 'Head', uses: [] } },
    );
    assert.deepEqual(blocking(r), ['unresolved-import']);
    assert.match(r.flags[0].text, /Helmet from "react-helmet-async" is part of the running app/);
    assert.match(r.files['Head.tsx'], /^import \{ useForm \} from 'react-hook-form';$/m);
  });

  test('an icon brought through a barrel of an installed package imports the package directly', () => {
    put('node_modules/@phosphor-icons/react/package.json', { name: '@phosphor-icons/react', version: '2.1.10' });
    const r = run(
      [
        file('src/Nav.tsx', `import { Star, House, Gear } from './icons';\n\nexport function Nav() {\n  return <nav><Star /><House /><Gear /></nav>;\n}\n`, 'component'),
        file('src/icons.ts', `export { Star, House as Home } from '@phosphor-icons/react';\nexport * from 'lucide-react';\nexport { Gear } from 'missing-icons';\n`),
      ],
      { name: 'Nav', component: { id: 'src/Nav.tsx#Nav', name: 'Nav', uses: [] } },
    );
    const tsx = r.files['Nav.tsx'];
    assert.match(tsx, /^import \{ Star \} from '@phosphor-icons\/react';$/m);
    const house = /^import \{ House(?: as (\w+))? \} from 'lucide-react';$/m.exec(tsx);
    assert.ok(house, tsx);
    assert.match(tsx, new RegExp(`<${house[1] || 'House'} />`));
    assert.deepEqual(blocking(r), ['unresolved-import']);
    assert.match(r.flags.find((f) => f.rule === 'unresolved-import').text, /^Gear from "missing-icons" is a package that is not installed in the workspace/);
  });

  test('a package of the running app stays flagged even when the workspace sees it installed', () => {
    put('node_modules/next/package.json', { name: 'next', version: '15.0.0' });
    const r = run(
      [file('src/Nav.tsx', `import Link from 'next/link';\n\nexport function Nav() {\n  return <Link href="/">Home</Link>;\n}\n`, 'component')],
      { name: 'Nav', component: { id: 'src/Nav.tsx#Nav', name: 'Nav', uses: [] } },
    );
    assert.deepEqual(blocking(r), ['unresolved-import']);
    assert.match(r.flags.find((f) => f.rule === 'unresolved-import').text, /"next\/link" is part of the running app.*draw what it gives without it/);
  });

  test('flags a package it cannot stand in for and drops imports nothing uses', () => {
    const r = run(
      [file('src/Graph.tsx', `import { useViewport } from '@xyflow/react';\nimport { unused } from 'left-pad';\nimport type { Edge } from 'graph-types';\n\nexport function Graph({ edges }: { edges: Edge[] }) {\n  const v = useViewport();\n  return <div>{v.zoom}{edges.length}</div>;\n}\n`, 'component')],
      { name: 'Graph', component: { id: 'src/Graph.tsx#Graph', name: 'Graph', uses: [] } },
    );
    assert.deepEqual(blocking(r), ['unresolved-import']);
    const tsx = r.files['Graph.tsx'];
    assert.match(tsx, /^import \{ useViewport \} from '@xyflow\/react';$/m);
    assert.doesNotMatch(tsx, /left-pad/);
    assert.match(tsx, /^type Edge = any;$/m);
    assert.match(r.flags[0].text, /useViewport from "@xyflow\/react" is a package that is not installed in the workspace.*run npm install in the workspace folder, and import again/);
    assert.ok(parses('Graph', tsx));
    readFolder(r.files, JSON.stringify(r.spec), 'Graph');
  });

  test('stands in for createPortal, cva and a CSS module', () => {
    const r = run(
      [
        file('src/Pop.tsx', `import { createPortal } from 'react-dom';\nimport { cva, type VariantProps } from 'class-variance-authority';\nimport styles from './Pop.module.css';\n\nconst pop = cva('base', { variants: { size: { sm: 'small', lg: 'large' } }, defaultVariants: { size: 'sm' } });\n\nexport function Pop({ size }: VariantProps<typeof pop>) {\n  return createPortal(<div className={styles.root}><span className={pop({ size })} /><i className={styles['icon']} /></div>, document.body);\n}\n`, 'component'),
        file('src/Pop.module.css', '.root { display: grid; }', 'style'),
      ],
      { name: 'Pop', component: { id: 'src/Pop.tsx#Pop', name: 'Pop', uses: [] } },
    );
    const tsx = accepted(r, 'Pop');
    assert.deepEqual(blocking(r), []);
    assert.deepEqual(r.flags.map((f) => f.rule), ['portal-inline']);
    assert.match(tsx, /^const createPortal = \(node: any/m);
    assert.match(tsx, /^function cva\(/m);
    assert.match(tsx, /^type VariantProps<_A = any> = any;$/m);
    assert.match(tsx, /<div className="root">/);
    assert.match(tsx, /<i className="icon" \/>/);
  });

  test('the cva stand-in picks variants, defaults and compound variants', () => {
    const r = run([file('src/C.ts', `import { cva } from 'class-variance-authority';\nexport function C() {\n  return null;\n}\n`, 'component')], { name: 'C', component: { id: 'src/C.ts#C', name: 'C', uses: [] } });
    const js = stripTypeScriptTypes(r.files['C.tsx']).replace(/^export /gm, '');
    const cva = new Function(`${js}\nreturn cva;`)();
    const c = cva('b', { variants: { t: { a: 'ta', z: 'tz' }, on: { true: 'yes' } }, defaultVariants: { t: 'a' }, compoundVariants: [{ t: 'z', on: true, class: 'both' }] });
    assert.equal(c(), 'b ta');
    assert.equal(c({ t: 'z', on: true, className: 'x' }), 'b tz yes both x');
    assert.equal(c({ t: 'z', on: false }), 'b tz');
  });

  test('renames a helper type that would hide a global another file uses', () => {
    const r = run(
      [
        file('src/Row.tsx', `import type { Run } from './types';\n\ntype Meta = Pick<{ a: string; b: number }, 'a'>;\n\nexport function Row({ run, meta }: { run: Run; meta?: Meta }) {\n  return <li>{run.picks[0].id}{meta?.a}</li>;\n}\n`, 'component'),
        file('src/types.ts', `export type Pick = { id: string };\nexport type Run = { picks: Pick[] };\n`),
      ],
      { name: 'Row', component: { id: 'src/Row.tsx#Row', name: 'Row', uses: [] } },
    );
    const tsx = accepted(r, 'Row');
    assert.match(tsx, /^export type Pick2 = \{ id: string \};$/m);
    assert.match(tsx, /picks: Pick2\[\]/);
    assert.match(tsx, /type Meta = Pick<\{ a: string; b: number \}, 'a'>;/);
    assert.match(tsx, /\{ run: Run; meta\?: Meta \}/);
  });

  test('takes Props from forwardRef and makes a .ts helper safe to read as tsx', () => {
    const r = run(
      [
        file('src/Field.tsx', `import { forwardRef } from 'react';\nimport { first } from './util';\n\ntype FieldProps = { label: string };\n\nexport const Field = forwardRef<HTMLInputElement, FieldProps>(function Field({ label }, ref) {\n  return <input ref={ref} aria-label={first([label])} />;\n});\n`, 'component'),
        file('src/util.ts', `export const first = <T>(list: T[]): T => <T>list[0];\n`),
      ],
      { name: 'Field', component: { id: 'src/Field.tsx#Field', name: 'Field', uses: [] } },
    );
    const tsx = accepted(r, 'Field');
    assert.match(tsx, /^const first = <T,>\(list: T\[\]\): T => \(list\[0\] as T\);$/m);
    assert.match(tsx, /^export type Props = FieldProps;$/m);
    assert.match(tsx, /<input data-part="field" ref=\{ref\}/);
  });

  test('keeps one import per module it cannot carry over, under the names the port uses', () => {
    const r = run(
      [
        file('src/views/Page.tsx', `import { api } from '../api';\nimport { Logo } from '../logo';\n\nfunction House() {\n  return <i>home</i>;\n}\n\nexport function Page() {\n  return <div>{api()}<House /><Logo /></div>;\n}\n`, 'component'),
        file('src/logo.tsx', `import { api } from './api';\nimport House from './icons';\n\nexport const Logo = () => <b title={api()}><House /></b>;\n`),
      ],
      { name: 'Page', component: { id: 'src/views/Page.tsx#Page', name: 'Page', uses: [] } },
    );
    const tsx = readFolder(r.files, JSON.stringify(r.spec), 'Page').files['Page.tsx'];
    assert.ok(parses('Page', tsx), 'the port parses');
    assert.deepEqual(parseSync('Page.tsx', tsx, { showSemanticErrors: true }).errors.map((e) => e.message), []);
    assert.equal(tsx.match(/^import \{ api \}/gm)?.length, 1, 'one import of api');
    assert.match(tsx, /^import House2 from '\.\/icons';$/m);
    assert.match(tsx, /<House2 \/>/);
    assert.deepEqual(blocking(r).filter((x) => x !== 'unresolved-import'), []);
  });

  test('flags a source file it cannot read', () => {
    const r = run([file('src/Bad.tsx', 'export function Bad( {', 'component')], { name: 'Bad', component: { id: 'src/Bad.tsx#Bad', name: 'Bad', uses: [] } });
    assert.deepEqual(blocking(r), ['source-unreadable', 'port-unreadable']);
    assert.ok(r.files['Bad.tsx']);
  });
});

describe('contexts with no provider', () => {
  const STORE = `import { createContext, useContext } from 'react';

type Actions = { undo: () => void };

const ActionsCtx = createContext<Actions | null>(null);

function need<T>(value: T | null, hook: string): T {
  if (value === null) throw new Error(\`\${hook} needs StoreProvider\`);
  return value;
}
export const useActions = () => need(useContext(ActionsCtx), 'useActions');
export const useStore = () => ({ ...useActions() });
`;

  test('flags a hook from another file that throws without a provider the port leaves out', () => {
    const r = run(
      [
        file('src/views/Undo.tsx', `import { useStore } from '../store';\n\nexport function Undo() {\n  const { undo } = useStore();\n  return <button onClick={undo}>Undo</button>;\n}\n`, 'component'),
        file('src/store.tsx', STORE),
      ],
      { name: 'Undo', component: { id: 'src/views/Undo.tsx#Undo', name: 'Undo', uses: [] } },
    );
    assert.deepEqual(blocking(r), ['missing-provider']);
    const f = r.flags.find((x) => x.rule === 'missing-provider');
    assert.match(f.text, /^ActionsCtx from src\/store\.tsx is read by useActions and useStore, which throw/);
    assert.match(f.text, /props or local state, on a "Changed:" line/);
  });

  test('leaves alone a context the component provides itself', () => {
    const r = run(
      [
        file('src/Accordion.tsx', `import { createContext, useContext, useState, type ReactNode } from 'react';

const OpenCtx = createContext<{ open: string; set: (v: string) => void } | null>(null);

function useOpen() {
  const v = useContext(OpenCtx);
  if (!v) throw new Error('Accordion.Item must be inside Accordion');
  return v;
}

function Item({ id, children }: { id: string; children: ReactNode }) {
  const { open, set } = useOpen();
  return <section onClick={() => set(id)}>{open === id ? children : null}</section>;
}

export function Accordion({ children }: { children: ReactNode }) {
  const [open, set] = useState('');
  return <OpenCtx.Provider value={{ open, set }}><Item id="a">{children}</Item></OpenCtx.Provider>;
}
`, 'component'),
      ],
      { name: 'Accordion', component: { id: 'src/Accordion.tsx#Accordion', name: 'Accordion', uses: [] } },
    );
    assert.deepEqual(blocking(r), []);
  });

  test('leaves alone a context whose hook falls back to a default', () => {
    const r = run(
      [
        file('src/views/Link.tsx', `import { useNav } from '../nav';\n\nexport function Link({ to }: { to: string }) {\n  const nav = useNav();\n  return <a onClick={() => nav.go(to)}>{to}</a>;\n}\n`, 'component'),
        file('src/nav.tsx', `import { createContext, use } from 'react';\n\nconst NavContext = createContext<{ go: (to: string) => void } | null>(null);\nconst FALLBACK = { go: () => {} };\nexport const useNav = () => use(NavContext) ?? FALLBACK;\n`),
      ],
      { name: 'Link', component: { id: 'src/views/Link.tsx#Link', name: 'Link', uses: [] } },
    );
    assert.deepEqual(blocking(r), []);
  });
});

describe('demo-incomplete', () => {
  test('blocks a port whose demo cannot fill a required prop, and names it', async () => {
    const { buildSpec, buildDemo } = await import('../server/port/spec.js');
    const tsx = `export type Props = { model: WorkspaceModel; label: string };\nexport function Panel({ model, label }: Props) {\n  return <div title={label}>{model.name}</div>;\n}\n`;
    const component = { id: 'src/Panel.tsx#Panel', name: 'Panel', uses: [], props: [{ name: 'model', type: 'WorkspaceModel', optional: false }, { name: 'label', type: 'string', optional: false }] };
    const input = { id: component.id, name: 'Panel', files: [file('src/Panel.tsx', tsx, 'component')], compiledCss: '', uses: [] };
    const r = transplant(input, { name: 'Panel', component });
    const flag = r.flags.find((f) => f.rule === 'demo-incomplete');
    assert.ok(flag?.blocks);
    assert.equal(flag.text, 'The demo has no value for the required prop model (WorkspaceModel). Write Panel.demo.tsx with real example values, so the component renders as it does in the app.');
    assert.match(r.files['Panel.demo.tsx'], /label="/);
  });

  test('reads the required props of a type the source imports, and fills or blocks on them', async () => {
    const { buildSpec, buildDemo } = await import('../server/port/spec.js');
    const run = (types, alias = '') => {
      const tsx = `${types}\n${alias}\nexport function Form(p: FormProps) {\n  const { bucket } = p;\n  return <div>{bucket.group}</div>;\n}\n`;
      const component = { id: 'src/Form.tsx#Form', name: 'Form', uses: [], props: [{ name: 'bucket', type: '', optional: true }] };
      const input = { id: component.id, name: 'Form', files: [file('src/Form.tsx', tsx, 'component')], compiledCss: '', uses: [] };
      return transplant(input, { name: 'Form', component });
    };
    const filled = run('type Bucket = { group: string };\ninterface FormProps { bucket: Bucket; onAdd: () => void; note?: string }');
    assert.equal(filled.flags.some((f) => f.rule === 'demo-incomplete'), false);
    assert.match(filled.files['Form.demo.tsx'], /bucket=\{BUCKET\}/);
    assert.match(filled.files['Form.demo.tsx'], /onAdd=\{/);
    const spec = JSON.parse(JSON.stringify(filled.spec));
    assert.deepEqual(spec.props.map((p) => p.name), ['bucket', 'onAdd', 'note']);
    assert.equal(spec.props[0].type, 'Bucket');
    const blocked = run('type FormProps = { bucket: Missing };');
    assert.match(blocked.flags.find((f) => f.rule === 'demo-incomplete').text, /required prop bucket \(Missing\)/);
    assert.ok(blocked.flags.find((f) => f.rule === 'demo-incomplete').blocks);
  });

  test('reads them from an exported Props alias when the component is wrapped', async () => {
    const { buildSpec } = await import('../server/port/spec.js');
    const tsx = "import { memo } from 'react';\ntype FormProps = { bucket: string[] };\nexport type Props = FormProps & { size?: 'sm' | 'md' };\nexport const Form = memo(function Form(p: any) { return <div>{p.bucket[0]}</div>; });\n";
    const spec = buildSpec({ name: 'Form', component: { props: [{ name: 'bucket', type: '', optional: true }] }, tsx });
    assert.deepEqual(spec.props.map((p) => [p.name, p.type]), [['bucket', 'string[]'], ['size', "'sm' | 'md'"]]);
  });

  test('reads methods, never takes the Props of another component in the file, and keeps a list whose nested record it cannot sample', async () => {
    const { buildSpec, buildDemo } = await import('../server/port/spec.js');
    const scanned = (...names) => ({ props: names.map((n) => ({ name: n, type: '', optional: true })) });
    const named = (spec) => spec.props.map((p) => [p.name, p.type]);
    const methods = buildSpec({ name: 'Pane', component: scanned('load'), tsx: 'type PaneProps = { load(): string[] };\nexport function Pane(p: PaneProps) { return <div>{p.load()[0]}</div>; }\n' });
    assert.deepEqual(named(methods), [['load', '() => string[]']]);
    const other = buildSpec({ name: 'Card', component: scanned('title'), tsx: "import type { CardProps } from 'pkg';\ntype Props = { row: string; index: number };\nfunction Row({ row, index }: Props) { return <i>{row}{index}</i>; }\nexport function Card({ title }: CardProps) { return <div>{title}<Row row=\"a\" index={1} /></div>; }\n" });
    assert.deepEqual(other.props.map((p) => p.name), ['title']);
    const tsx = "import type { Ext } from 'pkg';\nexport type Props = { items: { name: string; meta: Record<'a' | 'b', Ext> }[] };\nexport function Rows({ items }: Props) { return <p>{items.map((i) => i.name)}</p>; }\n";
    const spec = buildSpec({ name: 'Rows', component: { props: [{ name: 'items', type: "{ name: string; meta: Record<'a' | 'b', Ext> }[]", optional: false }] }, tsx });
    const gaps = [];
    assert.match(buildDemo({ name: 'Rows', spec, tsx, missing: gaps }), /meta: \{\}/);
    assert.deepEqual(gaps, []);
  });

  test('gives a required list named like a styling prop, and every key of a record, a value', async () => {
    const { buildSpec, buildDemo } = await import('../server/port/spec.js');
    const tsx = "type Theme = 'light' | 'dark';\ntype Row = { name: string };\nexport type Props = { styles: Row[]; vars: Record<Theme, Row>; className?: string };\nexport function Table({ styles, vars }: Props) {\n  return <div title={vars.light.name}>{styles.map((s) => <b key={s.name}>{s.name}</b>)}</div>;\n}\n";
    const props = [{ name: 'styles', type: 'Row[]', optional: false }, { name: 'vars', type: 'Record<Theme, Row>', optional: false }, { name: 'className', type: 'string', optional: true }];
    const component = { id: 'src/Table.tsx#Table', name: 'Table', uses: [], props };
    const input = { id: component.id, name: 'Table', files: [file('src/Table.tsx', tsx, 'component')], compiledCss: '', uses: [] };
    const r = transplant(input, { name: 'Table', component });
    const demo = r.files['Table.demo.tsx'];
    assert.match(demo, /styles=\{STYLES\}/);
    assert.match(demo, /light: \{ name: /);
    assert.match(demo, /dark: \{ name: /);
    assert.doesNotMatch(demo, /className=/);
  });

  test('blocks a port that takes props the scan could not read', async () => {
    const { buildSpec, buildDemo } = await import('../server/port/spec.js');
    const tsx = "import type { ExternalProps } from 'somewhere';\nexport function Chips(props: ExternalProps) {\n  return <div>{props.options.map((o) => <b key={o}>{o}</b>)}</div>;\n}\n";
    const component = { id: 'src/Chips.tsx#Chips', name: 'Chips', uses: [], props: [], propsUnread: true };
    const input = { id: component.id, name: 'Chips', files: [file('src/Chips.tsx', tsx, 'component')], compiledCss: '', uses: [] };
    const r = transplant(input, { name: 'Chips', component });
    const flag = r.flags.find((f) => f.rule === 'demo-incomplete');
    assert.ok(flag?.blocks);
    assert.match(flag.text, /^Chips takes props, but Flipbook could not read which from its source, so spec\.json lists none and the demo passes none\./);
    const read = transplant(input, { name: 'Chips', component: { ...component, propsUnread: undefined } });
    assert.equal(read.flags.some((f) => f.rule === 'demo-incomplete'), false);
  });

  const FORM = `import { createContext } from 'react';\n\nexport const FormCtx = createContext<{ disabled: boolean } | null>(null);\n`;

  test('leaves alone a throw that does not depend on the context', () => {
    const r = run(
      [
        file('src/Meter.tsx', `import { useContext } from 'react';\nimport { FormCtx } from './form';\n\nexport function Meter({ max }: { max: number }) {\n  const form = useContext(FormCtx);\n  if (max < 0) throw new Error('max must not be negative');\n  return <meter max={max} aria-disabled={form?.disabled} />;\n}\n`, 'component'),
        file('src/form.tsx', FORM),
      ],
      { name: 'Meter', component: { id: 'src/Meter.tsx#Meter', name: 'Meter', uses: [] } },
    );
    assert.deepEqual(blocking(r), []);
  });

  test('leaves alone a throw inside a handler', () => {
    const r = run(
      [
        file('src/Picker.tsx', `import { useContext, createContext } from 'react';\n\nconst FormCtx = createContext<{ disabled: boolean } | null>(null);\n\nexport function Picker({ load }: { load: () => Promise<string | null> }) {\n  const form = useContext(FormCtx);\n  const onPick = async () => {\n    if (!form) throw new Error('no form');\n    if (!(await load())) throw new Error('nothing picked');\n  };\n  return <button disabled={form?.disabled} onClick={onPick}>Pick</button>;\n}\n`, 'component'),
      ],
      { name: 'Picker', component: { id: 'src/Picker.tsx#Picker', name: 'Picker', uses: [] } },
    );
    assert.deepEqual(blocking(r), []);
  });
});

describe('components the copied helper code renders', () => {
  test('come in from the design system when the scan lists them as uses', () => {
    const files = [
      file('src/App.tsx', `import { labelFor } from './views/nav';\n\nexport function App() {\n  return <main>{labelFor('x')}</main>;\n}\n`, 'component'),
      file('src/views/nav.tsx', `import { Badge } from '@kiln/ui';\n\nexport function labelFor(n: string) {\n  return <Badge>{n}</Badge>;\n}\n`),
    ];
    const component = { id: 'src/App.tsx#App', name: 'App', uses: [] };
    const before = run(files, { name: 'App', kind: 'shell', component });
    assert.match(before.files['App.tsx'], /from '@kiln\/ui'/);
    const r = run(files, { name: 'App', kind: 'shell', component: { ...component, uses: ['vendor/ui/Badge.tsx#Badge'] } });
    assert.match(r.files['App.tsx'], /import \{ Badge \} from '@ds\/Badge\/Badge';/);
    assert.doesNotMatch(r.files['App.tsx'], /@kiln/);
    assert.deepEqual(blocking(r), []);
  });
});

describe('helpers that need the app to run', () => {
  const HOST = `import { createRoot, type Root } from 'react-dom/client';
import harness from './harness.css?inline';
import { clamp } from './math';

export type Mounted = { destroy: () => void };
export const DOC = '<!doctype html>';
const roots = new Map<string, Root>();
let queued = false;
function syncAll() {
  for (const r of roots.values()) r.render(null);
}
new MutationObserver(() => {
  if (queued) return;
  queued = true;
  syncAll();
}).observe(document.head, { childList: true });
function loadDemo(url: string) {
  return import(/* @vite-ignore */ url);
}
export function mountHost(frame: HTMLIFrameElement, id: string): Mounted {
  const style = frame.contentDocument!.createElement('style');
  style.textContent = harness;
  const root = createRoot(frame.contentDocument!.body);
  roots.set(id, root);
  syncAll();
  loadDemo(id);
  return { destroy: () => root.unmount() };
}
export function sizeOf(n: number) {
  return clamp(n, 0, 100);
}
`;
  const files = () => [
    file('src/Frame.tsx', `import { useEffect, useRef } from 'react';\nimport { mountHost, sizeOf, DOC, type Mounted } from './host';\n\nexport function Frame({ id }: { id: string }) {\n  const ref = useRef<HTMLIFrameElement>(null);\n  const m = useRef<Mounted | null>(null);\n  useEffect(() => {\n    m.current = mountHost(ref.current!, id);\n    return () => m.current?.destroy();\n  }, [id]);\n  return <iframe ref={ref} srcDoc={DOC} width={sizeOf(10)} className="k-frame" />;\n}\n`, 'component'),
    file('src/host.tsx', HOST),
    file('src/math.ts', 'export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));\n'),
    file('src/harness.css', '.pv-grid { display: grid; gap: 12px; }\n', 'style'),
    file('src/frame.css', '.k-frame { border: 0; }\n', 'style'),
  ];

  test('the app-runtime flag of a stand-in fits the 300 characters a stored flag keeps', () => {
    const r = run(files(), { name: 'Frame', component: { id: 'src/Frame.tsx#Frame', name: 'Frame', uses: [] } });
    assert.ok(r.flags.find((f) => f.rule === 'app-runtime').text.length <= 300);
  });

  test('become a stand-in, and the code only they used is left out', () => {
    const r = run(files(), { name: 'Frame', component: { id: 'src/Frame.tsx#Frame', name: 'Frame', uses: [] } });
    const tsx = accepted(r, 'Frame');
    assert.match(tsx, /^const mountHost: any = function \(\.\.\._args: any\[\]\) \{ return null; \};$/m);
    for (const gone of ['createRoot', 'harness', 'syncAll', 'MutationObserver', 'loadDemo', 'roots', 'queued', 'import(']) assert.ok(!tsx.includes(gone), gone);
    for (const kept of ['const clamp', 'function sizeOf', "const DOC = '<!doctype html>'", 'type Mounted']) assert.ok(tsx.includes(kept), kept);
    assert.deepEqual(blocking(r), ['app-runtime']);
    assert.equal(r.flags.find((f) => f.rule === 'app-runtime').text, 'mountHost from src/host.tsx needs what only the app has ("./harness.css?inline", createRoot from react-dom/client and import()). A stand-in that does nothing takes its place (null; {} for a use... hook) and code only it used is left out. Draw what it gave without it, on a "Changed:" line in notes');
    const unsliced = files();
    unsliced[1] = file('src/host.tsx', HOST.replace('  syncAll();\n  loadDemo', '  loadDemo'));
    const kept = accepted(run(unsliced, { name: 'Frame', component: { id: 'src/Frame.tsx#Frame', name: 'Frame', uses: [] } }), 'Frame');
    assert.ok(kept.includes('function syncAll') && kept.includes('const roots = new Map'), 'what kept code still names stays');
  });

  test('a helper that only calls one of them is a stand-in too, and createPortal alone is not one', () => {
    const wrapped = files();
    wrapped[0] = file('src/Frame.tsx', `import { useEffect, useRef } from 'react';\nimport { open } from './open';\n\nexport function Frame({ id }: { id: string }) {\n  const ref = useRef<HTMLIFrameElement>(null);\n  useEffect(() => { open(ref.current!, id); }, [id]);\n  return <iframe ref={ref} />;\n}\n`, 'component');
    wrapped.push(file('src/open.ts', `import { mountHost } from './host';\nexport function open(frame: HTMLIFrameElement, id: string) {\n  return mountHost(frame, id);\n}\n`));
    const r = run(wrapped, { name: 'Frame', component: { id: 'src/Frame.tsx#Frame', name: 'Frame', uses: [] } });
    const tsx = accepted(r, 'Frame');
    assert.match(tsx, /^const open: any = function/m);
    assert.ok(!tsx.includes('mountHost'));
    assert.match(r.flags.find((f) => f.rule === 'app-runtime').text, /^open from src\/open\.ts needs what only the app has \("\.\/harness\.css\?inline", createRoot from react-dom\/client and import\(\)\)/);
    const portal = run([file('src/Pop.tsx', `import { createPortal } from 'react-dom';\nimport { inBody } from './inBody';\nexport function Pop() {\n  return inBody(<div />);\n}\n`, 'component'), file('src/inBody.tsx', `import { createPortal } from 'react-dom';\nimport type { ReactNode } from 'react';\nexport const inBody = (node: ReactNode) => createPortal(node, document.body);\n`)], { name: 'Pop', component: { id: 'src/Pop.tsx#Pop', name: 'Pop', uses: [] } });
    assert.ok(!portal.flags.some((f) => f.rule === 'app-runtime'));
    assert.match(portal.files['Pop.tsx'], /const inBody = \(node: ReactNode\) => createPortal/);
  });

  const frame = (body, helper, path = 'src/helper.tsx') => run([file('src/Frame.tsx', `${body}\nexport type Props = {};\n`, 'component'), file(path, helper), file('src/lib/utils.ts', 'export const cap = (s: string) => s.toUpperCase();\n')], { name: 'Frame', component: { id: 'src/Frame.tsx#Frame', name: 'Frame', uses: [] } });

  test('leaves working code alone: subpath imports, react-dom portals by member, and types', () => {
    for (const source of ['#/lib/utils', '#lib/utils', '@/lib/utils']) {
      const r = frame(`import { label } from './helper';\nexport function Frame(_p: Props) { return <b>{label('a')}</b>; }`, `import { cap } from '${source}';\nexport function label(s: string) { return cap(s); }\n`);
      assert.ok(!r.flags.some((f) => f.rule === 'app-runtime'), source);
      assert.match(r.files['Frame.tsx'], /function label\(s: string\) \{ return cap\(s\); \}/);
    }
    for (const head of ["import ReactDOM from 'react-dom';", "import * as ReactDOM from 'react-dom';"]) {
      const r = frame(`import { Portal } from './helper';\nexport function Frame(_p: Props) { return <Portal />; }`, `${head}\nexport function Portal() { return ReactDOM.flushSync(() => ReactDOM.createPortal(<i />, document.body)); }\n`);
      assert.ok(!r.flags.some((f) => f.rule === 'app-runtime'), head);
    }
    const typed = frame(`import { count } from './helper';\nexport function Frame(_p: Props) { return <b>{count()}</b>; }`, `import { createRoot, Root } from 'react-dom/client';\nconst roots = new Map<string, Root>();\nlet made: ReturnType<typeof createRoot> | null = null;\nexport function count() { return roots.size + (made ? 1 : 0); }\n`);
    assert.ok(!typed.flags.some((f) => f.rule === 'app-runtime'));
    assert.match(typed.files['Frame.tsx'], /function count\(\) \{ return roots\.size/);
  });

  test('hooks, values, overloads and one declarator of several get the stand-in that fits', () => {
    const r = frame(
      `import { useRoot, mount, root, other } from './helper';\nexport function Frame(_p: Props) { const { ok } = useRoot(); mount('a'); return <b>{String(ok)}{String(root)}{other}</b>; }`,
      `import { createRoot } from 'react-dom/client';\nexport function useRoot() { return { ok: Boolean(createRoot) }; }\nexport function mount(a: string): void;\nexport function mount(a: string, b?: number): void;\nexport function mount(a: string) { createRoot(document.body).render(a); }\nexport let root = createRoot(document.body), other = 'kept';\n`,
    );
    const tsx = accepted(r, 'Frame');
    assert.match(tsx, /^const useRoot: any = function \(\.\.\._args: any\[\]\) \{ return \{\}; \};$/m);
    assert.match(tsx, /^const mount: any = function \(\.\.\._args: any\[\]\) \{ return null; \};$/m);
    assert.ok(!/function mount\(a: string/.test(tsx), 'the overloads go with it');
    assert.match(tsx, /^let root: any = null;$/m);
    assert.match(tsx, /^let other = 'kept';$/m);
    assert.match(r.flags.find((f) => f.rule === 'app-runtime').text, /^useRoot, mount and root from src\/helper\.tsx need what only the app has \(createRoot from react-dom\/client\)/);
  });

  test('the component file itself is left as it is', () => {
    const r = run([file('src/Mount.tsx', `import { createRoot } from 'react-dom/client';\nexport function Mount() {\n  return <div ref={(el) => { if (el) createRoot(el).render(<b />); }} />;\n}\n`, 'component')], { name: 'Mount', component: { id: 'src/Mount.tsx#Mount', name: 'Mount', uses: [] } });
    assert.ok(!r.flags.some((f) => f.rule === 'app-runtime'));
    assert.ok(r.flags.some((f) => f.rule === 'unresolved-import'));
  });
});

describe('a file that only re-exports package names', () => {
  const main = (imports, body) => file('src/Main.tsx', `${imports}\nexport function Main() { return <div>${body}</div>; }\n`, 'component');
  const opts = { name: 'Main', component: { id: 'src/Main.tsx#Main' } };
  const icons = file('src/icons.tsx', "export { Plus as A, Trash2 as B, X as Unused } from 'lucide-react';\n");

  test('a chain of re-exports reaches the package, whichever file asks for a name first', () => {
    for (const order of [[0, 1, 2], [2, 1, 0]]) {
      const chain = [file('src/outer.tsx', "export { B2 as C } from './more';\n"), file('src/more.tsx', "export { B as B2 } from './icons';\n"), icons];
      const r = run([main("import { A } from './icons';\nimport { C } from './outer';", '<A /><C />'), ...order.map((i) => chain[i])], opts);
      const tsx = r.files['Main.tsx'];
      const local = /Trash2 as (\w+)/.exec(tsx)?.[1];
      assert.ok(local, tsx);
      assert.match(tsx, new RegExp(`<${local} />`));
      assert.match(tsx, /Plus as A/);
      assert.doesNotMatch(tsx, /Unused/);
      assert.deepEqual(blocking(r), []);
    }
  });

  test('a namespace import of it brings every name; a default re-export becomes the named import', () => {
    const r = run([main("import * as Icons from './icons';", '<Icons.A />'), icons], opts);
    assert.match(r.files['Main.tsx'], /import \{ Plus as A, Trash2 as B, X as Unused \} from 'lucide-react';/);
    const d = run([main("import Icon from './icon';", '<Icon />'), file('src/icon.tsx', "export { Plus as default } from 'lucide-react';\n")], opts);
    assert.match(d.files['Main.tsx'], /^import \{ Plus as Icon \} from 'lucide-react';$/m);
    assert.deepEqual(blocking(d), []);
  });
});
