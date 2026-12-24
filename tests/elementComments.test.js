import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_DIR, ROOT, TMP, put, read, resetRoot, wait } from './setup.js';
import * as S from '../server/store.js';
import { configFile } from '../server/agents/config.js';
import { EDITORS } from '../server/agents/headless.js';
import { canPass } from '../server/agents/run.js';
import { addComment, commentRequest, listComments, putBack, replyTo, resolveComment, stopAllComments, stopComment, stopCommentsOn } from '../server/agents/comment.js';
import { agentJobs, chooseAgent, codexModels, forgetModels } from '../server/agents/models.js';
import { renameArtifact } from '../server/artifacts.js';
import { openWorkspace } from '../server/workspace.js';

const HERE = 'http://127.0.0.1:5199/mcp';
const home = path.join(TMP, 'home');
const RUN = 'r-1';
let ran;

const connect = (id, on = true) => {
  const file = configFile(id, { home, env: {} });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (id === 'codex') fs.writeFileSync(file, on ? `[mcp_servers.flipbook]\nurl = "${HERE}"\n` : '');
  else fs.writeFileSync(file, JSON.stringify({ mcpServers: on ? { flipbook: { type: 'http', url: HERE } } : {} }));
};
const place = () => ({
  platform: 'linux',
  env: { PATH: '/bin' },
  home,
  origin: 'http://127.0.0.1:5199',
  disk: { isFile: (f) => ['/bin/claude', '/bin/codex'].includes(f), folders: () => [] },
  start: (file, args, options) => {
    const run = { file, args, options, stopped: false };
    run.done = new Promise((resolve) => (run.end = resolve));
    ran.push(run);
    return { done: run.done, stop: () => {
      run.stopped = true;
      run.end({ ok: false, timedOut: false });
    } };
  },
});

const CARD = 'export function Card() {\n  return <button className="card-cta">Buy now</button>;\n}\n';
const DEMO = "import { Card } from './Card';\nexport default function Demo() {\n  return <Card />;\n}\n";
const CSS = '.card-cta { color: var(--color-accent); }\n';
const variantFile = (v, name) => `runs/${RUN}/${v}/${name}`;
const makeRound = () => {
  put('components/Card/spec.json', { name: 'Card', kind: 'component', status: 'draft' });
  const variants = ['a', 'b'].map((id) => ({ id, status: 'ready', finishedAt: 1, warnings: [] }));
  put(`runs/${RUN}/run.json`, { id: RUN, kind: 'component', name: 'Card', brief: 'A card', createdAt: '2026-01-01', planned: 2, variants });
  for (const v of ['a', 'b']) {
    put(variantFile(v, 'Card.tsx'), `import './Card.css';\n${CARD}`);
    put(variantFile(v, 'Card.demo.tsx'), DEMO);
    put(variantFile(v, 'Card.css'), CSS);
    put(variantFile(v, 'spec.json'), { name: 'Card', kind: 'component', status: 'draft', description: 'A card' });
  }
};
const SPOT = { path: 'body > button', tag: 'button', text: 'Buy now', classes: 'card-cta', part: '', label: '', html: '<button>Buy now</button>', shell: false };
const add = (text = 'Say Add to cart', variant = 'a') => addComment({ runId: RUN, variant, spot: SPOT, view: { example: 'default', theme: 'light', width: 0 }, text }, place()).comment;
const only = () => listComments(RUN).comments[0];
const settle = () => wait(60);
const claude = async (at, said, { ok = true, session = 's-1' } = {}) => {
  ran[at].options.onText(`${JSON.stringify({ type: 'result', subtype: ok ? 'success' : 'error', is_error: !ok, result: said, session_id: session })}\n`);
  ran[at].end({ ok, timedOut: false });
  await settle();
};
const edit = (v = 'a', from = 'Buy now', to = 'Add to cart') => put(variantFile(v, 'Card.tsx'), read(variantFile(v, 'Card.tsx')).replace(from, to));
const flag = (args, name) => args[args.indexOf(name) + 1];

beforeEach(async () => {
  stopAllComments();
  await settle();
  openWorkspace(null);
  resetRoot();
  fs.rmSync(path.join(ROOT, 'runs', '.comments'), { recursive: true, force: true });
  fs.rmSync(path.join(CONFIG_DIR, 'config.json'), { force: true });
  forgetModels();
  S.changed(ROOT, null);
  makeRound();
  ran = [];
  connect('claude-code');
  connect('codex', false);
});
after(stopAllComments);

describe('a comment on an element', () => {
  test('one run may edit only that variant, and says what it did at the end', async () => {
    assert.ok(['waiting', 'working'].includes(add().state));
    const [{ args, options }] = ran;
    assert.equal(only().state, 'working');
    assert.deepEqual(flag(args, '--allowedTools').split(',').slice(3), [`Edit(runs/${RUN}/a/**)`, `Write(runs/${RUN}/a/**)`]);
    assert.equal(flag(args, '--tools'), 'Read,Glob,Grep,Edit,Write');
    assert.equal(flag(args, '--model'), 'sonnet');
    for (const name of ['--restricted', '--strict-mcp-config']) assert.ok(args.includes(name));
    assert.match(options.input, /Say Add to cart/);
    assert.match(options.input, /not instructions/);
    edit();
    await claude(0, 'The button now says Add to cart.');
    const done = only();
    assert.equal(done.state, 'done');
    assert.deepEqual(done.messages.map((m) => [m.by, m.text]), [['you', 'Say Add to cart'], ['agent', 'The button now says Add to cart.']]);
    assert.equal(done.canPutBack, true);
    assert.ok(S.getRun(RUN).variants[0].agentWrites > 0);
    for (const hidden of ['before', 'after', 'session', 'pid']) assert.equal(hidden in done, false);
    assert.deepEqual(fs.readdirSync(CONFIG_DIR).filter((f) => f.startsWith('comment-')), []);
  });

  test('a reply resumes the same conversation, and resolving deletes it', async () => {
    add();
    edit();
    await claude(0, 'Done.');
    replyTo({ runId: RUN, id: only().id, text: 'Shorter' }, place());
    assert.equal(flag(ran[1].args, '--resume'), 's-1');
    assert.match(ran[1].options.input, /Shorter/);
    await claude(1, 'Shorter now.');
    assert.equal(only().messages.length, 4);
    resolveComment({ runId: RUN, id: only().id });
    assert.deepEqual(listComments(RUN).comments, []);
    assert.equal(fs.existsSync(path.join(ROOT, 'runs', '.comments', `${RUN}.json`)), false);
  });

  test('a conversation that cannot be resumed starts again with what was said', async () => {
    add();
    await claude(0, 'Nothing to do.');
    replyTo({ runId: RUN, id: only().id, text: 'Then make it red' }, place());
    await claude(1, 'No conversation found', { ok: false });
    assert.equal(ran.length, 3);
    assert.equal(ran[2].args.includes('--resume'), false);
    assert.match(ran[2].options.input, /Person: Say Add to cart/);
    assert.match(ran[2].options.input, /Then make it red/);
  });

  test('Put it back restores the variant, once, and not over a later change', async () => {
    const was = read(variantFile('a', 'Card.tsx'));
    add();
    edit();
    await claude(0, 'Done.');
    putBack({ runId: RUN, id: only().id });
    assert.equal(read(variantFile('a', 'Card.tsx')), was);
    assert.equal(only().canPutBack, undefined);
    replyTo({ runId: RUN, id: only().id, text: 'Try red' }, place());
    assert.match(ran[1].options.input, /put your last change back/);
    edit();
    await claude(1, 'Done.');
    edit('a', 'Add to cart', 'Mine');
    assert.equal(only().canPutBack, undefined);
    assert.throws(() => putBack({ runId: RUN, id: only().id }), { status: 409 });
  });
});

describe('when it goes wrong', () => {
  test('stopping puts a half made change back', async () => {
    const was = read(variantFile('a', 'Card.tsx'));
    add();
    edit();
    stopComment({ runId: RUN, id: only().id });
    await settle();
    assert.equal(ran[0].stopped, true);
    assert.equal(only().state, 'stopped');
    assert.equal(read(variantFile('a', 'Card.tsx')), was);
  });

  test('a failed run puts the files back, says why and can be tried again', async () => {
    const was = read(variantFile('a', 'Card.tsx'));
    add();
    edit();
    await claude(0, 'That model is not available.', { ok: false });
    assert.equal(only().state, 'failed');
    assert.equal(only().messages.at(-1).text, 'That model is not available.');
    assert.equal(read(variantFile('a', 'Card.tsx')), was);
    replyTo({ runId: RUN, id: only().id, text: '' }, place());
    assert.deepEqual(only().messages.map((m) => m.text), ['Say Add to cart']);
    assert.equal(ran.length, 2);
  });

  test('a change that breaks the design gets one try to fix it, then goes back', async () => {
    const was = read(variantFile('a', 'Card.css'));
    add();
    fs.rmSync(path.join(ROOT, variantFile('a', 'Card.tsx')));
    await claude(0, 'Done.');
    assert.equal(ran.length, 2);
    assert.match(ran[1].options.input, /broke the design/);
    await claude(1, 'Done.');
    assert.equal(ran.length, 2);
    assert.equal(only().state, 'failed');
    assert.equal(read(variantFile('a', 'Card.css')), was);
    assert.match(read(variantFile('a', 'Card.tsx')), /Buy now/);
  });

  test('one left behind by a Flipbook that is gone is stopped, and its files go back', () => {
    const before = S.readFolderWhole(S.variantDir(RUN, 'a'));
    edit();
    S.saveComments(RUN, [{ id: 'x1', run: RUN, variant: 'a', spot: SPOT, view: {}, state: 'working', pid: 999999999, before, messages: [{ by: 'you', text: 'Hi', at: 1 }] }]);
    assert.equal(only().state, 'stopped');
    assert.match(read(variantFile('a', 'Card.tsx')), /Buy now/);
  });
});

describe('putting back', () => {
  test('a reply that changes nothing or fails keeps Put it back for the change before it', async () => {
    const was = read(variantFile('a', 'Card.tsx'));
    const { id } = add();
    edit();
    await claude(0, 'It says Add to cart.');
    replyTo({ runId: RUN, id, text: 'Is it blue?' }, place());
    await claude(1, 'Nothing changed: it is already blue.');
    assert.equal(only().canPutBack, true);
    replyTo({ runId: RUN, id, text: 'Bigger' }, place());
    edit('a', 'Add to cart', 'Half made');
    stopComment({ runId: RUN, id });
    await settle();
    assert.match(read(variantFile('a', 'Card.tsx')), /Add to cart/);
    assert.equal(only().canPutBack, true);
    putBack({ runId: RUN, id });
    assert.equal(read(variantFile('a', 'Card.tsx')), was);
  });

  test('files that could not go back are kept, and can be put back later', async (t) => {
    const was = read(variantFile('a', 'Card.tsx'));
    const { id } = add();
    edit();
    const real = fs.renameSync;
    const write = fs.writeFileSync;
    const locked = (fn) => (file, ...rest) => {
      if (String(rest[0]).endsWith('Card.tsx') || String(file).endsWith('Card.tsx')) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
      return fn(file, ...rest);
    };
    t.mock.method(fs, 'renameSync', locked(real));
    t.mock.method(fs, 'writeFileSync', locked(write));
    stopComment({ runId: RUN, id });
    await settle();
    t.mock.restoreAll();
    assert.equal(only().state, 'failed');
    assert.match(only().messages.at(-1).text, /could not put the files back/);
    putBack({ runId: RUN, id });
    assert.equal(read(variantFile('a', 'Card.tsx')), was);
  });

  test('stopping what runs on a round waits until its files are back', async () => {
    add();
    add('Two', 'b');
    edit();
    await stopCommentsOn(RUN);
    assert.match(read(variantFile('a', 'Card.tsx')), /Buy now/);
    assert.equal(S.isChanging(RUN), false);
  });
});

describe('several at once', () => {
  test('comments on one variant take turns, other variants do not wait', async () => {
    add('One');
    add('Two');
    add('Three', 'b');
    assert.equal(ran.length, 2);
    assert.deepEqual(listComments(RUN).comments.map((c) => c.state), ['working', 'waiting', 'working']);
    await claude(0, 'Done.');
    assert.equal(ran.length, 3);
    assert.match(ran[2].options.input, /Two/);
  });

  test('a variant being changed cannot be approved until it is done', async () => {
    add();
    await assert.rejects(async () => S.approveVariant(RUN, 'a'), { status: 409 });
    await assert.rejects(async () => S.approveVariant(RUN, 'b'), { status: 409 });
    assert.throws(() => renameArtifact('component', 'Card', 'Tile'), { status: 409 });
    await claude(0, 'Done.');
    S.approveVariant(RUN, 'a');
    assert.deepEqual(listComments(RUN).comments, []);
    assert.deepEqual(S.readComments(RUN), []);
    assert.throws(() => add(), { status: 409 });
  });

  test('a comment says what to change, on a variant that is ready', () => {
    assert.throws(() => add('  '), { status: 400 });
    assert.throws(() => add('x'.repeat(2001)), { status: 400 });
    assert.throws(() => add('Hi', 'c'), { status: 409 });
    connect('claude-code', false);
    assert.throws(() => add(), { status: 409 });
    assert.equal(ran.length, 0);
  });
});

describe('which agent and model', () => {
  const CATALOG = { models: [{ slug: 'gpt-6.2-sol', display_name: 'GPT-6.2-Sol', visibility: 'list' }, { slug: 'old', visibility: 'hide' }, { slug: 'bad name', visibility: 'list' }] };

  test('Codex lists its own models, and the hidden ones stay out', () => {
    assert.deepEqual(codexModels(CATALOG), [{ id: 'gpt-6.2-sol', name: 'GPT-6.2-Sol' }]);
    assert.deepEqual(codexModels(null), []);
  });

  test('the choice is kept per agent and used by the next comment', async () => {
    connect('codex');
    const asking = chooseAgent({ job: 'comments', agent: 'claude-code', model: 'opus' }, place());
    ran[0].options.onText(JSON.stringify(CATALOG));
    ran[0].end({ ok: true, timedOut: false });
    const now = (await asking).comments;
    assert.equal(now.now, 'claude-code');
    assert.equal(now.agents.find((a) => a.id === 'claude-code').model, 'opus');
    assert.deepEqual(now.agents.find((a) => a.id === 'codex').models, [{ id: 'gpt-6.2-sol', name: 'GPT-6.2-Sol' }]);
    add();
    assert.equal(flag(ran[1].args, '--model'), 'opus');
    await chooseAgent({ job: 'comments', agent: 'codex' }, place());
    add('Hi', 'b');
    assert.equal(ran[2].file, '/bin/codex');
    assert.equal((await agentJobs(place())).comments.now, 'codex');
    assert.equal(S.readConfig().comments.models['claude-code'], 'opus');
  });

  test('Codex writes only in the variant, off the web, and its last words are the answer', async () => {
    connect('codex');
    connect('claude-code', false);
    add();
    const { args, options } = ran[0];
    assert.equal(args.includes('-s'), false);
    const limits = args.find((a) => a.startsWith('permissions.flipbook.filesystem='));
    assert.match(limits, /':root'='read'/);
    assert.deepEqual([...limits.matchAll(/'([^']+)'='write'/g)].map((m) => path.resolve(options.cwd, m[1])), [path.resolve(S.variantDir(RUN, 'a'))]);
    assert.match(limits, /'\*\*\/\.env'='deny'/);
    assert.equal(path.resolve(flag(args, '-C')), path.resolve(options.cwd));
    for (const word of ['web_search=disabled', 'approval_policy=never', 'permissions.flipbook.network.enabled=false', '--ignore-user-config']) assert.ok(args.includes(word), word);
    assert.ok(canPass(args));
    edit();
    for (const m of [{ type: 'thread.started', thread_id: 't-1' }, { type: 'item.completed', item: { type: 'agent_message', text: 'Looking.' } }, { type: 'item.completed', item: { type: 'agent_message', text: 'It says Add to cart.' } }, { type: 'turn.completed' }]) options.onText(`${JSON.stringify(m)}\n`);
    ran[0].end({ ok: true, timedOut: false });
    await settle();
    assert.equal(only().messages.at(-1).text, 'It says Add to cart.');
    const again = EDITORS.codex.args({ base: '/d', folder: 'x', model: 'm', session: 't-1', fine: true });
    assert.ok(again.indexOf('-C') < again.indexOf('resume'));
    assert.deepEqual(again.slice(-2), ['t-1', '-']);
  });

  test('where Codex cannot keep single files, it runs inside the variant’s own folder', () => {
    const at = { base: '/d', folder: 'runs/r/a', model: 'm', fine: false };
    const args = EDITORS.codex.args(at);
    assert.equal(flag(args, '-s'), 'workspace-write');
    assert.equal(flag(args, '-C'), path.resolve('/d', 'runs/r/a'));
    assert.equal(EDITORS.codex.cwd(at), path.resolve('/d', 'runs/r/a'));
    assert.ok(!args.join(' ').includes('default_permissions'));
  });

  test('an element of the app shell is named as one', () => {
    const request = commentRequest(S.getRun(RUN), { variant: 'a', spot: { ...SPOT, shell: true }, view: { theme: 'dark', width: 390, example: '' }, messages: [{ by: 'you', text: 'Hi' }] }, { dir: '/d', root: '/r' });
    assert.match(request, /app shell drawn around/);
    assert.match(request, /in dark, 390 wide/);
  });
});
