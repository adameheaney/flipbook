import { resetRoot, put, read } from './setup.js';
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../server/store.js';
import { iconsReady } from '../server/checks/lint.js';
import { sampleFiles } from './fixtures/sample.js';
import { recordChecks, compareRound, startRun, finishAgentVariant } from '../server/rounds/generate.js';
import { importedComponents, usedComponents } from '../server/checks/uses.js';

before(async () => {
  resetRoot();
  await iconsReady;
});

function writeAsAgent(runId, variantId, { files, spec }) {
  for (const [file, text] of Object.entries({ ...files, 'spec.json': spec })) put(`runs/${runId}/${variantId}/${file}`, text);
  return finishAgentVariant(runId, variantId);
}

const INK = [23, 23, 26];
const WHITE = [255, 255, 255, 1];
function stacked(order = ['name', 'price', 'list', 'button']) {
  const nodes = [{ d: 0, t: 'article', x: 0, y: 0, w: 280, h: 320, bg: WHITE, br: 12, bd: 1 }];
  let y = 20;
  for (const part of order) {
    if (part === 'name') nodes.push({ d: 1, t: 'h3', x: 20, y, w: 240, h: 20, fs: 14, fw: 600, c: INK, tx: 4 });
    else if (part === 'price') nodes.push({ d: 1, t: 'p', x: 20, y, w: 240, h: 40, fs: 32, fw: 700, c: INK, tx: 3, num: true });
    else if (part === 'list') for (let i = 0; i < 3; i++) nodes.push({ d: 2, t: 'li', x: 20, y: y + i * 28, w: 240, h: 20, fs: 14, fw: 400, c: [110, 110, 118], tx: 22 });
    else nodes.push({ d: 1, t: 'button', x: 20, y, w: 240, h: 36, fs: 14, fw: 600, c: [255, 255, 255], bg: [23, 23, 26, 1], tx: 11, ctl: true, br: 8 });
    y += part === 'list' ? 96 : 52;
  }
  return nodes;
}
const row = () => [
  { d: 0, t: 'article', x: 0, y: 0, w: 640, h: 96, bg: WHITE, sh: true },
  { d: 1, t: 'div', x: 0, y: 0, w: 200, h: 96, bg: [234, 108, 30, 1] },
  { d: 2, t: 'p', x: 16, y: 20, w: 168, h: 56, fs: 44, fw: 800, c: [255, 255, 255], tx: 3, num: true },
  { d: 1, t: 'h3', x: 220, y: 16, w: 200, h: 20, fs: 13, fw: 600, c: INK, tx: 4 },
  { d: 1, t: 'p', x: 220, y: 44, w: 200, h: 36, fs: 13, fw: 400, c: [110, 110, 118], tx: 70 },
  { d: 1, t: 'a', x: 520, y: 30, w: 100, h: 36, fs: 13, fw: 600, c: INK, tx: 11, ctl: true, br: 18, bd: 1 },
];

describe('a variant that shares the structure of another says so on its card, and is not written again', () => {
  const setUp = (id, extra = {}, variants = ['a', 'b', 'c']) => {
    try {
      S.createArtifact('component', 'Price', 'A pricing card.');
    } catch {
    }
    for (const v of variants) {
      const { files, spec } = sampleFiles('Price', 0, false);
      for (const [f, body] of Object.entries(files)) put(`runs/${id}/${v}/${f}`, body);
      put(`runs/${id}/${v}/spec.json`, { name: 'Price', kind: 'component', ...spec });
    }
    S.saveRun({ id, kind: 'component', name: 'Price', brief: 'Three clearly different directions.', engine: 'agent', chat: 'c0', createdAt: new Date().toISOString(), picks: [], variants: variants.map((v, i) => ({ id: v, status: 'ready', finishedAt: Date.now(), notes: `${['Price under band', 'Classic card', 'Compact row'][i]}: variant ${v}.` })), ...extra });
  };
  const V = (id, v) => S.getRun(id).variants.find((x) => x.id === v);

  test('B came out as A again: its card says what it shares with A', () => {
    setUp('s1');
    recordChecks({ runId: 's1', variant: 'a', findings: [], shape: stacked() });
    recordChecks({ runId: 's1', variant: 'b', findings: [], shape: stacked(['name', 'list', 'price', 'button']) });
    assert.equal(V('s1', 'b').alike, undefined, 'nothing is decided until every variant has been rendered');
    recordChecks({ runId: 's1', variant: 'c', findings: [], shape: row() });
    assert.equal(V('s1', 'b').alike.like, 'a');
    assert.ok(V('s1', 'b').alike.same.includes('the same stacked layout'));
    assert.equal(V('s1', 'c').alike, undefined);
    assert.match(V('s1', 'b').notes, /^Classic card/, 'the variant stays as written');
    assert.equal(S.getRun('s1').redo, undefined);
    recordChecks({ runId: 's1', variant: 'b', findings: [], shape: row() });
    assert.equal(V('s1', 'b').alike, undefined);
  });

  test('not compared: a refinement of picks, a change to the design that exists, a variant that leads with motion', () => {
    const alike = (id) => {
      recordChecks({ runId: id, variant: 'a', findings: [], shape: stacked() });
      recordChecks({ runId: id, variant: 'b', findings: [], shape: stacked(['name', 'list', 'price', 'button']) });
      return S.getRun(id).variants.find((x) => x.id === 'b').alike;
    };
    setUp('n1', { picks: [{ runId: 's1', variant: 'a', note: 'this' }] }, ['a', 'b']);
    assert.equal(alike('n1'), undefined);
    setUp('n2', { plan: [{ id: 'a', name: 'Ripple', idea: 'x', axes: ['shape language'] }, { id: 'b', name: 'Beat', idea: 'y', axes: ['motion'] }] }, ['a', 'b']);
    assert.equal(alike('n2'), undefined);
    const { files, spec } = sampleFiles('Price', 0, false);
    for (const [f, body] of Object.entries(files)) put(`components/Price/${f}`, body);
    put('components/Price/spec.json', { name: 'Price', kind: 'component', status: 'approved', ...spec });
    setUp('n4', { fromCurrent: true }, ['a', 'b']);
    assert.equal(alike('n4'), undefined);
    assert.deepEqual(compareRound('nope'), []);
  });
});

describe('a round that created its component', () => {
  test('records that, so dismissing it can offer to remove the empty draft', () => {
    S.createArtifact('component', 'Panel', 'A panel.');
    const made = startRun({ kind: 'component', name: 'Panel', brief: 'A panel.', count: 2, created: true });
    assert.equal(S.getRun(made.id).created, true);
    const later = startRun({ kind: 'component', name: 'Panel', brief: 'Calmer.', count: 1 });
    assert.equal(S.getRun(later.id).created, undefined);
  });
});

describe('a written variant lists the approved components its code imports', () => {
  const approve = (name, status = 'approved') => {
    put(`components/${name}/${name}.tsx`, `export function ${name}() {\n  return <span />;\n}\n`);
    put(`components/${name}/${name}.css`, '\n');
    put(`components/${name}/spec.json`, { name, kind: 'component', status, states: [], transitions: [] });
  };
  const draft = ({ imports = [], demo = [], spec = { uses: { components: [] } }, css = '.checkout {\n  display: grid;\n}' } = {}) => ({
    files: {
      'Checkout.tsx': `import "./Checkout.css";\n${imports.map((n) => `import { ${n} } from "@ds/${n}/${n}";`).join('\n')}\nexport type CheckoutProps = {};\nexport function Checkout() {\n  return <div className="checkout" data-part="root" />;\n}\n`,
      'Checkout.css': css,
      'Checkout.demo.tsx': `import { Checkout } from "./Checkout";\n${demo.map((n) => `import { ${n} } from "@ds/${n}/${n}";`).join('\n')}\nexport default function Demo() {\n  return <Checkout />;\n}\n`,
    },
    spec: { description: 'A checkout.', props: [], ...spec },
  });
  const specOf = (runId) => JSON.parse(read(`runs/${runId}/a/spec.json`));

  before(() => {
    approve('Button');
    approve('Badge');
    approve('Tabs', 'draft');
    S.createArtifact('page', 'Checkout', 'A checkout.');
  });

  test('a scene that imports Button and Badge uses them, though its spec said none', () => {
    const run = startRun({ kind: 'page', name: 'Checkout', brief: 'A checkout.', count: 1 });
    writeAsAgent(run.id, 'a', draft({ imports: ['Button', 'Badge'] }));
    assert.deepEqual(specOf(run.id).uses.components, ['Button', 'Badge']);
  });

  test('a name that is not an approved component, the item itself, or only in the demo is left out', () => {
    const run = startRun({ kind: 'page', name: 'Checkout', brief: 'A checkout.', count: 1 });
    writeAsAgent(run.id, 'a', draft({ imports: ['Ghost', 'Tabs', 'Badge'], demo: ['Button'], spec: { uses: { components: ['Ghost', 'Button'] } } }));
    assert.deepEqual(specOf(run.id).uses.components, ['Badge']);
  });

  test('the names the spec listed keep their order', () => {
    const run = startRun({ kind: 'page', name: 'Checkout', brief: 'A checkout.', count: 1 });
    writeAsAgent(run.id, 'a', draft({ imports: ['Button', 'Badge'], spec: { uses: { components: ['Badge'] } } }));
    assert.deepEqual(specOf(run.id).uses.components, ['Badge', 'Button']);
  });

  test('type imports, comments and other modules are not components it uses', () => {
    const files = {
      'Card.tsx': 'import type { ButtonProps } from "@ds/Button/Button";\n// import { Badge } from "@ds/Badge/Badge";\nimport {\n  Tabs,\n} from \'@ds/Tabs/Tabs\';\nimport { motion } from "motion/react";',
      'Card.parts.tsx': 'import { Chip } from "@ds/Chip/Chip";',
      'Card.demo.tsx': 'import { Menu } from "@ds/Menu/Menu";',
    };
    assert.deepEqual(importedComponents(files, 'Card'), ['Tabs', 'Chip']);
    assert.deepEqual(usedComponents(files, 'Card', ['Chip', 'Tabs', 'Card']), ['Tabs', 'Chip']);
  });

  test('a block comment and inline type names are not uses; a re-export and a mixed import are', () => {
    const files = {
      'Card.tsx': '/*\nimport { Badge } from "@ds/Badge/Badge";\n*/\nimport { type ButtonProps } from "@ds/Button/Button";\nimport { Tabs, type TabsProps } from "@ds/Tabs/Tabs";\nexport { Chip } from "@ds/Chip/Chip";',
    };
    assert.deepEqual(importedComponents(files, 'Card'), ['Tabs', 'Chip']);
  });

  test('approval works it out again, so a component that landed after the write is kept', () => {
    const run = startRun({ kind: 'page', name: 'Checkout', brief: 'A checkout.', count: 1 });
    writeAsAgent(run.id, 'a', draft({ imports: ['Button', 'Late'] }));
    assert.deepEqual(specOf(run.id).uses.components, ['Button']);
    approve('Late');
    S.approveVariant(run.id, 'a');
    assert.deepEqual(S.getArtifact('page', 'Checkout').spec.uses.components, ['Button', 'Late']);
  });
});

describe('installing a package clears what its absence broke', () => {
  test('a variant that imported a missing package loses missing-package once it is installed', async () => {
    const { recheckPackageFindings } = await import('../server/rounds/generate.js');
    S.createArtifact('page', 'Starred', 'Starred things.');
    const run = startRun({ kind: 'page', name: 'Starred', brief: 'Starred things.', count: 1 });
    const tsx = 'import { Star } from "late-icons";\nexport type StarredProps = {};\nexport function Starred() {\n  return <div data-part="root"><Star /></div>;\n}';
    writeAsAgent(run.id, 'a', {
      files: {
        'Starred.tsx': tsx,
        'Starred.css': '',
        'Starred.demo.tsx': 'import { Starred } from "./Starred";\nexport default function Demo() {\n  return <Starred />;\n}',
      },
      spec: { description: 'Starred.', props: [] },
    });
    const rules = () => (S.getRun(run.id).variants.find((v) => v.id === 'a').warnings || []).map((w) => w.rule);
    assert.ok(rules().includes('missing-package'));
    put('node_modules/late-icons/package.json', { name: 'late-icons', version: '1.0.0', main: 'index.js' });
    put('node_modules/late-icons/index.js', 'export const Star = () => null;\n');
    await recheckPackageFindings();
    assert.ok(!rules().includes('missing-package'));
  });
});
