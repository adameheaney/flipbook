import { TMP } from './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scanRepo } from '../server/scan/scan.js';
import { transplant } from '../server/port/transplant.js';
import { sourceOf } from '../server/port/source.js';

const prepareSource = async (repo, scan, ids, _index, options) => ids.map((id) => sourceOf(repo, scan, id, options));

const bigTable = Array.from({ length: 4000 }, (_, i) => `  "--k-token-${i}",`).join('\n');

const FILES = {
  'package.json': JSON.stringify({ name: 'barrel-app', dependencies: { react: '^19.0.0' } }),
  'src/lib/index.ts': `export const version = '1';
export * from './tokens';
export { default as Spacer } from './spacer';
export { fmt as formatIt } from './fmt';
export * from './nested';
`,
  'src/lib/tokens.ts': `export const tokenNames = [
${bigTable}
];
export const motion = { ms: { fast: 120 } };
`,
  'src/lib/spacer.ts': `export default function spacer(n: number) {
  return n * 4;
}
`,
  'src/lib/fmt.ts': `export const fmt = (n: number) => n.toFixed(1);
export const other = 2;
`,
  'src/lib/nested.ts': `export { clamp } from './math';
`,
  'src/lib/math.ts': `export const clamp = (n: number) => Math.max(0, n);
export const unused = 3;
`,
  'src/ui/Meter.tsx': `import { motion as motionTokens, Spacer, formatIt, clamp } from '../lib';
export function Meter({ value }: { value: number }) {
  return <div style={{ width: Spacer(clamp(value)), transition: \`width \${motionTokens.ms.fast}ms\` }}>{formatIt(value)}</div>;
}
`,
  'src/deep/d.ts': `export const x = 1;
export const y = 2;
export const z = 3;
`,
  'src/deep/c.ts': `import { y } from './d';
export const fromC = () => y + 1;
`,
  'src/deep/b.ts': `import { fromC } from './c';
export const fromB = () => fromC() + 1;
`,
  'src/deep/a.ts': `import { fromB } from './b';
export const fromA = () => fromB() + 1;
`,
  'src/ui/Deep.tsx': `import { fromA } from '../deep/a';
import { x } from '../deep/d';
export function Deep() {
  return <span>{fromA() + x}</span>;
}
`,
  'src/lib/whole.ts': `export const all = [
${bigTable}
];
`,
  'src/ui/Whole.tsx': `import * as w from '../lib/whole';
export function Whole() {
  return <span>{w.all.length}</span>;
}
`,
  'src/App.tsx': `import { Meter } from './ui/Meter';
import { Deep } from './ui/Deep';
import { Whole } from './ui/Whole';
export function App() {
  return <main><Meter value={2} /><Deep /><Whole /></main>;
}
`,
};

const dir = path.join(TMP, 'barrel-repo');
for (const [rel, text] of Object.entries(FILES)) {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
}
const scan = scanRepo(dir);
const flipbookNames = Object.fromEntries(scan.components.map((c) => [c.id, c.name]));

const port = async (id) => {
  const component = scan.components.find((c) => c.id === id);
  assert.ok(component, `${id} is in the scan`);
  const [input] = await prepareSource(dir, scan, [id], new Map(), { flipbookNames, maxBytes: 1024 * 1024 });
  const result = transplant(input, { name: component.name, kind: 'component', component, flipbookNames });
  return { input, result, file: (p) => input.files.find((f) => f.path === p) };
};

test('a name imported through a barrel brings the module that defines it, sliced to that name', async () => {
  const { input, file } = await port('src/ui/Meter.tsx#Meter');
  const tokens = file('src/lib/tokens.ts');
  assert.ok(tokens, 'tokens.ts is included although it is larger than 60 KB');
  assert.match(tokens.text, /export const motion/);
  assert.doesNotMatch(tokens.text, /tokenNames/);
  assert.match(file('src/lib/math.ts').text, /clamp/);
  assert.doesNotMatch(file('src/lib/math.ts').text, /unused/);
  assert.doesNotMatch(file('src/lib/fmt.ts').text, /other/);
  assert.ok(!input.files.some((f) => f.path === 'src/lib/nested.ts'), 'a barrel whose names all resolved is left out');
});

test('a renamed re-export is bridged so the transplant inlines it', async () => {
  const { result, file } = await port('src/ui/Meter.tsx#Meter');
  const bridge = file('src/lib/index.ts');
  assert.ok(bridge, 'the renaming barrel is kept as a bridge');
  assert.match(bridge.text, /import \{ default as Spacer \} from '\.\/spacer\.ts';/);
  assert.match(bridge.text, /import \{ fmt as formatIt \} from '\.\/fmt\.ts';/);
  assert.doesNotMatch(bridge.text, /version|export \*/);
  assert.deepEqual(result.flags.filter((f) => f.blocks), []);
});

test('a file past the depth limit still widens the slice of a module already included', async () => {
  const { result, file } = await port('src/ui/Deep.tsx#Deep');
  const d = file('src/deep/d.ts');
  assert.match(d.text, /export const x/);
  assert.match(d.text, /export const y/);
  assert.doesNotMatch(d.text, /export const z/);
  assert.deepEqual(result.flags.filter((f) => f.blocks), []);
});

test('a file larger than 60 KB that would be included whole is still left out', async () => {
  const { input } = await port('src/ui/Whole.tsx#Whole');
  assert.ok(!input.files.some((f) => f.path === 'src/lib/whole.ts'));
  assert.ok(input.skipped.some((x) => x.path === 'src/lib/whole.ts' && /larger than 60 KB/.test(x.reason)));
});
