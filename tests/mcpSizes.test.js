import { resetRoot, read, put } from './setup.js';
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../server/store.js';
import { iconsReady } from '../server/checks/lint.js';
import { putTokens } from './fixtures/folder.js';
import { call, textOf, jsonOf } from './fixtures/mcpCalls.js';
import { TOOLS } from '../server/mcp/tools.js';
import { setSelection } from '../server/mcp/agentState.js';

before(async () => {
  resetRoot();
  await iconsReady;
});

describe('answer sizes', () => {
  const LIMIT = 30000;
  const sizeOf = (result) => JSON.stringify(result.content).length;
  const MANY = 160;

  before(() => {
    resetRoot();
    setSelection({});
    const shades = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`s${i}`, { $value: `#${String(100000 + i * 37).slice(0, 6)}`, $type: 'color', $description: `Shade ${i} of the brand ramp, for fills and borders.` }]));
    put('tokens.json', { ...JSON.parse(read('tokens.json')), brand: shades });
    const uses = Object.keys(shades).map((k) => `var(--brand-${k})`).join(' ');
    for (let i = 0; i < MANY; i++) {
      const name = `Widget${i}`;
      put(`components/${name}/${name}.tsx`, `import './${name}.css';\nexport function ${name}({ tone = 'neutral', size = 'md' }: { tone?: 'neutral' | 'danger' | 'success'; size?: 'sm' | 'md' | 'lg' }) { return <div className="ds-w${i}">{tone}{size}</div>; }\n`);
      put(`components/${name}/${name}.css`, `.ds-w${i} { color: var(--color-accent); background: var(--color-bg); border-image: ${uses}; }\n`);
      S.saveSpec('component', name, {
        status: 'approved',
        description: `A widget number ${i} that shows one record of the ledger with its amount and its date.`,
        props: [{ name: 'tone', type: "'neutral' | 'danger' | 'success'" }, { name: 'size', type: "'sm' | 'md' | 'lg'" }],
        examples: [{ id: 'neutral', label: 'Neutral', props: {} }, { id: 'danger', label: 'Danger', props: { tone: 'danger' } }, { id: 'long-text', label: 'Long text', props: {} }],
        states: [{ id: 'default', label: 'Default', via: {} }, { id: 'hover', label: 'Hover', via: { pseudo: 'hover' } }],
        transitions: [],
        uses: { components: [] },
      });
      S.markReviewed('component', name);
    }
  });

  test('a round on a big design system stays under 30,000 characters, lists every approved component and points only at the code it names', async () => {
    const result = await call('flipbook_start_round', { kind: 'component', name: 'Ledger', brief: 'A ledger row that uses Widget3.', count: 2 });
    assert.notEqual(result.isError, true, textOf(result));
    assert.ok(sizeOf(result) <= LIMIT, `${sizeOf(result)} characters`);
    const brief = result.content[1].text;
    assert.match(brief, /^- Widget0: A widget number 0 that shows one record of the ledger with its amount and its date\.$/m);
    assert.match(brief, /^- Widget159: /m, 'the map is never cut');
    assert.doesNotMatch(brief, /Props: tone/);
    assert.match(brief, /## Components this design starts from\nRead their code before you write: components\/Widget3\/Widget3\.tsx and \.css, in the workspace\./);
    assert.doesNotMatch(brief, /components\/Widget0\/Widget0\.tsx and/);
    const guide = await call('flipbook_guide', { topic: 'approved', ids: ['Widget3', 'widget7'] });
    assert.match(textOf(guide), /^- component Widget3: A widget number 3 .* Props: tone: 'neutral' \| 'danger' \| 'success'; size: 'sm' \| 'md' \| 'lg'\. Examples: neutral, danger, long-text\. States: default, hover\.$/m);
    assert.match(textOf(guide), /^- component Widget7:/m);
    assert.equal((await call('flipbook_guide', { topic: 'approved', ids: ['Nope'] })).isError, true);
    const all = await call('flipbook_guide', { topic: 'approved' });
    assert.ok(sizeOf(all) <= LIMIT, `${sizeOf(all)} characters`);
  });

  test('a scene round keeps under the limit too, lists every approved component and points only at the code it names', async () => {
    const result = await call('flipbook_start_round', { kind: 'scene', name: 'LedgerPage', brief: 'The ledger page, a Widget12 per row.', count: 3 });
    assert.ok(sizeOf(result) <= LIMIT, `${sizeOf(result)} characters`);
    const brief = result.content[1].text;
    assert.match(brief, /^- Widget159: /m);
    assert.deepEqual([...brief.matchAll(/components\/(\w+)\/\1\.tsx and \.css/g)].map((m) => m[1]), ['Widget12']);
  });

  test('the porting rules keep under the limit', async () => {
    const result = await call('flipbook_guide', { topic: 'porting' });
    assert.ok(sizeOf(result) <= LIMIT, `${sizeOf(result)} characters`);
  });

  test('a tokens round on a big design system stays under the limit', async () => {
    const result = await call('flipbook_start_round', { kind: 'tokens', brief: 'A darker brand ramp.', count: 2 });
    assert.notEqual(result.isError, true, textOf(result));
    assert.ok(sizeOf(result) <= LIMIT, `${sizeOf(result)} characters`);
    assert.match(jsonOf(result).leftOut, /which approved designs each token reaches/);
    assert.match(result.content[1].text, /Which ones are left out of this answer for room: a design's code is in its folder in the workspace \(components\/, pages\/ or shells\/\), with the tokens it uses\./);
    assert.match(result.content[1].text, /- brand\.s0 = .*; reaches 160$/m);
    assert.match(result.content[1].text, /^- component Widget0: neutral "Neutral", danger "Danger"/m);
  });

  test('a tokens round carries the product description, and cuts it last when the answer is too long', async () => {
    const was = S.getProduct();
    S.saveProduct('## Audience\n\nBookkeepers at small flipbooks.\n');
    const short = await call('flipbook_start_round', { kind: 'tokens', brief: 'A calmer accent.', count: 1 });
    assert.match(short.content[1].text, /^# The product description\n[^]*Bookkeepers at small flipbooks\./);
    assert.doesNotMatch(jsonOf(short).leftOut || '', /the product description/);
    S.saveProduct(`## Audience\n\n${'Bookkeepers at small flipbooks who count every cent. '.repeat(380)}\n`);
    const long = await call('flipbook_start_round', { kind: 'tokens', brief: 'A calmer accent.', count: 1 });
    assert.ok(sizeOf(long) <= LIMIT, `${sizeOf(long)} characters`);
    assert.match(jsonOf(long).leftOut, /the product description/);
    assert.match(jsonOf(long).leftOut, /which approved designs each token reaches/);
    assert.match(long.content[1].text, /^# The product description\nLeft out of this answer for room: read product\.md in the workspace\./);
    S.saveProduct(was);
  });

  test('a tokens approval keeps its list short and says what Needs review is for', async () => {
    const start = jsonOf(await call('flipbook_start_round', { kind: 'tokens', brief: 'A darker accent.', count: 1 }));
    putTokens(start.runId, 'a', { set: { 'color.accent': { $value: '{color.blue.700}' } } }, 'component Widget0 neutral: the accent\ncomponent Widget1 danger: the accent\n');
    const w = await call('flipbook_write_variant', { runId: start.runId, variant: 'a', notes: 'Darker.' });
    assert.notEqual(w.isError, true, textOf(w));
    const result = await call('flipbook_approve', { runId: start.runId, variant: 'a' });
    assert.notEqual(result.isError, true, textOf(result));
    const out = jsonOf(result);
    assert.equal(out.needsReview.length, 60);
    assert.equal(out.moreNeedsReview, MANY - 60);
    assert.match(out.review, /^Needs review is for the person: .*Clear one with flipbook_mark_reviewed only after you looked at that design's render \(flipbook_guide topic "screenshots"\), or when the person asks you to, and never in bulk from reading records\.$/);
    assert.match(out.kept, /separate request the person makes/);
    assert.match(TOOLS.find((t) => t.name === 'flipbook_mark_reviewed').description, /never in bulk from records/);
  });
});
