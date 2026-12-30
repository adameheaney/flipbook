import { CONFIG_DIR, ROOT, put as putFile, read, resetRoot } from './setup.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as H from '../server/history/history.js';
import * as V from '../server/versions.js';
import * as W from '../server/workspace.js';
import { codexLinkArgs, linkArgs } from '../server/agents/link.js';
import { EDITORS } from '../server/agents/headless.js';
import { ANSWER_LIMIT } from '../server/mcp/answerSize.js';
import { summarize } from '../server/mcp/agentLog.js';
import { TOOLS, callTool, instructions } from '../server/mcp/tools.js';
import { saveSystem } from '../server/systems/save.js';
import { systemFolder, systemRoot } from '../server/systems/folder.js';

const SYSTEMS = path.join(CONFIG_DIR, 'systems');
const put = (rel, content) => {
  putFile(rel, content);
  S.forget();
};
const FOLDERS = { component: 'components', page: 'pages', shell: 'shells' };
const item = (kind, name, code, css, spec = {}) => {
  const at = `${FOLDERS[kind]}/${name}/${name}`;
  put(`${at}.tsx`, code);
  if (css) put(`${at}.css`, css);
  put(`${at}.demo.tsx`, `import { ${name} } from './${name}';\nexport default function Demo() { return <${name} />; }\n`);
  put(`${FOLDERS[kind]}/${name}/spec.json`, { status: 'approved', name, kind, description: `The ${name}`, props: [], states: [], ...spec });
};
const clean = () => {
  resetRoot();
  for (const f of ['systems.json', 'versions', 'decisions.jsonl']) fs.rmSync(path.join(ROOT, f), { recursive: true, force: true });
  S.forget();
  V.forgetSyncs();
};
const fill = () => {
  clean();
  item('component', 'Button', "import './Button.css';\nexport const Button = () => <button className=\"b\">Go</button>;\n", '.b { color: var(--color-accent); }\n');
  item('component', 'Card', "import { Button } from '@ds/Button/Button';\nexport const Card = () => <div><Button /></div>;\n");
  item('component', 'Home', "import { Card } from '@ds/Card/Card';\nexport const Home = () => <Card />;\n");
};
const MINE = 'export const Button = () => <b>Mine</b>;\n';
const project = () => {
  clean();
  put('tokens.json', { color: { accent: { $value: '#ff0000', $type: 'color' } } });
  put('standards.json', []);
  item('component', 'Button', MINE);
};
const call = (args, more) => callTool('flipbook_systems', args, more);
const textOf = (result) => result.content.map((c) => c.text).join('\n');
const okJson = async (args) => {
  const result = await call(args);
  assert.notEqual(result.isError, true, textOf(result));
  return JSON.parse(textOf(result));
};
const refused = async (args, wanted, more) => {
  const result = await call(args, more);
  assert.equal(result.isError, true, textOf(result));
  assert.match(textOf(result), wanted);
};
const token = (p) => S.getTokens().flat.find((t) => t.path === p)?.value;
const files = () => Object.fromEntries(fs.readdirSync(ROOT, { recursive: true }).map(String).filter((f) => !/^(?:versions|runs)\b|^decisions\.jsonl|^tokens\.(?:css|ts)$/.test(f) && fs.statSync(path.join(ROOT, f)).isFile()).map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));

beforeEach(() => {
  W.openWorkspace(null);
  fs.rmSync(SYSTEMS, { recursive: true, force: true });
  S.forgetTree(SYSTEMS);
  fill();
});

test('list says what each saved design system holds and whether it was used here', async () => {
  assert.match((await okJson({ action: 'list' })).note, /No design system is saved yet/);
  await saveSystem({ name: 'Night Market' });
  const { systems: [one] } = await okJson({ action: 'list' });
  assert.deepEqual([one.id, one.name, one.designs, one.tokens, one.rules, one.usedHere], ['night-market', 'Night Market', 3, S.getTokens().flat.length, 2, undefined]);
  assert.deepEqual(one.items, { component: ['Button', 'Card', 'Home'] });
  project();
  await okJson({ action: 'add', id: 'night-market' });
  assert.ok((await okJson({ action: 'list' })).systems[0].usedHere);
});

test('a long list and a long plan stay within the size of an answer', async () => {
  const color = Object.fromEntries(Array.from({ length: 900 }, (_, i) => [`a-rather-long-color-name-${i}`, { $value: `#${String(100000 + i)}`, $type: 'color' }]));
  put('tokens.json', { color });
  await saveSystem({ name: 'Big' });
  put('tokens.json', { color: Object.fromEntries(Object.keys(color).map((k) => [k, { $value: '#ffffff', $type: 'color' }])) });
  const plan = await call({ action: 'plan', id: 'big' });
  assert.ok(textOf(plan).length <= ANSWER_LIMIT);
  assert.match(JSON.parse(textOf(plan)).tokens.clash.at(-1), /^and \d+ more$/);
  const added = await call({ action: 'add', id: 'big', take: Object.keys(color).map((k) => `token/color.${k}`) });
  assert.notEqual(added.isError, true, textOf(added));
  assert.ok(textOf(added).length <= ANSWER_LIMIT);
  for (let i = 0; i < 260; i++) {
    const folder = path.join(SYSTEMS, `copy-${i}`);
    fs.mkdirSync(path.join(folder, S.DS_DIR), { recursive: true });
    fs.writeFileSync(path.join(folder, S.DS_DIR, 'tokens.json'), '{}');
    fs.writeFileSync(path.join(folder, 'system.json'), JSON.stringify({ name: `Copy ${i} ${'x'.repeat(80)}`, from: { name: 'y'.repeat(80) } }));
  }
  S.forgetTree(SYSTEMS);
  const list = await call({ action: 'list' });
  assert.ok(textOf(list).length <= ANSWER_LIMIT, `${textOf(list).length}`);
  const { systems, more } = JSON.parse(textOf(list));
  assert.match(more, new RegExp(`^${261 - systems.length} more are left out`));
});

test('plan groups by state, gives both values where they differ, and changes nothing', async () => {
  await saveSystem({ name: 'Kit' });
  project();
  const before = files();
  const plan = await okJson({ action: 'plan', id: 'kit' });
  assert.deepEqual(plan.items, { clash: ['component/Button'], new: ['component/Card', 'component/Home'] });
  assert.deepEqual(plan.tokens.clash, [{ token: 'token/color.accent', here: '#ff0000', saved: '{color.blue.600}' }]);
  assert.ok(plan.tokens.new.includes('token/space.2'));
  assert.deepEqual(plan.rules, { new: ['rule/focus-visible', 'rule/page-only'] });
  assert.deepEqual(Object.keys(plan.states).sort(), ['clash', 'new']);
  assert.match(plan.next, /Ask the person/);
  assert.equal(plan.files, systemRoot('kit'));
  assert.deepEqual(files(), before);
});

test('add keeps what differs here, says why, and makes no Undo step', async () => {
  await saveSystem({ name: 'Kit' });
  project();
  const history = H.history();
  const out = await okJson({ action: 'add', id: 'kit' });
  assert.ok(['component/Card', 'component/Home', 'token/space.2', 'rule/page-only'].every((k) => out.added.includes(k)));
  assert.equal(out.updated, undefined);
  assert.deepEqual(out.kept, [{ why: 'the one here is different', keys: ['component/Button', 'token/color.accent'] }]);
  assert.equal(read('components/Button/Button.tsx'), MINE);
  assert.equal(token('color.accent'), '#ff0000');
  assert.deepEqual(H.history(), history);
  assert.match(out.takeBack.newDesigns, /the person's/);
  assert.deepEqual(out.takeBack.restore.map((r) => r.kind), ['tokens', 'rules']);
  assert.equal((await okJson({ action: 'add', id: 'kit' })).note, 'Nothing was added or changed.');
});

test('add takes what the person chose, lists what needs review, and the versions it names put it back', async () => {
  await saveSystem({ name: 'Kit' });
  project();
  item('component', 'Badge', "import './Badge.css';\nexport const Badge = () => <i className=\"g\">1</i>;\n", '.g { color: var(--color-accent); }\n');
  S.markReviewed('component', 'Badge');
  const history = H.history();
  const out = await okJson({ action: 'add', id: 'kit', items: ['component/Button'], rules: false, take: ['component/Button', 'token/color.accent', 'component/Card'] });
  assert.ok(out.updated.includes('component/Button') && out.updated.includes('token/color.accent'));
  assert.deepEqual(out.notTaken.keys, ['component/Card']);
  assert.match(read('components/Button/Button.tsx'), /className="b"/);
  assert.equal(token('color.accent'), '{color.blue.600}');
  assert.deepEqual(S.getStandards(), []);
  assert.deepEqual(out.needsReview, ['component Badge']);
  assert.deepEqual(H.history(), history);
  for (const at of out.takeBack.restore) {
    const back = await callTool('flipbook_restore_version', at);
    assert.notEqual(back.isError, true, textOf(back));
  }
  assert.equal(read('components/Button/Button.tsx'), MINE);
  assert.equal(token('color.accent'), '#ff0000');
});

test('what was deleted here stays out until items or take names it', async () => {
  await saveSystem({ name: 'Kit' });
  project();
  await okJson({ action: 'add', id: 'kit' });
  fs.rmSync(path.join(ROOT, 'components/Home'), { recursive: true });
  const tokens = JSON.parse(read('tokens.json'));
  delete tokens.space;
  put('tokens.json', tokens);
  put('standards.json', S.getStandards().filter((r) => r.id !== 'page-only'));
  const plan = await okJson({ action: 'plan', id: 'kit' });
  assert.deepEqual([plan.items.removed, plan.tokens.removed, plan.rules.removed], [['component/Home'], ['token/space.2'], ['rule/page-only']]);
  const left = await okJson({ action: 'add', id: 'kit' });
  assert.deepEqual(left.kept.find((k) => /gone since/.test(k.why)).keys, ['component/Home', 'token/space.2', 'rule/page-only']);
  const back = await okJson({ action: 'add', id: 'kit', items: ['component/Home'], take: ['token/space.2', 'rule/page-only'] });
  assert.deepEqual(back.added, ['component/Home', 'token/space.2', 'rule/page-only']);
  assert.equal(token('space.2'), '8px');
});

test('a token whose name is a group here is said to be blocked', async () => {
  await saveSystem({ name: 'Kit' });
  project();
  put('tokens.json', { space: { $value: '4px', $type: 'dimension' } });
  assert.deepEqual((await okJson({ action: 'plan', id: 'kit' })).tokens.blocked, ['token/space.2']);
  const out = await okJson({ action: 'add', id: 'kit' });
  assert.ok(out.kept.some((k) => k.why.startsWith('its name is taken here') && k.keys.includes('token/space.2')));
});

test('missing packages are named', async () => {
  item('component', 'Chart', "import { draw } from 'no-such-chart-package';\nexport const Chart = () => <i>{draw()}</i>;\n");
  await saveSystem({ name: 'Kit' });
  project();
  assert.match((await okJson({ action: 'add', id: 'kit' })).missingPackages, /^Not installed: no-such-chart-package\./);
});

test('a failed add leaves the files as they were', async () => {
  await saveSystem({ name: 'Kit' });
  project();
  put('components/Card', 'in the way');
  const before = files();
  const history = H.history();
  assert.equal((await call({ action: 'add', id: 'kit' })).isError, true);
  assert.deepEqual(files(), before);
  assert.deepEqual(H.history(), history);
});

test('save says what it holds and what was left out, and replaces only when told to', async () => {
  item('component', 'Own', "import { x } from '@app/src/x';\nexport const Own = () => <i>{x}</i>;\n");
  const out = await okJson({ action: 'save', name: 'Kit' });
  assert.equal(out.id, 'kit');
  assert.deepEqual(out.designs.sort(), ['component/Button', 'component/Card', 'component/Home']);
  assert.deepEqual(out.leftOut, [{ design: 'component/Own', why: "it uses the app's own files" }]);
  await refused({ action: 'save', name: 'kit' }, /already saved a design system named Kit/);
  const again = await okJson({ action: 'save', name: 'Kit', items: ['component/Card'], replace: true });
  assert.ok(again.replaced);
  assert.deepEqual(again.designs.sort(), ['component/Button', 'component/Card']);
});

test('what it refuses changes nothing', async () => {
  await saveSystem({ name: 'Kit' });
  const before = files();
  await refused({ action: 'plan', id: 'nope' }, /Action "list" gives the ids/);
  await refused({ action: 'add' }, /no saved design system/);
  await refused({ action: 'add', id: 'kit', items: 'component/Button' }, /Give items as a list/);
  await refused({ action: 'add', id: 'kit', items: ['component/Nope'] }, /has no component Nope/);
  await refused({ action: 'add', id: 'kit', take: ['token/nope'] }, /has no token\/nope/);
  await refused({ action: 'delete', id: 'kit' }, /the person's, in Flipbook/);
  await refused({}, /action is/);
  assert.ok(fs.existsSync(systemFolder('kit')));
  assert.deepEqual(files(), before);
  W.openWorkspace(systemFolder('kit'));
  await refused({ action: 'add', id: 'kit' }, /workspace open now/);
});

test('the runs Flipbook starts itself cannot use it', async () => {
  await refused({ action: 'list' }, /This run links the app/, { job: {} });
  const place = { address: 'http://127.0.0.1:5199/mcp' };
  assert.ok(!linkArgs('/x.json').join(' ').includes('flipbook_systems'));
  assert.ok(!codexLinkArgs({ repo: ROOT, place, keeps: [] }).join(' ').includes('flipbook_systems'));
  const at = { base: ROOT, folder: 'runs/x/a', config: '/x.json', model: 'm', session: '', fine: true };
  for (const editor of Object.values(EDITORS)) assert.ok(!editor.args(at).join(' ').includes('flipbook_'));
  assert.ok(EDITORS['claude-code'].args(at).includes('--strict-mcp-config'));
  assert.ok(EDITORS.codex.args(at).includes('--ignore-user-config'));
});

test('an empty workspace is told about the saved ones, and one with a look is not', async () => {
  const { overview } = await import('../server/mcp/overview.js');
  await saveSystem({ name: 'Kit', items: ['component/Button'] });
  assert.equal(overview().savedSystems, undefined);
  clean();
  put('tokens.json', {});
  const said = overview().savedSystems;
  assert.ok(said.list.some((x) => x.id === 'kit' && x.name === 'Kit'));
  assert.match(said.next, /ask whether to start from one of these/);
});

test('the agent is pointed at it in few words', () => {
  const tool = TOOLS.find((t) => t.name === 'flipbook_systems');
  assert.ok(tool.description.length <= 320);
  assert.match(instructions(), /Saved systems: flipbook_systems\./);
  assert.equal(summarize('flipbook_systems', { action: 'plan', id: 'kit' }), 'plan, kit');
});
