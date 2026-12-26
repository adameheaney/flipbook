import { ROOT, put, read, resetRoot } from './setup.js';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import * as A from '../server/artifacts.js';

const KNOBS = [
  { id: 'speed', label: 'Speed', type: 'range', min: 100, max: 2000, step: 50, unit: 'ms', default: 300 },
  { id: 'shape', label: 'Shape', type: 'select', options: [{ label: 'Pill', value: '999px' }, { label: 'Square', value: '4px' }], default: '999px' },
];

function chip() {
  S.createArtifact('component', 'Chip');
  S.saveSpec('component', 'Chip', { ...S.getArtifact('component', 'Chip').spec, status: 'approved', knobs: KNOBS });
  put('components/Chip/Chip.tsx', 'export const Chip = () => null;\n');
  put('components/Chip/Chip.css', '.ds-chip {\n  --knob-speed: 300ms;\n  --knob-shape: 999px;\n  transition: color var(--knob-speed);\n}\n');
}

describe('saveKnobs', () => {
  beforeEach(() => {
    resetRoot();
    fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  });

  test('writes tuned values into the CSS and makes them the knobs defaults', () => {
    chip();
    const { tuned } = A.saveKnobs('component', 'Chip', { speed: 600, shape: '4px' });
    assert.deepEqual(tuned, ['Speed: 600ms', 'Shape: Square']);
    const css = read('components/Chip/Chip.css');
    assert.match(css, /--knob-speed: 600ms;/);
    assert.match(css, /--knob-shape: 4px;/);
    assert.match(css, /transition: color var\(--knob-speed\);/, 'uses of the knob are left alone');
    const knobs = S.getArtifact('component', 'Chip').spec.knobs;
    assert.equal(knobs[0].default, 600);
    assert.equal(knobs[1].default, '4px');
  });

  test('ignores values a knob does not accept, unknown knobs and unchanged values', () => {
    chip();
    const before = read('components/Chip/Chip.css');
    const { tuned } = A.saveKnobs('component', 'Chip', { speed: 99999, shape: 'red; } body { color: red', other: 5 });
    assert.deepEqual(tuned, []);
    assert.equal(read('components/Chip/Chip.css'), before);
    assert.deepEqual(A.saveKnobs('component', 'Chip', { speed: 300 }).tuned, [], 'the saved value is not a change');
  });

  test('refuses a component without approved code', () => {
    S.createArtifact('component', 'Draft');
    assert.throws(() => A.saveKnobs('component', 'Draft', { speed: 600 }), (e) => e.status === 400);
  });

  test('is one step that Undo takes back (saving knobs)', async () => {
    chip();
    const before = read('components/Chip/Chip.css');
    await H.track('Saved the tuning of Chip', () => A.saveKnobs('component', 'Chip', { speed: 600 }));
    assert.match(read('components/Chip/Chip.css'), /600ms/);
    H.undo();
    assert.equal(read('components/Chip/Chip.css'), before);
    assert.equal(S.getArtifact('component', 'Chip').spec.knobs[0].default, 300);
  });
});

function tag() {
  S.createArtifact('component', 'Tag');
  S.saveSpec('component', 'Tag', { ...S.getArtifact('component', 'Tag').spec, status: 'approved', description: 'A Tag.' });
  put('components/Tag/Tag.tsx', "import './Tag.css';\nexport type TagProps = { label: string };\nexport function Tag({ label }: TagProps) {\n  return <span className=\"ds-tag ds-tag-dot\">{label}</span>;\n}\n");
  put('components/Tag/Tag.css', '.ds-tag { color: var(--color-bg); }\n.ds-tag-dot { inline-size: 4px; }\n.ds-tagline { color: red; }\n');
  put('components/Tag/Tag.demo.tsx', "import { Tag } from './Tag';\nexport default function Demo(props: any) {\n  return <Tag label=\"Tags\" {...props} />;\n}\n");
}

describe('deleteArtifact and renameArtifact', () => {
  beforeEach(() => {
    resetRoot();
    fs.rmSync(path.join(ROOT, 'runs', '.history'), { recursive: true, force: true });
  });

  test('delete removes the folder, and Undo brings every file back', async () => {
    tag();
    const before = ['Tag.tsx', 'Tag.css', 'Tag.demo.tsx', 'spec.json'].map((f) => read(`components/Tag/${f}`));
    await H.track('Deleted component Tag', () => A.deleteArtifact('component', 'Tag'));
    assert.equal(fs.existsSync(path.join(ROOT, 'components', 'Tag')), false);
    assert.equal(S.listArtifacts().length, 0);
    H.undo();
    assert.deepEqual(['Tag.tsx', 'Tag.css', 'Tag.demo.tsx', 'spec.json'].map((f) => read(`components/Tag/${f}`)), before);
    assert.equal(S.getArtifact('component', 'Tag').spec.status, 'approved');
  });

  test('rename moves the files and renames the component in its code', async () => {
    tag();
    await H.track('Renamed Tag to Label', () => A.renameArtifact('component', 'Tag', 'Label'));
    assert.equal(fs.existsSync(path.join(ROOT, 'components', 'Tag')), false);
    assert.deepEqual(fs.readdirSync(path.join(ROOT, 'components', 'Label')).sort(), ['Label.css', 'Label.demo.tsx', 'Label.tsx', 'spec.json']);
    const tsx = read('components/Label/Label.tsx');
    assert.match(tsx, /import '\.\/Label\.css';/);
    assert.match(tsx, /export type LabelProps/);
    assert.match(tsx, /export function Label\(\{ label \}: LabelProps\)/);
    assert.match(tsx, /className="ds-label ds-label-dot"/);
    assert.match(read('components/Label/Label.css'), /\.ds-label \{[\s\S]*\.ds-label-dot[\s\S]*\.ds-tagline/, 'a longer class that only starts the same is left alone');
    assert.match(read('components/Label/Label.demo.tsx'), /import \{ Label \} from '\.\/Label';[\s\S]*label="Tags"/, 'text that only contains the name is left alone');
    assert.equal(S.getArtifact('component', 'Label').spec.name, 'Label');
    H.undo();
    assert.equal(fs.existsSync(path.join(ROOT, 'components', 'Label')), false);
    assert.match(read('components/Tag/Tag.tsx'), /export function Tag/);
  });

  test('rename takes the rounds of the item along, so an old variant can still be approved', () => {
    tag();
    S.saveRun({ id: 'r1', kind: 'component', name: 'Tag', createdAt: '2026-01-01T00:00:00Z', variants: [{ id: 'a', status: 'ready' }] });
    put('runs/r1/a/Tag.tsx', "import './Tag.css';\nexport function Tag() { return <span className=\"ds-tag\" />; }\n");
    put('runs/r1/a/Tag.css', '.ds-tag { color: red; }\n');
    put('runs/r1/a/spec.json', { description: 'Tag' });
    S.saveRun({ id: 'r2', kind: 'component', name: 'Other', createdAt: '2026-01-01T00:00:00Z', variants: [{ id: 'a', status: 'ready' }] });
    A.renameArtifact('component', 'Tag', 'Label');
    assert.equal(S.getRun('r1').name, 'Label');
    assert.equal(S.getRun('r2').name, 'Other');
    assert.deepEqual(S.listRuns('component', 'Label').map((r) => r.id), ['r1']);
    assert.deepEqual(fs.readdirSync(path.join(ROOT, 'runs', 'r1', 'a')).sort(), ['Label.css', 'Label.tsx', 'spec.json']);
    assert.match(read('runs/r1/a/Label.tsx'), /import '\.\/Label\.css';\nexport function Label\(\) \{ return <span className="ds-label" \/>; \}/);
    S.approveVariant('r1', 'a');
    assert.equal(S.getArtifact('component', 'Label').spec.approvedFrom.run, 'r1');
  });

  test('refuses what would break something or could not be undone', () => {
    tag();
    S.createArtifact('page', 'Home');
    S.saveSpec('page', 'Home', { ...S.getArtifact('page', 'Home').spec, uses: { components: ['Tag'] } });
    assert.throws(() => A.deleteArtifact('component', 'Tag'), (e) => e.status === 409 && /Home is built from Tag/.test(e.message));
    S.saveRun({ id: 'g2', kind: 'page', name: 'Home', createdAt: 'x', variants: [{ id: 'a', status: 'generating' }] });
    assert.throws(() => A.renameArtifact('component', 'Tag', 'Label'), (e) => e.status === 409 && /Home is being written by your agent/.test(e.message));
    fs.rmSync(path.join(ROOT, 'pages', 'Home'), { recursive: true });

    assert.throws(() => A.renameArtifact('component', 'Tag', 'tag'), (e) => e.status === 400);
    assert.throws(() => A.renameArtifact('component', 'Tag', '../Evil'), (e) => e.status === 400);
    assert.throws(() => A.deleteArtifact('component', '..'), (e) => e.status === 400);
    assert.throws(() => A.deleteArtifact('component', 'Missing'), (e) => e.status === 404);
    S.createArtifact('component', 'Other');
    assert.throws(() => A.renameArtifact('component', 'Tag', 'Other'), (e) => e.status === 409);

    put('components/Tag/photo.png', 'not text');
    assert.throws(() => A.deleteArtifact('component', 'Tag'), (e) => e.status === 409 && /photo\.png/.test(e.message));
    assert.ok(fs.existsSync(path.join(ROOT, 'components', 'Tag', 'Tag.tsx')));
  });

  test('refuses while a round of it is generating', () => {
    tag();
    S.saveRun({ id: 'g1', kind: 'component', name: 'Tag', createdAt: 'x', variants: [{ id: 'a', status: 'generating' }] });
    assert.throws(() => A.deleteArtifact('component', 'Tag'), (e) => e.status === 409);
  });

  test('rename updates the scenes built from it in the same step, and one Undo puts all of it back', async () => {
    tag();
    S.createArtifact('component', 'TagList');
    S.createArtifact('page', 'Home');
    S.saveSpec('page', 'Home', { ...S.getArtifact('page', 'Home').spec, status: 'approved', uses: { components: ['Tag', 'TagList'] } });
    const homeTsx = "import { Tag, type TagProps } from '@ds/Tag/Tag';\nimport { TagList } from '@ds/TagList/TagList';\nimport './Home.css';\nexport function Home() {\n  const p: TagProps = { label: 'Tag the post' };\n  return <main><Tag {...p} /><TagList /></main>;\n}\n";
    const homeCss = '.ds-home .ds-tag { margin: 0; }\n.ds-home .ds-tag-dot { inline-size: 6px; }\n.ds-tag-list { gap: 4px; }\n';
    put('pages/Home/Home.tsx', homeTsx);
    put('pages/Home/Home.css', homeCss);
    put('pages/Home/Home.demo.tsx', "import { Home } from './Home';\nexport default function Demo() {\n  return <Home />;\n}\n");
    const out = await H.track('Renamed Tag to Label', () => A.renameArtifact('component', 'Tag', 'Label'));
    assert.deepEqual(out.updated, ['Home']);
    const tsx = read('pages/Home/Home.tsx');
    assert.match(tsx, /import \{ Label as Tag, type LabelProps as TagProps \} from '@ds\/Label\/Label';/);
    assert.match(tsx, /import \{ TagList \} from '@ds\/TagList\/TagList';/, 'another component whose name starts the same is left alone');
    assert.match(tsx, /label: 'Tag the post'/, 'text is left alone');
    assert.match(tsx, /<Tag \{\.\.\.p\} \/><TagList \/>/, 'the code body is left alone');
    assert.equal(read('pages/Home/Home.css'), '.ds-home .ds-label { margin: 0; }\n.ds-home .ds-label-dot { inline-size: 6px; }\n.ds-tag-list { gap: 4px; }\n');
    assert.deepEqual(S.getArtifact('page', 'Home').spec.uses.components, ['Label', 'TagList']);
    H.undo();
    assert.equal(read('pages/Home/Home.tsx'), homeTsx);
    assert.equal(read('pages/Home/Home.css'), homeCss);
    assert.deepEqual(S.getArtifact('page', 'Home').spec.uses.components, ['Tag', 'TagList']);
    assert.ok(fs.existsSync(path.join(ROOT, 'components', 'Tag', 'Tag.tsx')));
  });

  test('rename reads each round a few times however many designs use the component, and still refuses while one of those is being written', () => {
    put('components/Tag/spec.json', JSON.stringify({ name: 'Tag', kind: 'component', status: 'approved' }));
    put('components/Tag/Tag.tsx', 'export const Tag = () => null;\n');
    const uses = "import { Tag } from '@ds/Tag/Tag';\n";
    for (const name of ['One', 'Two', 'Three', 'Four']) {
      put(`components/${name}/spec.json`, JSON.stringify({ name, kind: 'component', status: 'approved', uses: { components: ['Tag'] } }));
      put(`components/${name}/${name}.tsx`, `${uses}export const ${name} = () => <Tag />;\n`);
    }
    put('runs/r1/a/Panel.tsx', `${uses}export const Panel = () => <Tag />;\n`);
    S.saveRun({ id: 'r1', kind: 'component', name: 'Panel', createdAt: 'x', variants: [{ id: 'a', status: 'ready' }] });
    const real = fs.readFileSync;
    let reads = 0;
    fs.readFileSync = (at, ...rest) => {
      if (String(at).endsWith('Panel.tsx')) reads += 1;
      return real(at, ...rest);
    };
    try {
      A.renameArtifact('component', 'Tag', 'Label');
    } finally {
      fs.readFileSync = real;
    }
    assert.ok(reads <= 4, `read ${reads} times`);
    assert.match(read('runs/r1/a/Panel.tsx'), /@ds\/Label\/Label/);
    S.saveRun({ id: 'r2', kind: 'component', name: 'Three', createdAt: 'x', variants: [{ id: 'a', status: 'generating' }] });
    assert.throws(() => A.renameArtifact('component', 'Label', 'Tag'), (e) => e.status === 409 && /Three is being written/.test(e.message));
  });

  test('renameImportsIn and renameClassesIn', () => {
    assert.equal(A.renameImportsIn("import { Badge } from '@ds/Badge/Badge';", 'Badge', 'Pill'), "import { Pill as Badge } from '@ds/Pill/Pill';");
    assert.equal(A.renameImportsIn('import type { BadgeTone as Tone } from "@ds/Badge/Badge";', 'Badge', 'Pill'), 'import type { PillTone as Tone } from "@ds/Pill/Pill";');
    assert.equal(A.renameImportsIn("import { Pill as Badge } from '@ds/Pill/Pill';", 'Pill', 'Badge'), "import { Badge } from '@ds/Badge/Badge';");
    assert.equal(A.renameImportsIn("import * as B from '@ds/Badge/Badge';", 'Badge', 'Pill'), "import * as B from '@ds/Pill/Pill';");
    assert.equal(A.renameClassesIn('.ds-badge, .ds-badge-dot, .ds-badges, .ds-badge-group-x', 'Badge', 'Pill', ['BadgeGroup']), '.ds-pill, .ds-pill-dot, .ds-badges, .ds-badge-group-x');
  });

  test('renameInCode leaves what comes from the app alone', () => {
    const code = "import { OrdersRow, type Orders as Shape } from '@app/src/orders/OrdersRow';\nimport { Orders } from '@app/src/Orders';\nconst OrdersBar = () => <OrdersRow><Orders /></OrdersRow>;\n";
    assert.equal(A.renameInCode(code, 'Orders', 'Sales'), "import { OrdersRow, type Orders as Shape } from '@app/src/orders/OrdersRow';\nimport { Orders as Sales } from '@app/src/Orders';\nconst SalesBar = () => <OrdersRow><Sales /></OrdersRow>;\n");
  });

  test('renameInCode', () => {
    assert.equal(A.renameInCode('BadgeProps Badge Badges ds-badge-x ds-badges', 'Badge', 'Pill'), 'PillProps Pill Badges ds-pill-x ds-badges');
    assert.equal(A.renameInCode('.ds-text-button {}', 'TextButton', 'LinkButton'), '.ds-link-button {}');
  });
});

test('renaming leaves another item whose name starts the same way alone', () => {
  const code = "import { PricingCard } from '@ds/PricingCard/PricingCard';\nexport function Pricing(props: PricingProps) { return <div className=\"ds-pricing ds-pricing-card\"><PricingCard /></div>; }";
  const out = A.renameInCode(code, 'Pricing', 'Plans', ['Pricing', 'PricingCard']);
  assert.match(out, /@ds\/PricingCard\/PricingCard/);
  assert.match(out, /<PricingCard \/>/);
  assert.match(out, /export function Plans\(props: PlansProps\)/);
  assert.match(out, /"ds-plans ds-pricing-card"/);
  assert.match(A.renameInCode('type BadgeProps = {}; .ds-badge-dot {}', 'Badge', 'Pill'), /PillProps = \{\}; \.ds-pill-dot/);
});

test('renaming a component reaches the scene built from it when a component shares the scene\'s name', () => {
  resetRoot();
  tag();
  S.createArtifact('component', 'Orders');
  put('components/Orders/Orders.tsx', 'export const Orders = () => null;\n');
  S.createArtifact('page', 'Orders');
  S.saveSpec('page', 'Orders', { ...S.getArtifact('page', 'Orders').spec, uses: { components: ['Tag'] } });
  put('pages/Orders/Orders.tsx', "import { Tag } from '@ds/Tag/Tag';\nexport const Orders = () => <Tag label=\"New\" />;\n");
  A.renameArtifact('component', 'Tag', 'Label');
  assert.match(read('pages/Orders/Orders.tsx'), /@ds\/Label\/Label/);
  assert.deepEqual(S.getArtifact('page', 'Orders').spec.uses.components, ['Label']);
});

test('approving with a knob value out of its range is refused before anything is written', () => {
  resetRoot();
  S.createArtifact('component', 'Chip');
  put('runs/r1/run.json', { id: 'r1', kind: 'component', name: 'Chip', brief: 'x', createdAt: new Date().toISOString(), variants: [{ id: 'a', status: 'ready', warnings: [] }] });
  put('runs/r1/a/Chip.tsx', 'export const Chip = () => null;\n');
  put('runs/r1/a/Chip.css', '.ds-chip {\n  --knob-speed: 300ms;\n  --knob-shape: 999px;\n}\n');
  put('runs/r1/a/spec.json', { name: 'Chip', kind: 'component', knobs: KNOBS });
  assert.throws(() => S.approveVariant('r1', 'a', { speed: 99999, shape: '4px' }), (e) => e.status === 400 && /speed takes at least 100 and at most 2000, not 99999\. Nothing was approved/.test(e.message));
  assert.throws(() => S.approveVariant('r1', 'a', { shape: '5px' }), /shape takes one of /);
  assert.equal(fs.existsSync(path.join(ROOT, 'components/Chip/Chip.css')), false);
  assert.equal(S.getStoredRun('r1').approved, undefined);
  assert.deepEqual(S.approveVariant('r1', 'a', { speed: 300, shape: '4px' }).tuned, ['Shape: Square']);
});
