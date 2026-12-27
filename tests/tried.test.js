import { put, read, resetRoot, ROOT } from './setup.js';
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../server/store.js';
import * as St from '../server/storage.js';
import { inScenesSaid } from '../src/flipbook/flip/found.ts';
import { setHost } from '../server/host.js';
import { callTool } from '../server/mcp/tools.js';
import { setSelection } from '../server/mcp/agentState.js';
import { scenesWith, triedFilesAt, triedScenes } from '../server/versions/tried.js';

const uses = (names) => names.map((n) => `import { ${n} } from '@ds/${n}/${n}';\n`).join('');
const component = (name, imports = []) => {
  put(`components/${name}/${name}.tsx`, `${uses(imports)}export const ${name} = () => <i>now</i>;\n`);
  put(`components/${name}/spec.json`, { name, kind: 'component', status: 'approved' });
};
const scene = (name, imports, status = 'approved') => {
  put(`pages/${name}/${name}.tsx`, `import './${name}.css';\n${uses(imports)}export const ${name} = () => <main />;\n`);
  put(`pages/${name}/${name}.css`, '.home { color: red; }\n');
  put(`pages/${name}/photo.png`, 'picture');
  put(`pages/${name}/spec.json`, { name, kind: 'page', status });
};
const RUN = '20261226120000-card';
const option = (text = 'option', status = 'ready') => {
  put(`runs/${RUN}/run.json`, { id: RUN, kind: 'component', name: 'Card', brief: 'x', createdAt: '2026-12-26T12:00:00.000Z', variants: [{ id: 'a', status }] });
  put(`runs/${RUN}/a/Card.tsx`, `${uses(['Badge'])}export const Card = () => <b>${text}</b>;\n`);
  put(`runs/${RUN}/a/spec.json`, { name: 'Card', kind: 'component' });
};
const read0 = () => JSON.parse(read(`runs/${RUN}/run.json`));
const file = (dir, f) => fs.readFileSync(path.join(ROOT, dir, f), 'utf8');

describe('an option of a component inside the approved scenes that use it', () => {
  beforeEach(() => {
    resetRoot();
    component('Badge');
    component('Card', ['Badge']);
    component('CardList', ['Card', 'Badge']);
    scene('Home', ['Card', 'Badge']);
    scene('Week', ['CardList']);
    scene('Plain', ['Badge']);
    scene('Draft', ['Card'], 'draft');
    option();
  });

  test('lists approved scenes, also through another component', () => {
    assert.deepEqual(scenesWith('Card').sort(), ['Home', 'Week']);
    assert.deepEqual(triedScenes(RUN, 'a').scenes.map((s) => s.name).sort(), ['Home', 'Week']);
    assert.deepEqual(scenesWith('Nothing'), []);
  });

  test('lays a scene out with the option, and leaves everything approved as it is', () => {
    const before = file('pages/Home', 'Home.tsx');
    const { dir } = triedScenes(RUN, 'a').scenes.find((s) => s.name === 'Home');
    assert.match(file(dir, 'Home.tsx'), /from '\.\.\/\.\.\/components\/Card\/Card'/);
    assert.match(file(dir, 'Home.tsx'), /from '@ds\/Badge\/Badge'/);
    assert.equal(file(dir, 'photo.png'), 'picture');
    assert.match(file(`${dir}/../../components/Card`, 'Card.tsx'), /option/);
    assert.equal(file('pages/Home', 'Home.tsx'), before);
    assert.match(file('components/Card', 'Card.tsx'), /now/);
    assert.equal(triedFilesAt(dir).spec.name, 'Home');
    assert.match(file('versions', '.gitignore'), /\.view\//);
  });

  test('reaches the option through a component in between', () => {
    const { dir } = triedScenes(RUN, 'a').scenes.find((s) => s.name === 'Week');
    assert.match(file(dir, 'Week.tsx'), /from '\.\.\/\.\.\/components\/CardList\/CardList'/);
    assert.match(file(`${dir}/../../components/CardList`, 'CardList.tsx'), /from '\.\.\/\.\.\/components\/Card\/Card'/);
  });

  test('is laid out again only when something changed', () => {
    const marks = () => Object.fromEntries(triedScenes(RUN, 'a').scenes.map((s) => [s.name, s.mark]));
    const first = marks();
    const at = fs.statSync(path.join(ROOT, triedScenes(RUN, 'a').scenes[0].dir, '.manifest')).mtimeMs;
    assert.deepEqual(marks(), first);
    assert.equal(fs.statSync(path.join(ROOT, triedScenes(RUN, 'a').scenes[0].dir, '.manifest')).mtimeMs, at);
    option('another option');
    assert.notEqual(marks().Home, first.Home);
  });

  test('refuses what is not an option of a component, and other folders', () => {
    assert.throws(() => triedScenes(RUN, 'z'), /not an option/);
    assert.throws(() => triedFilesAt(`versions/.view/tried/${RUN}/a/pages/Plain`), /does not show/);
    assert.equal(triedFilesAt('versions/.view/pages/Home/v1'), null);
    assert.equal(triedFilesAt(`versions/.view/tried/${RUN}/a/pages/../../../../../pages/Home`), null);
    option('x', 'generating');
    assert.deepEqual(triedScenes(RUN, 'a').scenes, []);
  });

  test('never writes through a link', () => {
    const laid = path.join(ROOT, 'versions/.view/tried', RUN, 'a');
    fs.rmSync(laid, { recursive: true, force: true });
    fs.mkdirSync(laid, { recursive: true });
    fs.symlinkSync(path.join(ROOT, 'components'), path.join(laid, 'components'), 'junction');
    assert.throws(() => triedScenes(RUN, 'a'), /is a link/);
    fs.unlinkSync(path.join(laid, 'components'));
    assert.match(file('components/Card', 'Card.tsx'), /now/);
  });

  test('finds every way to import the component, also in files beside the scene', () => {
    put('pages/Plain/Plain.tsx', "import { cell } from './cells';\nexport const Plain = () => cell;\n");
    put('pages/Plain/cells.ts', "export { Card as cell } from '@ds/Card/Card.tsx';\nconst later = () => import('@ds/Card/Card');\n");
    const { dir } = triedScenes(RUN, 'a').scenes.find((s) => s.name === 'Plain');
    assert.doesNotMatch(file(dir, 'cells.ts'), /@ds/);
  });

  test('an option that uses a component built from it is laid out once', () => {
    put(`runs/${RUN}/a/Card.tsx`, `${uses(['CardList'])}export const Card = () => <b />;\n`);
    const first = triedScenes(RUN, 'a');
    const at = path.join(ROOT, first.scenes[0].dir, '../../components/Card/.manifest');
    const was = fs.statSync(at).mtimeMs;
    assert.deepEqual(triedScenes(RUN, 'a'), first);
    assert.equal(fs.statSync(at).mtimeMs, was);
  });

  test('leaves out scenes built in the app, and those that draw app parts when the component stands for one', () => {
    put('pages/Home/spec.json', { name: 'Home', kind: 'page', status: 'approved', builtInApp: { file: 'src/Home.tsx' } });
    assert.deepEqual(scenesWith('Card'), ['Week']);
    put('pages/Week/Week.tsx', `${uses(['CardList'])}import { Bar } from '@app/src/Bar';\nexport const Week = () => <Bar />;\n`);
    assert.deepEqual(scenesWith('Card'), ['Week']);
    put('components/Card/spec.json', { name: 'Card', kind: 'component', status: 'approved', replaces: { file: 'src/Card.tsx', export: 'Card' } });
    assert.deepEqual(scenesWith('Card'), []);
  });

  test('flipbook_screenshot draws an option inside a scene, with the scene\'s examples', async () => {
    put('pages/Home/spec.json', { name: 'Home', kind: 'page', status: 'approved', examples: [{ id: 'empty', label: 'Empty' }] });
    const asked = [];
    const off = setHost({ shoot: async (what) => (asked.push(what), what.shots ? { heights: [500], errors: [''], images: ['AA'], places: [[0]] } : { height: 900, images: ['AA'] }) });
    const send = async (args) => {
      const out = await callTool('flipbook_screenshot', { kind: 'component', name: 'Card', runId: RUN, variant: 'a', in: 'Home', ...args });
      return { text: out.content[0].text, error: Boolean(out.isError) };
    };
    try {
      const dir = `versions/.view/tried/${RUN}/a/pages/Home`;
      const drawn = await send({ theme: 'dark', state: 'empty' });
      assert.match(drawn.text, /^Card, variant a, in the scene Home, dark, 1440px wide\./);
      assert.equal(asked[0].path, `/view/scenes/Home?theme=dark&width=1440&state=empty&live=0&dir=${encodeURIComponent(dir)}`);
      assert.match(file(`${dir}/../../components/Card`, 'Card.tsx'), /option/);
      assert.match((await send({ shots: [{ state: 'empty', width: 390 }] })).text, /^Card, variant a, in the scene Home\. Picture 1/);
      assert.equal(asked[1].shots[0].path, `/view/scenes/Home?width=390&state=empty&live=0&dir=${encodeURIComponent(dir)}`);
      put(`runs/${RUN}/a/spec.json`, { name: 'Card', kind: 'component', knobs: [{ id: 'gap', label: 'Gap', type: 'range', min: 0, max: 40, step: 1, default: 8, unit: 'px' }] });
      setSelection({ tuned: [{ runId: RUN, variant: 'a', knobs: { gap: 12 } }] });
      assert.match((await send({})).text, /^Card, variant a \(without the person's tuning, which approving keeps\), in the scene Home/);
      setSelection({ tuned: [{ runId: RUN, variant: 'a', knobs: { gap: 8 } }] });
      assert.match((await send({})).text, /^Card, variant a, in/);
      setSelection({});
      const drawings = asked.length;
      for (const [args, said] of [
        [{ in: 'Plain' }, /Plain is not an approved scene that can show Card\. These can: Home, Week\./],
        [{ in: 'Draft' }, /Draft is not an approved scene/],
        [{ state: 'open' }, /Home has no example or state open\. It has default, empty\./],
        [{ runId: undefined, variant: undefined }, /in is for a variant of a component round/],
        [{ kind: 'scene', name: 'Home' }, /in is for a variant of a component round/],
        [{ kind: 'tokens' }, /in is for a variant of a component, not for tokens/],
        [{ variant: 'b' }, /no variant b/],
      ]) {
        const out = await send(args);
        assert.ok(out.error);
        assert.match(out.text, said);
      }
      option('x', 'generating');
      assert.match((await send({})).text, /not finished yet/);
      assert.equal(asked.length, drawings);
    } finally {
      off();
      setSelection({});
    }
  });

  test('Clean up removes it once the round is decided', async () => {
    const laid = path.join(ROOT, 'versions/.view/tried', RUN);
    triedScenes(RUN, 'a');
    await St.cleanup();
    assert.ok(fs.existsSync(laid));
    put(`runs/${RUN}/run.json`, { ...read0(), approved: 'a' });
    await St.cleanup();
    assert.ok(!fs.existsSync(laid));
  });

  test('says that a tuned option is shown without its tuning', () => {
    const at = { tag: 'A', scene: 'Home', whole: true };
    assert.equal(inScenesSaid({ ...at, tuned: false }), 'Only a look. Home changes when you approve A.');
    assert.equal(inScenesSaid({ ...at, tuned: true }), 'Only a look. Home changes when you approve A. This shows A without your tuning, but approving keeps your tuning, so it will look different from this.');
    assert.equal(inScenesSaid({ ...at, whole: false, tuned: true }), 'Only a look. Nothing changes. This shows A without your tuning.');
  });
});
