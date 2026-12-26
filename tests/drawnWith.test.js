import { put, resetRoot, TOKENS } from './setup.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import * as S from '../server/store.js';
import { createFlipbook } from '../server/handlers.js';
import { drawnWith, tokensSince } from '../server/rounds/drawnWith.js';
import { finishAgentVariant, startRun } from '../server/rounds/generate.js';
import { whatChanged } from '../src/flipbook/whatChanged.ts';

beforeEach(resetRoot);

const withColors = (colors) => put('tokens.json', { ...TOKENS, color: { ...TOKENS.color, ...colors } });
const color = ($value, dark) => ({ $value, $type: 'color', ...(dark ? { $extensions: { mode: { dark } } } : {}) });

function parts() {
  put('components/Tag/Tag.css', '.t { color: var(--color-accent); }');
  put('components/Tag/Tag.tsx', 'export default () => null;');
  put('components/Badge/Badge.tsx', 'import Tag from "@ds/Tag/Tag"; export default () => null;');
  put('shells/Frame/spec.json', { name: 'Frame', kind: 'shell', default: true });
  put('shells/Frame/Frame.tsx', 'export default () => null;');
  put('shells/Frame/Frame.css', '.f { background: var(--color-bg); }');
  return { 'Home.tsx': 'import Badge from "@ds/Badge/Badge";' };
}

test('an option remembers the tokens of its components and its app shell too', () => {
  const scene = parts();
  assert.deepEqual(drawnWith(scene, { kind: 'page', name: 'Home', shell: 'none' }), { tokens: { 'color-accent': '#2563eb' } });
  assert.deepEqual(drawnWith(scene, { kind: 'page', name: 'Home' }), { tokens: { 'color-accent': '#2563eb', 'color-bg': '#ffffff' } });
});

test('a waiting option names the tokens that changed after it was drawn, until they are back', () => {
  const had = drawnWith(parts(), { kind: 'page', name: 'Home' });
  const run = { kind: 'page', variants: [{ id: 'a', status: 'ready', drawnWith: had }, { id: 'b', status: 'ready' }, { id: 'c', status: 'generating', drawnWith: had }] };
  assert.deepEqual(tokensSince(run), {});
  withColors({ accent: color('#ff0000'), bg: color('#ffffff', '#111111') });
  const since = tokensSince(run);
  assert.deepEqual(Object.keys(since), ['a']);
  assert.deepEqual(since.a.map((c) => [c.id, c.was, c.now, Boolean(c.dark)]), [['color-accent', '#2563eb', '#ff0000', false], ['color-bg', undefined, '#111111', true]]);
  assert.deepEqual(whatChanged(since.a).map((c) => [c.line, c.was, c.now]), [['The main color changed from blue to red.', '#2563eb', '#ff0000'], ['The page color is different in dark mode now.', undefined, '#111111']]);
  assert.deepEqual(tokensSince({ ...run, approved: 'a' }), {});
  assert.deepEqual(tokensSince({ ...run, dismissed: 1 }), {});
  withColors({ accent: color('#2563EB') });
  assert.deepEqual(tokensSince(run), {});
  put('tokens.json', TOKENS);
  assert.deepEqual(tokensSince(run), {});
});

test('a token that is gone is named, and a tokens file that cannot be read names nothing', () => {
  const run = { kind: 'component', variants: [{ id: 'a', status: 'ready', drawnWith: { tokens: { 'color-old': '#123456' } } }] };
  assert.deepEqual(tokensSince(run), { a: [{ type: 'token', id: 'color-old', text: 'Token --color-old was removed' }] });
  put('tokens.json', '{ not json');
  assert.deepEqual(tokensSince(run), {});
});

test('writing an option records its token values, which only the notes route sends', async (t) => {
  const flipbook = createFlipbook();
  const server = http.createServer((req, res) => flipbook.handle(req, res));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  flipbook.listening(server.address());
  t.after(async () => {
    flipbook.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  });
  S.createArtifact('component', 'Chip');
  const run = startRun({ kind: 'component', name: 'Chip', brief: 'x', count: 1 });
  const write = () => {
    put(`runs/${run.id}/a/Chip.tsx`, "import './Chip.css';\nexport const Chip = () => <b className=\"ds-chip\">Chip</b>;\n");
    put(`runs/${run.id}/a/Chip.demo.tsx`, "import { Chip } from './Chip';\nexport default () => <Chip />;\n");
    put(`runs/${run.id}/a/Chip.css`, '.ds-chip { color: var(--color-accent); }\n');
    put(`runs/${run.id}/a/spec.json`, { description: 'x', states: [{ id: 'default', label: 'Default' }], transitions: [] });
    finishAgentVariant(run.id, 'a');
  };
  const since = async () => (await (await fetch(`http://127.0.0.1:${server.address().port}/api/runs/tokens-since?run=${run.id}`)).json()).since;
  write();
  assert.deepEqual(S.getRun(run.id).variants[0].drawnWith, { tokens: { 'color-accent': '#2563eb' } });
  assert.ok(S.runsSinceText('').includes(run.id) && !S.runsSinceText('').includes('drawnWith'));
  assert.deepEqual(await since(), {});
  withColors({ accent: color('#ff0000') });
  let changed = await since();
  for (let tries = 0; !changed.a && tries < 200; tries += 1) {
    await new Promise((r) => setTimeout(r, 25));
    changed = await since();
  }
  assert.deepEqual(changed.a?.map((c) => c.id), ['color-accent']);
  write();
  assert.deepEqual(await since(), {});
});
