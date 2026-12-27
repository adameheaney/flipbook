import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_DIR, ROOT, TMP, TOKENS, put, read, resetRoot, wait } from './setup.js';
import * as S from '../server/store.js';
import { configFile } from '../server/agents/config.js';
import { EDITORS } from '../server/agents/headless.js';
import { canPass } from '../server/agents/run.js';
import { addComment, commentRequest, listComments, putBack, replyTo, resolveComment, stopAllComments, stopComment, stopCommentsOn } from '../server/agents/comment.js';
import { agentJobs, chooseAgent, codexModels, forgetModels } from '../server/agents/models.js';
import { renameArtifact } from '../server/artifacts.js';
import { removeRound } from '../server/rounds/dropped.js';
import { tokensSince } from '../server/rounds/drawnWith.js';
import { finishAgentVariant, startRun } from '../server/rounds/generate.js';
import { openWorkspace } from '../server/workspace.js';
import { addToLibrary } from '../server/app/library.js';
import { createCompiler } from '../server/compile/compiler.js';
import { clearScanCache } from '../server/scan/scan.js';
import { splitNotes } from '../src/variantNotes.ts';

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
    for (const secret of ['.env', '.npmrc', '.git-credentials', 'id_ed25519', '.git/**']) assert.ok(flag(args, '--disallowedTools').split(',').includes(`Read(**/${secret})`), secret);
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

  const accent = ($value) => put('tokens.json', { ...TOKENS, color: { ...TOKENS.color, accent: { $value, $type: 'color' } } });
  const stamp = () => S.getRun(RUN).variants[0].drawnWith;
  const drawnThen = (drawnWith) => {
    const run = S.getRun(RUN);
    run.variants[0].drawnWith = drawnWith;
    S.saveRun(run);
    accent('#ff0000');
  };
  const OLD = { tokens: { 'color-accent': '#2563eb' } };
  const useAccent = () => put(variantFile('a', 'Card.css'), `${read(variantFile('a', 'Card.css'))}\n.card-cta { color: var(--color-accent); }\n`);

  for (const [what, had] of [['the token values it was drawn with', OLD], ['no token values when it had none', undefined]]) {
    test(`a stopped, failed or put back comment leaves an option ${what}`, async () => {
      useAccent();
      drawnThen(had);
      const noted = had ? ['a'] : [];
      const same = () => {
        assert.deepEqual(stamp(), had);
        assert.deepEqual(Object.keys(tokensSince(S.getRun(RUN))), noted);
      };
      const { id } = add();
      edit();
      stopComment({ runId: RUN, id });
      await settle();
      same();
      replyTo({ runId: RUN, id, text: '' }, place());
      edit();
      await claude(1, 'No.', { ok: false });
      same();
      replyTo({ runId: RUN, id, text: '' }, place());
      edit();
      await claude(2, 'Done.');
      assert.equal(stamp().tokens['color-accent'], '#ff0000');
      assert.equal('drawnWith' in only(), false);
      replyTo({ runId: RUN, id, text: 'Bigger' }, place());
      edit('a', 'Add to cart', 'Half made');
      stopComment({ runId: RUN, id });
      await settle();
      assert.equal(stamp().tokens['color-accent'], '#ff0000');
      putBack({ runId: RUN, id });
      same();
    });
  }

  test('resolving a comment while it runs also keeps the token values', async () => {
    useAccent();
    drawnThen(OLD);
    const { id } = add();
    edit();
    resolveComment({ runId: RUN, id });
    await settle();
    assert.match(read(variantFile('a', 'Card.tsx')), /Buy now/);
    assert.deepEqual(stamp(), OLD);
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
    for (const secret of ['.env', '.npmrc', '.git-credentials', 'id_ed25519']) assert.ok(limits.includes(`'**/${secret}'='deny'`), secret);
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

describe('a comment on an approved design', () => {
  const approve = (more = {}) => {
    put('components/Chip/Chip.tsx', `import './Chip.css';\n${CARD.replace('Card', 'Chip')}`);
    put('components/Chip/Chip.demo.tsx', DEMO.replaceAll('Card', 'Chip'));
    put('components/Chip/Chip.css', CSS);
    put('components/Chip/spec.json', { name: 'Chip', kind: 'component', status: 'approved', description: 'A chip', props: [], examples: [], states: [{ id: 'default', label: 'Default', via: {} }], transitions: [], ...more });
  };
  const ask = (more = {}) => addComment({ kind: 'component', name: 'Chip', spot: SPOT, view: { example: 'default', theme: 'light', width: 0 }, text: 'Say Add to cart', ...more }, place()).comment;
  const now = (run) => listComments(run, place()).comments[0];
  const runsNow = () => fs.readdirSync(path.join(ROOT, 'runs')).filter((f) => !f.startsWith('.')).sort();
  const change = (run, from = 'Buy now', to = 'Add to cart') => {
    const file = `runs/${run}/a/Chip.tsx`;
    put(file, read(file).replace(from, to));
  };

  test('opens a round with a copy, and only the copy changes', async () => {
    approve();
    const was = S.readFolderWhole(S.artifactDir('component', 'Chip'));
    const { run, variant } = ask();
    assert.equal(variant, 'a');
    await settle();
    const round = S.getRun(run);
    assert.deepEqual([round.kind, round.name, round.brief, round.fromCurrent, round.variants.length], ['component', 'Chip', 'Say Add to cart', true, 1]);
    assert.equal(round.variants[0].status, 'ready');
    assert.equal(read(`runs/${run}/a/Chip.tsx`), was['Chip.tsx']);
    assert.equal(ran.length, 1);
    assert.deepEqual(flag(ran[0].args, '--allowedTools').split(',').slice(3), [`Edit(runs/${run}/a/**)`, `Write(runs/${run}/a/**)`]);
    change(run);
    await claude(0, 'It says Add to cart.');
    assert.equal(now(run).state, 'done');
    assert.deepEqual(S.readFolderWhole(S.artifactDir('component', 'Chip')), was);
    const { notes } = S.getRun(run).variants[0];
    assert.equal(splitNotes(notes, 'A').title, 'Your change');
    putBack({ runId: run, id: now(run).id });
    assert.equal(read(`runs/${run}/a/Chip.tsx`), was['Chip.tsx']);
    resolveComment({ runId: run, id: now(run).id });
    assert.deepEqual(listComments(run).comments, []);
    S.approveVariant(run, 'a');
    assert.equal(S.getArtifact('component', 'Chip').spec.approvedFrom.run, run);
  });

  test('is refused while another round of the design is being drawn or waits', () => {
    approve();
    const { id } = startRun({ kind: 'component', name: 'Chip', brief: 'Two more', count: 1, fromCurrent: true });
    const before = runsNow();
    assert.throws(() => ask(), /still drawing a round/);
    finishAgentVariant(id, 'a', { notes: 'One: a chip' });
    assert.throws(() => ask(), /waiting for you/);
    assert.deepEqual(runsNow(), before);
  });

  test('stopping keeps the copy, it can be tried again, and a later comment opens another round once that one is decided', async () => {
    approve();
    const { run, id } = ask();
    stopComment({ runId: run, id });
    await settle();
    assert.equal(now(run).state, 'stopped');
    assert.match(read(`runs/${run}/a/Chip.tsx`), /Buy now/);
    const before = ran.length;
    replyTo({ runId: run, id, text: '' }, place());
    await settle();
    assert.equal(ran.length, before + 1);
    change(run);
    await claude(before, 'Done.');
    assert.equal(now(run).state, 'done');
    assert.throws(() => ask(), /waiting for you/);
    S.approveVariant(run, 'a');
    assert.notEqual(ask().run, run);
  });

  test('a refusal leaves no round behind', () => {
    approve();
    const had = runsNow();
    const refused = (more, status) => {
      assert.throws(() => ask(more), { status }, JSON.stringify(more));
      assert.deepEqual(runsNow(), had);
    };
    refused({ text: ' ' }, 400);
    refused({ text: 'x'.repeat(2001) }, 400);
    refused({ kind: 'tokens' }, 400);
    refused({ kind: 'constructor' }, 400);
    refused({ name: '../Chip' }, 400);
    refused({ name: 'Nobody' }, 404);
    refused({ name: 'Card' }, 409);
    fs.rmSync(path.join(ROOT, 'components/Chip/Chip.demo.tsx'));
    refused({}, 409);
    approve();
    fs.rmSync(path.join(ROOT, 'components/Chip/Chip.tsx'));
    refused({}, 409);
    approve();
    connect('claude-code', false);
    refused({}, 409);
    assert.equal(ran.length, 0);
  });

  test('with no round yet, it says who would answer', () => {
    assert.deepEqual(listComments('', place()), { comments: [], agent: { id: 'claude-code', name: 'Claude Code' } });
    connect('claude-code', false);
    assert.equal(listComments('', place()).agent, null);
  });

  describe('that shows the app', () => {
    const APP = path.join(TMP, 'comment-app');
    const inApp = (rel, text) => {
      const file = path.join(APP, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    };
    const spec = (kind, name) => S.getArtifact(kind, name).spec;
    const draws = async ({ run }, name) => {
      const compiler = createCompiler({ root: S.getRoot(), app: APP, base: '/ws' });
      const { problems } = await compiler.compile(`runs/${run}/a/${name}.demo.tsx`);
      compiler.close();
      assert.deepEqual(problems, [], name);
    };
    const seeded = ({ run }) => S.readFolderWhole(S.variantDir(run, 'a'));

    beforeEach(async () => {
      fs.rmSync(APP, { recursive: true, force: true });
      inApp('package.json', '{ "name": "shop", "dependencies": { "react": "19" } }');
      inApp('src/main.jsx', "import { createRoot } from 'react-dom/client';\nimport App from './App';\ncreateRoot(document.body).render(<App />);\n");
      inApp('src/App.jsx', "import { AppShell } from './frame/AppShell';\nimport { Orders } from './pages/Orders';\nexport default function App() { return <AppShell><Orders /></AppShell>; }\n");
      inApp('src/pages/Orders.jsx', "import { Button } from '../kit/Button';\nimport Kit from '../kit/all';\nimport { Panel } from '../kit/Panel';\nexport function Orders() { return <main><Button tone=\"loud\">Pay now</Button><Kit.Note text=\"Hi\" /><Panel><Panel.Head>Due</Panel.Head></Panel></main>; }\n");
      inApp('src/kit/Button.jsx', 'export function Button({ tone, children }) { return <button className={tone}>{children}</button>; }\n');
      inApp('src/kit/all.jsx', 'const Note = ({ text }) => <p>{text}</p>;\nconst kit = { Note };\nexport default kit;\n');
      inApp('src/kit/Panel.jsx', 'const Root = ({ children }) => <section>{children}</section>;\nconst Head = ({ children }) => <h2>{children}</h2>;\nexport const Panel = Object.assign(Root, { Head });\n');
      inApp('src/frame/AppShell.jsx', 'export function AppShell({ children }) { return <div><nav>Shop</nav><main>{children}</main></div>; }\n');
      inApp('.flipbook/app/preview.tsx', 'export const Preview = ({ children }) => children;\n');
      S.setWorkspace(APP);
      S.init();
      clearScanCache();
      const { added } = await addToLibrary({ ids: ['Button', 'Note', 'Panel', 'AppShell'] });
      assert.deepEqual(added.sort(), ['AppShell', 'Button', 'Note', 'Panel']);
    });

    test('a component and the app shell get the app’s code with their own demo and examples', async () => {
      for (const [kind, name, own] of [['component', 'Button', /<button className/], ['shell', 'AppShell', /<nav>Shop/]]) {
        const demo = S.readText(path.join(S.artifactDir(kind, name), `${name}.demo.tsx`));
        const shown = spec(kind, name);
        const made = ask({ kind, name });
        await settle();
        const files = seeded(made);
        await draws(made, name);
        assert.match(files[`${name}.tsx`], own);
        assert.equal(files[`${name}.demo.tsx`], demo);
        const copy = JSON.parse(files['spec.json']);
        assert.deepEqual([copy.link, copy.examples], [undefined, shown.examples]);
        assert.equal(S.getRun(made.run).variants[0].status, 'ready');
        assert.equal(S.getRun(made.run).replaces.file, shown.link.file);
        assert.deepEqual(spec(kind, name), shown);
        await claude(ran.length - 1, 'Nothing changed.');
      }
    });

    test('a scene keeps its demo and gets the app’s view', async () => {
      const dir = S.artifactDir('page', 'Refunds');
      inApp('src/refunds/RefundsView.jsx', 'export const RefundsView = ({ rows }) => <main>{rows.length} built</main>;\n');
      const demo = "import { Refunds } from './Refunds';\nexport default function Demo() { return <Refunds rows={[1]} />; }\n";
      fs.mkdirSync(dir, { recursive: true });
      S.writeText(path.join(dir, 'Refunds.tsx'), 'export { RefundsView as Refunds } from "@app/src/refunds/RefundsView";\n');
      S.writeText(path.join(dir, 'Refunds.demo.tsx'), demo);
      S.saveSpec('page', 'Refunds', { status: 'approved', props: [], examples: [], states: [], transitions: [], link: { file: 'src/refunds/RefundsView.jsx', export: 'RefundsView' } });
      const made = ask({ kind: 'page', name: 'Refunds' });
      await settle();
      await draws(made, 'Refunds');
      assert.match(seeded(made)['Refunds.tsx'], /built<\/main>[^]*RefundsView as Refunds/);
      assert.equal(seeded(made)['Refunds.demo.tsx'], demo);
      assert.match(S.readText(path.join(dir, 'Refunds.tsx')), /@app\//);
    });

    test('one inside another export keeps showing it, and what cannot be copied is refused', async () => {
      const made = ask({ name: 'Note' });
      await settle();
      await draws(made, 'Note');
      assert.match(seeded(made)['Note.tsx'], /Source\.Note/);
      const panel = ask({ name: 'Panel' });
      await draws(panel, 'Panel');
      stopComment({ runId: panel.run, id: panel.id });
      await settle();
      removeRound(panel.run);
      const had = S.listStoredRuns().length;
      S.writeText(path.join(S.artifactDir('component', 'Panel'), 'Panel.demo.tsx'), "import { Panel, PanelHead } from './Panel';\nexport default () => <Panel><PanelHead>Due</PanelHead></Panel>;\n");
      assert.throws(() => ask({ name: 'Panel' }), { status: 409, message: /several parts/ });
      fs.rmSync(path.join(APP, 'src/kit/Button.jsx'));
      assert.throws(() => ask({ name: 'Button' }), { status: 409, message: /no longer has/ });
      assert.equal(S.listStoredRuns().length, had);
    });
  });
});
