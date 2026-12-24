import { TMP } from './setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { transplant } from '../server/port/transplant.js';
import { sourceOf } from '../server/port/source.js';

const prepareSource = async (repo, scan, ids, _index, options) => ids.map((id) => sourceOf(repo, scan, id, options));

const FIXTURE = path.resolve(import.meta.dirname, 'fixtures/tw-app');
const ID = (file, name) => `${file}#${name}`;
const BUTTON = ID('src/components/ui/Button.tsx', 'Button');
const BADGE = ID('src/components/ui/Badge.tsx', 'default');
const CARD = ID('src/components/ui/Card.tsx', 'Card');
const AVATAR = ID('src/components/profile/Avatar.tsx', 'Avatar');
const SETTINGS = ID('src/pages/Settings.tsx', 'default');

const comp = (id, name, extra = {}) => ({
  id,
  name,
  file: id.split('#')[0],
  exportName: id.split('#')[1],
  role: 'component',
  props: [],
  styling: ['tailwind'],
  uses: [],
  usage: 1,
  styles: [],
  depth: 0,
  bytes: 0,
  ...extra,
});

const scanOf = (root, over = {}) => ({
  root,
  at: 0,
  stack: { react: true, tailwind: 'v4', cssModules: true, plainCss: false, cssInJs: [], router: null },
  cssEntries: ['src/index.css'],
  components: [
    comp(BUTTON, 'Button', { usage: 3 }),
    comp(BADGE, 'Badge', { exportName: 'default' }),
    comp(CARD, 'Card', { uses: [BUTTON, BADGE], depth: 1 }),
    comp(AVATAR, 'Avatar', { styling: ['css-module'], styles: ['src/components/profile/Avatar.module.css'] }),
    comp(SETTINGS, 'Settings', { role: 'page', styling: ['tailwind', 'inline'], uses: [BUTTON] }),
  ],
  order: [BUTTON, BADGE, AVATAR, CARD, SETTINGS],
  shell: null,
  skipped: [],
  truncated: false,
  ...over,
});

let copies = 0;
function copyFixture() {
  const dir = path.join(TMP, `tw-copy-${copies++}`);
  fs.cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}

describe('prepareSource: Button', async () => {
  const [btn] = await prepareSource(FIXTURE, scanOf(FIXTURE), [BUTTON]);

  test('brings the component, its helpers and nothing else', () => {
    assert.deepEqual(
      btn.files.map((f) => [f.path, f.role]),
      [
        ['src/components/ui/Button.tsx', 'component'],
        ['src/lib/utils.ts', 'helper'],
        ['src/components/ui/button-variants.ts', 'helper'],
      ],
    );
    assert.equal(btn.name, 'Button');
    assert.deepEqual(btn.uses, []);
  });

});

test('helpers are found through the scan\'s resolver: relative and aliased imports', async () => {
  const [btn] = await prepareSource(FIXTURE, scanOf(FIXTURE), [BUTTON]);
  assert.deepEqual(btn.files.map((f) => f.path).sort(), ['src/components/ui/Button.tsx', 'src/components/ui/button-variants.ts', 'src/lib/utils.ts']);
});

test('an ESM import written with .js finds the .ts file the scan resolves', async () => {
  const dir = copyFixture();
  const file = path.join(dir, 'src/components/ui/Button.tsx');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace("from './button-variants';", "from './button-variants.js';"));
  const [btn] = await prepareSource(dir, scanOf(dir), [BUTTON], new Map());
  assert.ok(btn.files.some((f) => f.path === 'src/components/ui/button-variants.ts'));
  assert.ok(!btn.skipped.some((s) => /button-variants/.test(s.path)));
});

describe('prepareSource: Badge, Card, Avatar, Settings', () => {

  test('Card lists the components it uses ', async () => {
    const [card] = await prepareSource(FIXTURE, scanOf(FIXTURE), [CARD]);
    assert.deepEqual(card.uses, [
      { name: 'Button', flipbook: 'Button' },
      { name: 'Badge', flipbook: 'Badge' },
    ]);
  });

});

describe('budget', () => {
  test('drops the helpers furthest and biggest first, lists them, keeps the component', async () => {
    const dir = copyFixture();
    const big = `export const filler = '${'x'.repeat(6000)}';\n`;
    fs.writeFileSync(path.join(dir, 'src/lib/deep.ts'), big);
    fs.writeFileSync(path.join(dir, 'src/lib/utils.ts'), `import { filler } from './deep';\n${fs.readFileSync(path.join(dir, 'src/lib/utils.ts'), 'utf8').replace('twMerge(clsx(inputs))', 'twMerge(clsx(inputs), filler.slice(0, 0))')}`);
    const scan = scanOf(dir);
    const bytes = (port) => port.files.reduce((n, f) => n + Buffer.byteLength(f.text), 0);

    const [all] = await prepareSource(dir, scan, [BUTTON], new Map());
    assert.deepEqual(all.files.map((f) => f.path), ['src/components/ui/Button.tsx', 'src/lib/utils.ts', 'src/lib/deep.ts', 'src/components/ui/button-variants.ts']);

    const [trimmed] = await prepareSource(dir, scan, [BUTTON], new Map(), { maxBytes: bytes(all) - 3000 });
    assert.deepEqual(trimmed.files.map((f) => f.path), ['src/components/ui/Button.tsx', 'src/lib/utils.ts', 'src/components/ui/button-variants.ts']);
    assert.deepEqual(trimmed.skipped.filter((s) => /left out/.test(s.reason)).map((s) => s.path), ['src/lib/deep.ts']);
    assert.ok(bytes(trimmed) <= bytes(all) - 3000);

    const [tight] = await prepareSource(dir, scan, [BUTTON], new Map(), { maxBytes: 1 });
    assert.deepEqual(tight.files.map((f) => f.path), ['src/components/ui/Button.tsx']);
    assert.equal(tight.skipped.filter((s) => /left out/.test(s.reason)).length, 3);
  });
});

test('an id that is not in the scan, and a file that cannot be read, come back with a reason', async () => {
  const dir = copyFixture();
  fs.rmSync(path.join(dir, 'src/components/ui/Badge.tsx'));
  const [missing, gone] = await prepareSource(dir, scanOf(dir), ['nope.tsx#X', BADGE], new Map());
  assert.deepEqual(missing.skipped, [{ path: 'nope.tsx#X', reason: 'not in the scan' }]);
  assert.deepEqual(gone.files, []);
  assert.equal(gone.skipped[0].path, 'src/components/ui/Badge.tsx');
});

describe('what a port carries from the app stylesheet and its helpers', () => {
  const TOAST = ID('src/components/ui/Toast.tsx', 'Toast');
  const setUp = () => {
    const dir = copyFixture();
    fs.appendFileSync(path.join(dir, 'src/index.css'), '\n@utility tone-ok {\n  --tone: #0a7f3f;\n}\n@utility tone-bad {\n  --tone: #c0392b;\n}\n@utility bg-glass {\n  backdrop-filter: blur(8px);\n}\n@keyframes toast-timer { from { transform: scaleX(1); } to { transform: scaleX(0); } }\n@keyframes unused-spin { to { rotate: 1turn; } }\n');
    fs.writeFileSync(path.join(dir, 'src/components/ui/Icons.tsx'), "export { X as CloseIcon } from 'lucide-react';\nexport { Plus as AddIcon, Trash2 as DeleteIcon } from 'lucide-react';\n");
    fs.writeFileSync(path.join(dir, 'src/components/ui/Toast.tsx'), [
      "import { CloseIcon, AddIcon } from './Icons';",
      "const slide = (on: boolean) => (on ? 'transition-[transform] duration-200' : '');",
      "function sized(on: boolean) {\n  return on ? 'w-4' : 'w-2';\n}",
      "export function Toast({ tone = 'ok', on = false, ms = 3000 }: { tone?: 'ok' | 'bad'; on?: boolean; ms?: number }) {",
      '  return (',
      '    <div className={`tone-${tone} rounded-card`}>',
      '      <span className={slide(on)} style={{ animation: `toast-timer ${ms}ms linear forwards` }} />',
      '      <b className={`size-${ms}`} aria-label="unused-spin" />',
      '      <i className={`bg-${tone} ${sized(on)}`} />',
      '      <CloseIcon />',
      '      <AddIcon />',
      '    </div>',
      '  );',
      '}',
      '',
    ].join('\n'));
    const scan = scanOf(dir);
    scan.components.push(comp(TOAST, 'Toast'));
    return { dir, scan };
  };

  test('a file that only renames package exports resolves to the package, with only the names used', async () => {
    const { dir, scan } = setUp();
    const [input] = await prepareSource(dir, scan, [TOAST], new Map());
    const r = transplant(input, { name: 'Toast', component: scan.components.at(-1) });
    assert.match(r.files['Toast.tsx'], /import \{ X as CloseIcon, Plus as AddIcon \} from 'lucide-react';/);
    assert.doesNotMatch(r.files['Toast.tsx'], /Trash2|DeleteIcon/);
    assert.ok(!r.flags.some((f) => f.rule === 'unresolved-import'), JSON.stringify(r.flags));
  });
});
