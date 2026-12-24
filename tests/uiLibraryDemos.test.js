import { TMP } from './setup.js';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseSync } from 'oxc-parser';
import { clearScanCache, scanRepo } from '../server/scan/scan.js';
import { flipbookPartName } from '../server/scan/compounds.js';
import { buildDemo, buildSpec, findUsages } from '../server/port/spec.js';
import { linkCode } from '../server/app/library.js';

const PACKAGES = ['react', 'prim', 'prim-kit', 'other-kit'];

function scanOf(files) {
  clearScanCache();
  const dir = fs.mkdtempSync(path.join(TMP, 'ui-library-'));
  const all = { 'package.json': JSON.stringify({ dependencies: Object.fromEntries(PACKAGES.map((p) => [p, '1.0.0'])) }), ...files };
  for (const [name, text] of Object.entries(all)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  const scan = scanRepo(dir);
  const names = scan.components.map((c) => c.name).sort();
  const item = (name) => scan.components.find((c) => c.name === name);
  const demo = (name) => {
    const component = item(name);
    const tsx = fs.readFileSync(path.join(dir, component.file), 'utf8');
    const spec = buildSpec({ name, component, tsx, usages: findUsages(dir, scan, component.id) });
    const text = buildDemo({ name, spec, tsx, sources: [] });
    assert.deepEqual(parseSync('Demo.tsx', text).errors, [], text);
    return { text, flat: text.replace(/\s+/g, ' '), spec };
  };
  return { names, item, demo };
}

const wrappers = (family, ns, parts, root = 'Root') => [
  `import * as ${ns} from 'prim';`,
  `export function ${family}({ ...props }) { return <${ns}.${root} {...props} />; }`,
  ...parts.map((p) => `export function ${family}${p}({ ...props }) { return <${ns}.${p} {...props} />; }`),
].join('\n');

describe('parts that need another part around them', () => {
  test('a label and its items sit in the group the family exports', () => {
    const parts = ['Trigger', 'Value', 'Content', 'Label', 'Item', 'Separator'];
    const grouped = scanOf({ 'src/pick.tsx': wrappers('Pick', 'P', [...parts, 'Group']) }).demo('Pick').flat;
    assert.match(grouped, /<PickContent> <PickGroup> <PickLabel>Project<\/PickLabel> <PickItem value="rename">.*<\/PickItem> <\/PickGroup> <PickSeparator \/>/);
    assert.match(grouped, /import \{ Pick, .*PickGroup, .* \} from '\.\/Pick'/);
    assert.doesNotMatch(scanOf({ 'src/pick.tsx': wrappers('Pick', 'P', parts) }).demo('Pick').flat, /Group/);
  });

  test('a bar of menus puts each trigger and its content in a menu', () => {
    const { flat } = scanOf({ 'src/bar.tsx': wrappers('Bar', 'P', ['Menu', 'Trigger', 'Content', 'Item']) }).demo('Bar');
    assert.match(flat, /<BarMenu> <BarTrigger>Project<\/BarTrigger> <BarContent> .*<\/BarContent> <\/BarMenu>/);
    assert.doesNotMatch(flat, /defaultOpen/);
  });

  test('entries of a list wrap their own trigger and content, and a viewport the root draws is not drawn twice', () => {
    const source = `import * as P from 'prim';
export function Nav({ children, ...props }) { return <P.Root {...props}>{children}<NavViewport /></P.Root>; }
${['List', 'Item', 'Trigger', 'Content', 'Viewport'].map((p) => `export function Nav${p}({ ...props }) { return <P.${p} {...props} />; }`).join('\n')}`;
    const { flat } = scanOf({ 'src/nav.tsx': source }).demo('Nav');
    assert.match(flat, /<NavList> <NavItem value="overview"> <NavTrigger>Overview<\/NavTrigger> <NavContent>Overview of the project\.<\/NavContent> <\/NavItem>/);
    assert.doesNotMatch(flat, /NavViewport/);
    const tabs = scanOf({ 'src/tabs.tsx': wrappers('Tabs', 'P', ['List', 'Trigger', 'Content']) }).demo('Tabs').flat;
    assert.match(tabs, /<TabsTrigger value="overview">Overview<\/TabsTrigger>.*<\/TabsList> <TabsContent value="overview">/);
  });

  test('items go inside the content that holds them', () => {
    const { flat } = scanOf({ 'src/reel.tsx': wrappers('Reel', 'P', ['Content', 'Item']) }).demo('Reel');
    assert.match(flat, /<ReelContent> <ReelItem>Rename<\/ReelItem>.*<\/ReelItem> <\/ReelContent>/);
  });

  test('options, an addon with its input, and numbered slots are filled in', () => {
    assert.match(scanOf({ 'src/choice.tsx': wrappers('Choice', 'P', ['Option', 'OptGroup']) }).demo('Choice').flat, /<ChoiceOption value="design">Design<\/ChoiceOption>/);
    assert.match(scanOf({ 'src/entry.tsx': wrappers('Entry', 'P', ['Addon', 'Input', 'Text']) }).demo('Entry').flat, /<EntryAddon>https:\/\/<\/EntryAddon> <EntryInput placeholder="example\.com"/);
    const code = `import * as P from 'prim';
export function Code({ ...props }) { return <P.Root {...props} />; }
export function CodeGroup({ ...props }) { return <div {...props} />; }
export function CodeSlot({ index, ...props }: { index: number }) { return <div data-at={index} {...props} />; }`;
    assert.match(scanOf({ 'src/code.tsx': code }).demo('Code').flat, /maxLength=\{4\}.*<CodeGroup> <CodeSlot index="0" \/>/);
  });
});

describe('parts named after the family instead of its root', () => {
  test('they join the root that wraps the same package, under their own names', () => {
    const source = `import * as P from 'prim';
export function SplitPanelGroup({ ...props }) { return <P.Group {...props} />; }
export function SplitPanel({ ...props }) { return <P.Panel {...props} />; }
export function SplitHandle({ ...props }) { return <P.Separator {...props} />; }`;
    const { names, item, demo } = scanOf({ 'src/split.tsx': source });
    assert.deepEqual(names, ['SplitPanelGroup']);
    const root = item('SplitPanelGroup');
    assert.deepEqual(root.parts.map((p) => [flipbookPartName('SplitPanelGroup', p), p.suffix]).sort(), [['SplitHandle', 'Handle'], ['SplitPanel', 'Panel']]);
    assert.match(linkCode('SplitPanelGroup', root), /export \{ (?:SplitPanel, SplitHandle|SplitHandle, SplitPanel) \} from/);
    assert.match(demo('SplitPanelGroup').flat, /<SplitPanel>.*<\/SplitPanel> <SplitHandle \/> <SplitPanel>/);
  });

  test('a family that reads the context the root provides joins it, with its aliases', () => {
    const source = `import * as React from 'react';
import * as K from 'prim-kit';
const PlotContext = React.createContext(null);
function usePlot() { const at = React.useContext(PlotContext); if (!at) throw new Error('outside'); return at; }
export function PlotContainer({ config, children }) { return <PlotContext.Provider value={{ config }}><div><K.Fit>{children}</K.Fit></div></PlotContext.Provider>; }
export const PlotTip = K.Tooltip;
export function PlotTipContent() { usePlot(); return <p>tip</p>; }`;
    const { names, item } = scanOf({ 'src/plot.tsx': source });
    assert.deepEqual(names, ['PlotContainer']);
    assert.deepEqual(item('PlotContainer').parts.map((p) => p.name).sort(), ['PlotTip', 'PlotTipContent']);
  });

  test('a piece the root draws joins it only while no other file uses it', () => {
    const source = `export function PaneArea({ children }) { return <div>{children}<PaneBar /></div>; }
export function PaneBar() { return <i>bar</i>; }`;
    assert.deepEqual(scanOf({ 'src/pane.tsx': source }).names, ['PaneArea']);
    assert.deepEqual(scanOf({ 'src/pane.tsx': source, 'src/Top.tsx': "import { PaneBar } from './pane';\nexport const Top = () => <header><PaneBar /></header>;" }).names, ['PaneArea', 'PaneBar', 'Top']);
  });

  test('neighbors with nothing in common but a file or a word stay components', () => {
    const source = `import * as P from 'prim';
import * as O from 'other-kit';
export function ToolGroup({ ...props }) { return <P.Group {...props} />; }
export function ToolDial({ ...props }) { return <O.Dial {...props} />; }
export function Meter({ ...props }) { return <P.Meter {...props} />; }`;
    assert.deepEqual(scanOf({ 'src/tools.tsx': source }).names, ['Meter', 'ToolDial', 'ToolGroup']);
  });
});

describe('what goes inside an example', () => {
  const pop = (inside) => `import * as P from 'prim';
import type { ReactNode } from 'react';
export function Pop({ trigger, title }: { trigger: ReactNode; title: string }) { return <P.Root>${inside}<P.Content>{title}</P.Content></P.Root>; }`;

  test('a prop the component slots into gets one real element', () => {
    for (const inside of ['<P.Trigger asChild>{trigger}</P.Trigger>', '<P.Trigger render={trigger} />']) assert.match(scanOf({ 'src/Pop.tsx': pop(inside) }).demo('Pop').flat, /trigger=\{<button type="button">Open<\/button>\}/);
    assert.match(scanOf({ 'src/Pop.tsx': pop('<P.Trigger>{trigger}</P.Trigger>') }).demo('Pop').flat, /trigger="/);
  });

  test('slotted children are an element too, and no example replaces them with text', () => {
    const { flat, spec } = scanOf({ 'src/Tip.tsx': `import * as P from 'prim';
import type { ReactNode } from 'react';
export function Tip({ label, children }: { label: string; children: ReactNode }) { return <P.Root><P.Trigger asChild>{children}</P.Trigger><P.Content>{label}</P.Content></P.Root>; }` }).demo('Tip');
    assert.match(flat, /\{props\.children \?\? <button type="button">Open<\/button>\}/);
    assert.ok(spec.examples.every((e) => !('children' in e.props)));
  });

  test('a wrapper that only spreads its props takes the text the app gives it', () => {
    const source = (name) => `import { Thing } from 'prim';\nexport function ${name}({ ...props }: React.ComponentProps<typeof Thing.Root>) { return <Thing.Root {...props} />; }`;
    const use = (name, inside) => `import { ${name} } from './Part';\nexport const Page = () => <main><${name}>${inside}</${name}></main>;`;
    assert.match(scanOf({ 'src/Part.tsx': source('Caption'), 'src/Page.tsx': use('Caption', 'Due Friday') }).demo('Caption').flat, /\?\? "Due Friday"/);
    assert.match(scanOf({ 'src/Part.tsx': source('Caption'), 'src/Page.tsx': use('Caption', '<input /> Members only') }).demo('Caption').flat, /\?\? "Members only"/);
    assert.match(scanOf({ 'src/Part.tsx': source('Toggle') }).demo('Toggle').flat, /<Toggle .*props\.children \?\? "/);
    const line = scanOf({ 'src/Part.tsx': source('Separator') }).demo('Separator').flat;
    assert.match(line, /inlineSize: '24rem'.*<Separator \{\.\.\.\(props as Props\)\} \/>/);
  });
});
