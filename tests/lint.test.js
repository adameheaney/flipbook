import { resetRoot, put } from './setup.js';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sampleFiles } from './fixtures/sample.js';
import { lintFiles, BREAKS, RENDER_RULES, brokenStroke, iconsReady, isCurrentFinding, currentFindings, nearestToken } from '../server/checks/lint.js';

before(async () => {
  resetRoot();
  await iconsReady;
});
const rules = (files) => lintFiles(files).map((w) => `${w.rule}: ${w.text}`);
const ruleIds = (files) => lintFiles(files).map((w) => w.rule);

describe('unknown tokens', () => {
  test('passes defined tokens and local --_ properties declared in the file', () => {
    assert.deepEqual(rules({ 'A.css': '.a { --_pad: var(--space-2); padding: var(--_pad); color: var(--color-accent); }' }), []);
  });
  test('flags a token that is not in tokens.json', () => {
    assert.deepEqual(rules({ 'A.css': '.a { color: var(--color-brand); }' }), ['unknown-token: --color-brand is not a defined token']);
  });
  test('suggests the closest token, by its ending or a near spelling, and nothing when none is close', () => {
    assert.deepEqual(rules({ 'A.css': '.a { color: var(--color-acent); }' }), ['unknown-token: --color-acent is not a defined token: did you mean --color-accent?']);
    const flat = ['focus-ring-width', 'focus-ring-offset', 'color-text', 'font-size-3xl'].map((name) => ({ name }));
    assert.equal(nearestToken('ring-width', flat), 'focus-ring-width');
    assert.equal(nearestToken('color-txt', flat), 'color-text');
    assert.equal(nearestToken('totally-new', flat), null);
  });
});

test('other files are not linted, and the file name is reported', () => {
  assert.deepEqual(lintFiles({ 'notes.md': '#fff 200ms' }), []);
  assert.equal(lintFiles({ 'Chip.css': '.a { color: var(--color-nope); }' })[0].file, 'Chip.css');
});

describe('imports that cannot render', () => {
  test('flags an icon lucide-react does not have', () => {
    const found = lintFiles({ 'A.tsx': 'import { Check, TrashCanFancy, type LucideIcon } from "lucide-react";\nimport type { LucideProps } from "lucide-react";' });
    assert.deepEqual(found.map((w) => w.rule), ['unknown-icon']);
    assert.match(found[0].text, /TrashCanFancy/);
  });
  test('passes real icons, aliases and the type exports', () => {
    assert.deepEqual(ruleIds({ 'A.tsx': "import { Check, X as Close, LucideIcon } from 'lucide-react';" }), []);
  });
  test('flags a component that is not in the workspace, and passes one that is', () => {
    put('components/Button/Button.tsx', 'export function Button() { return null; }');
    const found = lintFiles({ 'A.tsx': 'import { Button } from "@ds/Button/Button";\nimport { Switch } from "@ds/Switch/Switch";' });
    assert.deepEqual(found.map((w) => w.rule), ['unknown-component']);
    assert.match(found[0].text, /Switch/);
  });
  test('both count as breaking, the token rules do not', () => {
    assert.ok(BREAKS.has('unknown-icon') && BREAKS.has('unknown-component'));
    assert.ok(!BREAKS.has('unknown-token'));
  });
});

describe('a workspace with no tokens', () => {
  before(() => put('tokens.json', {}));
  after(() => resetRoot());

  test('raw values are never flagged', () => {
    assert.deepEqual(lintFiles({ 'A.css': '.ds-a { color: #1a1a1a; padding: 12px; transition: color 200ms ease-out; }', 'A.tsx': "import './A.css';" }, { kind: 'component', name: 'A' }), []);
  });
  test('a var() nothing defines says to write the value or declare it', () => {
    assert.deepEqual(rules({ 'A.css': '.ds-a { color: var(--color-text); }', 'A.tsx': "import './A.css';" }), ["unknown-token: --color-text is not defined: the workspace has no tokens. Write the value itself, or name a property of the design's own with an underscore, --_color-text"]);
  });
  const own = {
    'A.tsx': "import './A.css';\nimport './A.parts.css';\nexport const A = () => <i style={{ '--_fill': '40%' }} />;",
    'A.css': '.ds-a { --_ink: #1a1a1a; color: var(--_ink); }',
    'A.parts.css': '.ds-a__bar { color: var(--_ink); inline-size: var(--_fill); }',
  };
  test('private properties the design sets itself pass across its files', () => {
    assert.deepEqual(rules(own), []);
  });
  test('and still pass once the workspace has tokens', () => {
    resetRoot();
    assert.deepEqual(rules(own), []);
  });
});

describe('local properties', () => {
  test('a --_ property that is set from the component code is not an unknown token', () => {
    assert.deepEqual(ruleIds({ 'A.css': '.a { animation-duration: var(--_life); color: var(--color-nope); }' }), ['unknown-token']);
  });
});

describe('the stock sample designs used as fixtures', () => {
  test('the Demo passes on only its own props, so another component\'s examples never reach the DOM', () => {
    for (const name of ['Card', 'Button']) {
      const demo = sampleFiles(name, 0, false).files[`${name}.demo.tsx`];
      assert.doesNotMatch(demo, /\.\.\.props|\.\.\.rest/);
    }
  });
  test('their code passes the linter on a full token set, in every look', () => {
    put('tokens.json', JSON.parse(fs.readFileSync('tests/fixtures/tokens.json', 'utf8')));
    for (const name of ['Card', 'Button']) for (const i of [0, 1, 2, 3]) assert.deepEqual(lintFiles(sampleFiles(name, i, false).files), [], `${name} ${i}`);
  });
});

describe('Sass nesting in CSS', () => {
  test('a suffix joined to the parent with & is flagged once per file and counts as breaking; real nesting passes', () => {
    const found = lintFiles({ 'A.css': '.ds-a { color: var(--color-accent); &__box { color: var(--color-accent); } &--big { color: var(--color-accent); } }' }).filter((w) => w.rule === 'sass-nesting');
    assert.equal(found.length, 1);
    assert.match(found[0].text, /&__box, &--big: this is Sass, not CSS/);
    assert.ok(BREAKS.has('sass-nesting'));
    assert.deepEqual(lintFiles({ 'A.css': '.ds-a { &:hover { color: var(--color-accent); } &[data-x] { color: var(--color-accent); } & .ds-a__box { color: var(--color-accent); } &.is-on, & > b { color: var(--color-accent); } }' }).filter((w) => w.rule === 'sass-nesting'), []);
  });
});

describe('a sparkline drawn in pieces', () => {
  const tsx = 'export function Spark() { return <svg viewBox="0 0 100 20" preserveAspectRatio="none"><path className="ds-spark__line" pathLength="1" d="M0 10 L100 5" /></svg>; }\n';
  const css = '.ds-spark__line { vector-effect: non-scaling-stroke; stroke-dasharray: 1; stroke-dashoffset: 0; }\n';

  test('the combination is a finding that goes to the one automatic repair', () => {
    const found = lintFiles({ 'Spark.tsx': tsx, 'Spark.css': css }).filter((w) => w.rule === 'broken-stroke');
    assert.equal(found.length, 1);
    assert.equal(found[0].file, 'Spark.css');
    assert.ok(BREAKS.has('broken-stroke'), 'a broken stroke is a BREAKS finding: a revision must fix it, and a port with one does not land');
  });

  test('any one of the four alone is fine', () => {
    assert.deepEqual(brokenStroke({ 'Spark.tsx': tsx.replace(' preserveAspectRatio="none"', ''), 'Spark.css': css }), []);
    assert.deepEqual(brokenStroke({ 'Spark.tsx': tsx, 'Spark.css': css.replace('vector-effect: non-scaling-stroke; ', '') }), []);
    assert.deepEqual(brokenStroke({ 'Spark.tsx': tsx.replace(' pathLength="1"', ''), 'Spark.css': css }), []);
    assert.deepEqual(brokenStroke({ 'Spark.tsx': tsx, 'Spark.css': css.replace('stroke-dasharray: 1; ', '') }), []);
  });
});

describe('a stylesheet no .tsx imports', () => {
  const found = (files, opts = {}) => lintFiles(files, { kind: 'component', name: 'Chip', ...opts }).filter((w) => w.rule === 'css-not-imported');
  const tsx = 'export function Chip() { return <span className="ds-chip">x</span>; }\n';
  const css = '.ds-chip { color: var(--color-accent); }\n';
  test('a .css with styles that nothing imports breaks the design and names the line to add', () => {
    const out = found({ 'Chip.tsx': tsx, 'Chip.css': css, 'Chip.demo.tsx': "import { Chip } from './Chip';\nexport default function Demo() { return <Chip />; }\n" });
    assert.equal(out.length, 1);
    assert.equal(out[0].file, 'Chip.css');
    assert.match(out[0].text, /Chip\.css has styles, but no \.tsx of this design imports it[^]*Add the line import '\.\/Chip\.css'; at the top of Chip\.tsx/);
    assert.ok(BREAKS.has('css-not-imported'));
  });
  test('a port and a design are judged the same way', () => {
    assert.equal(found({ 'Chip.tsx': tsx, 'Chip.css': css }, { imported: true }).length, 1);
    assert.deepEqual(found({ 'Chip.tsx': `import './Chip.css';\n${tsx}`, 'Chip.css': css }, { imported: true }), []);
  });
  test('an empty .css, or one with only comments, is left alone', () => {
    assert.deepEqual(found({ 'Chip.tsx': tsx, 'Chip.css': '\n' }), []);
    assert.deepEqual(found({ 'Chip.tsx': tsx, 'Chip.css': '/* nothing yet */\n' }), []);
  });
  test('an import from any .tsx of the design counts, in either quote, with a query, or through an @import', () => {
    assert.deepEqual(found({ 'Chip.tsx': `import "./Chip.css";\n${tsx}`, 'Chip.css': css }), []);
    assert.deepEqual(found({ 'Chip.tsx': tsx, 'Chip.css': css, 'Chip.demo.tsx': "import './Chip.css';\nexport default function Demo() { return null; }\n" }), []);
    assert.deepEqual(found({ 'Chip.tsx': `import './Chip.css?inline';\n${tsx}`, 'Chip.css': css }), []);
    assert.deepEqual(found({ 'Chip.tsx': `import './Chip.css';\n${tsx}`, 'Chip.css': `@import './Chip.parts.css';\n${css}`, 'Chip.parts.css': '.ds-chip__dot { width: var(--control-sm); }\n' }), []);
    for (const line of ['@import "Chip.parts.css";', '@import url(Chip.parts.css);', "@import url('./Chip.parts.css');"]) assert.deepEqual(found({ 'Chip.tsx': `import './Chip.css';\n${tsx}`, 'Chip.css': `${line}\n${css}`, 'Chip.parts.css': '.ds-chip__dot { width: var(--control-sm); }\n' }), [], line);
    assert.equal(found({ 'Chip.tsx': `import './Chip.css';\n${tsx}`, 'Chip.css': `@import "BigChip.parts.css";\n${css}`, 'Chip.parts.css': '.ds-chip__dot { width: var(--control-sm); }\n' }).length, 1);
    assert.deepEqual(found({ 'Chip.tsx': `import './Chip.css';\nimport { Dot } from './Dot';\n${tsx}`, 'Chip.css': css, 'Dot.tsx': "import './Dot.css';\nexport function Dot() { return <i className=\"ds-chip__dot\" />; }\n", 'Dot.css': '.ds-chip__dot { width: var(--control-sm); }\n' }), []);
  });
  test('a commented-out import does not count, and a second file names the .tsx of its own name', () => {
    assert.equal(found({ 'Chip.tsx': `// import './Chip.css';\n${tsx}`, 'Chip.css': css }).length, 1);
    const out = found({ 'Chip.tsx': `import './Chip.css';\n${tsx}`, 'Chip.css': css, 'Dot.tsx': 'export function Dot() { return <i className="ds-chip__dot" />; }\n', 'Dot.css': '.ds-chip__dot { width: var(--control-sm); }\n' });
    assert.deepEqual(out.map((w) => w.file), ['Dot.css']);
    assert.match(out[0].text, /at the top of Dot\.tsx/);
  });
});

describe('a mockup is judged on whether it draws, not on production hygiene', () => {
  test('raw values, inline styles, viewport queries, margins, missing reduced motion and British spelling are not findings', () => {
    const files = {
      'Chip.tsx': "import './Chip.css';\nexport function Chip() { return <span className=\"ds-chip\" style={{ color: '#fff', padding: '4px' }} title=\"Favourite colour\" />; }\n",
      'Chip.css': '.ds-chip { color: #fff; width: 12px; z-index: 50; margin: 8px; transition: transform 200ms; } @media (max-width: 600px) { .ds-chip { color: var(--color-blue-600); } }\n',
    };
    assert.deepEqual(lintFiles(files, { kind: 'component', name: 'Chip' }), []);
  });
  test('the rendered checks that remain are the ones that catch a broken look', () => {
    assert.deepEqual([...RENDER_RULES].sort(), ['blank', 'clipped', 'overflow', 'overlap', 'render-error', 'truncation']);
  });
});

describe('a finding saved under a check that no longer exists', () => {
  test('is hidden; kept lint, rendered, port and rule findings stay', () => {
    for (const rule of ['unknown-icon', 'sass-nesting', 'spec-undefined', 'overflow', 'render-error', 'imported-raw-value', 'demo-incomplete', 'rule:no-shadows']) assert.ok(isCurrentFinding({ rule, text: 'x' }), rule);
    for (const rule of ['raw-color', 'raw-size', 'british-spelling', 'unknown-prop', 'repeated-use-case', 'contrast', 'small-target', 'dead-control', '', undefined]) assert.ok(!isCurrentFinding({ rule, text: 'x' }), String(rule));
    assert.deepEqual(currentFindings([{ rule: 'contrast', text: 'a' }, { rule: 'overflow', text: 'b' }, null]), [{ rule: 'overflow', text: 'b' }]);
    assert.deepEqual(currentFindings(undefined), []);
  });
});

describe('a scene or shell that draws its own control', () => {
  const approve = (name) => {
    put(`components/${name}/${name}.tsx`, `export function ${name}() { return null; }\n`);
    put(`components/${name}/spec.json`, { status: 'approved' });
  };
  before(() => {
    resetRoot();
    for (const n of ['Button', 'Checkbox', 'TextField', 'Select']) approve(n);
    put('components/Dialog/Dialog.tsx', 'export function Dialog() { return null; }\n');
    put('components/Dialog/spec.json', { status: 'draft' });
  });
  after(() => resetRoot());
  const page = (tsx, kind = 'page') => lintFiles({ 'Orders.tsx': tsx }, { kind, name: 'Orders' }).filter((w) => w.rule === 'hand-built-control');

  test('is noted once per approved component it could have used, with how many times', () => {
    const found = page('export function Orders() { return <div><button onClick={() => go(a > b)}>Save</button><button>Undo</button><input type="checkbox" /><input placeholder="Search" /><select /></div>; }');
    assert.deepEqual(found.map((w) => w.text.match(/approved (\w+)/)[1]).sort(), ['Button', 'Checkbox', 'Select', 'TextField']);
    assert.match(found.find((w) => w.text.includes('approved Button')).text, /<button> \(2 times\).*import \{ Button \} from "@ds\/Button\/Button"/);
    assert.ok(found.every((w) => w.file === 'Orders.tsx' && !BREAKS.has(w.rule)));
    assert.equal(page('export function Orders() { return <button />; }', 'shell').length, 1, 'a shell too');
  });

  test('is not noted with no approved match, a skipped input type, in a demo, a comment or a component', () => {
    assert.deepEqual(page('export function Orders() { return <><dialog open /><input type="hidden" /><input type="range" /><textarea /></>; }'), [], 'Dialog is not approved, and no Slider or TextArea');
    assert.deepEqual(page('// <button>\nexport function Orders() { return null; }'), []);
    assert.deepEqual(page('export function Orders() { return <table><tbody><tr><td>Mon</td></tr></tbody></table>; }'), [], 'a table is page structure, not a control');
    assert.deepEqual(page('export function Orders() { return <><button aria-expanded={open} onClick={t}>Summary</button><button role="tab" /><button aria-pressed="true" /></>; }'), [], 'a disclosure, tab or pressed button is a pattern Button does not cover');
    assert.deepEqual(lintFiles({ 'Orders.demo.tsx': 'export default function Demo() { return <button />; }' }, { kind: 'page', name: 'Orders' }).filter((w) => w.rule === 'hand-built-control'), []);
    assert.deepEqual(lintFiles({ 'Card.tsx': 'export function Card() { return <button />; }' }, { kind: 'component', name: 'Card' }).filter((w) => w.rule === 'hand-built-control'), []);
    assert.deepEqual(lintFiles({ 'Orders.tsx': 'export function Orders() { return <button />; }' }, { kind: 'page', name: 'Orders', steered: true }).filter((w) => w.rule === 'hand-built-control'), [], 'a round a direction steers away from the components');
  });
});

describe('an @container rule on the element that is the container', () => {
  test('is noted once per element and file, never as a break, and a rule on a child is fine', () => {
    const css = '.ds-a { container-type: inline-size; padding: var(--space-2); }\n@container (inline-size < 40rem) { .ds-a { padding: 0; } .ds-a__inner { gap: 0; } }\n@container (inline-size < 20rem) { .ds-a { margin: 0; } }';
    const found = lintFiles({ 'A.css': css }).filter((w) => w.rule === 'container-self');
    assert.equal(found.length, 1);
    assert.match(found[0].text, /^\.ds-a is a container, but an @container rule on \.ds-a itself asks about the nearest container above it, not \.ds-a's own width: to follow \.ds-a's width, put the rule on a child of \.ds-a$/);
    assert.ok(!BREAKS.has('container-self'));
    assert.deepEqual(lintFiles({ 'A.css': '.ds-a { container-type: inline-size; }\n@container (inline-size < 40rem) { .ds-a__inner { gap: 0; } }' }).filter((w) => w.rule === 'container-self'), []);
  });
});

describe('a scene whose Demo handles none of its actions', () => {
  const MAIN = 'export type Props = { order: Order; onFulfill?: () => void; onRefund?: () => void };\nexport function Orders(p: Props) { return <button onClick={p.onFulfill}>Fulfill</button>; }';
  const dead = (demo, opts = {}) => lintFiles({ 'Orders.tsx': MAIN, 'Orders.demo.tsx': demo }, { kind: 'page', name: 'Orders', ...opts }).filter((w) => w.rule === 'dead-demo');

  test('is noted when the Demo only spreads props through', () => {
    const found = dead('export default function Demo(props) { return <Orders order={O} {...props} />; }');
    assert.equal(found.length, 1);
    assert.equal(found[0].file, 'Orders.demo.tsx');
    assert.match(found[0].text, /takes onFulfill, onRefund, but the Demo handles none of them/);
    assert.ok(!BREAKS.has('dead-demo'));
  });

  test('is not noted when the Demo handles an action, or outside a scene', () => {
    assert.deepEqual(dead('export default function Demo(props) { const [o, set] = useState(O); return <Orders order={o} onFulfill={() => set(f)} {...props} />; }'), []);
    assert.deepEqual(dead('// onFulfill\nexport default function Demo(props) { return <Orders order={O} {...props} />; }').length, 1, 'a comment does not count');
    assert.deepEqual(dead('export default function Demo(props) { return <Orders order={O} {...props} />; }', { kind: 'component' }), []);
    assert.deepEqual(lintFiles({ 'Orders.tsx': 'export function Orders() { return null; }', 'Orders.demo.tsx': 'export default function Demo() { return <Orders />; }' }, { kind: 'page', name: 'Orders' }).filter((w) => w.rule === 'dead-demo'), [], 'no actions to handle');
  });
});

test('a comment mark inside a string hides no import', () => {
  const string = "const accept = 'image/*';\n";
  const end = 'export const A = () => <input accept={accept} />; /* note */\n';
  assert.deepEqual(ruleIds({ 'A.tsx': `${string}import { Gone } from "@ds/Gone/Gone";\n${end}` }), ['unknown-component']);
  assert.deepEqual(ruleIds({ 'A.tsx': `${string}import('no-such-pkg');\n${end}` }), ['missing-package']);
});

test('an import in a comment is not an import', () => {
  const text = '// import { Gone } from "@ds/Gone/Gone";\n/* import { NoSuchIcon } from "lucide-react" */\nexport const A = () => null;\n';
  assert.deepEqual(ruleIds({ 'A.tsx': text }), []);
  assert.deepEqual(ruleIds({ 'A.tsx': 'import { Gone } from "@ds/Gone/Gone";\nexport const A = () => <Gone href="https://x.test" />;\n' }), ['unknown-component']);
});
