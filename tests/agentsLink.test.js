import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { CONFIG_DIR, FLIPBOOK_DIR, TMP, wait } from './setup.js';
import * as S from '../server/store.js';
import { openWorkspace } from '../server/workspace.js';
import { codexIsFine, configFile } from '../server/agents/config.js';
import { listAgents } from '../server/agents/index.js';
import { fileOfCall, forgetLink, linkArgs, linkEnv, linkJob, startLink, stepOfCall, stopLink } from '../server/agents/link.js';
import { SECRETS, claudeKeepsFrom } from '../server/agents/headless.js';
import { isSecret } from '../server/app/files.js';
import { setHost } from '../server/host.js';
import { canPass, startAgent } from '../server/agents/run.js';
import { chooseAgent } from '../server/agents/models.js';

const HERE = 'http://127.0.0.1:5199/mcp';
const app = path.join(TMP, 'an app');
const home = path.join(TMP, 'home');
let ran;

const connect = (url) => {
  const file = configFile('claude-code', { home, env: {} });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ mcpServers: url ? { flipbook: { type: 'http', url } } : {} }));
};

const place = (more = {}) => ({
  platform: 'linux',
  env: { PATH: '/bin' },
  home,
  origin: 'http://127.0.0.1:5199',
  disk: { isFile: (f) => ['/bin/claude', '/bin/codex'].includes(f), folders: () => [] },
  start: (file, args, options) => {
    const run = { file, args, options, stopped: false };
    run.done = new Promise((resolve) => (run.end = resolve));
    ran.push(run);
    return { done: run.done, stop: () => (run.stopped = true) };
  },
  ...more,
});

const say = (message, at = 0) => ran[at].options.onText(`${JSON.stringify(message)}\n`);
const calls = (name, input) => say({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });
const finish = async (how = { ok: true, timedOut: false }, at = 0) => {
  ran[at].end(how);
  await wait(0);
};
const jobKey = () => JSON.parse(fs.readFileSync(ran[0].args[ran[0].args.indexOf('--mcp-config') + 1], 'utf8')).mcpServers.flipbook.headers['x-flipbook-job'];
const configs = () => fs.readdirSync(CONFIG_DIR).filter((f) => f.startsWith('link-'));

beforeEach(() => {
  forgetLink();
  ran = [];
  fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, 'package.json'), '{"dependencies":{"react":"19"}}');
  openWorkspace(app);
  connect(HERE);
});
after(forgetLink);

describe('starting a link', () => {
  test('it runs in the app, asks over stdin and keeps to the workspace folder', () => {
    assert.equal(startLink('claude-code', place()).state, 'working');
    const [{ file, args, options }] = ran;
    assert.equal(file, '/bin/claude');
    assert.equal(path.resolve(options.cwd), path.resolve(S.repoRoot()));
    assert.match(options.input, /link this app/);
    const after = (flag) => args[args.indexOf(flag) + 1];
    assert.deepEqual(JSON.parse(fs.readFileSync(after('--mcp-config'), 'utf8')), { mcpServers: { flipbook: { type: 'http', url: HERE, headers: { 'x-flipbook-job': jobKey() } } } });
    assert.equal(args.includes('--settings'), false);
    for (const flag of ['--restricted', '--strict-mcp-config']) assert.ok(args.includes(flag), flag);
    assert.equal(after('--tools'), 'Read,Glob,Grep,Edit,Write');
    assert.equal(after('--permission-mode'), 'dontAsk');
    for (const secret of ['.env', '.npmrc', '.git-credentials', 'id_ed25519', '.htpasswd', '*.tfstate', 'id_ecdsa', '.docker/**', '.git/**']) assert.ok(after('--disallowedTools').split(',').includes(`Read(**/${secret})`), secret);
    const allowed = after('--allowedTools').split(',');
    assert.deepEqual(allowed.filter((t) => /^(?:Edit|Write)/.test(t)), ['Edit(.flipbook/**)', 'Write(.flipbook/**)']);
    for (const tool of ['approve', 'open_workspace', 'rules', 'start_round', 'rename']) assert.ok(!allowed.includes(`mcp__flipbook__flipbook_${tool}`), tool);
  });

  test('it may take pictures only where Flipbook can', () => {
    const allowed = () => linkArgs('/x.json').join(' ').includes('flipbook_screenshot');
    assert.equal(allowed(), false);
    setHost({ shoot: async () => null });
    assert.equal(allowed(), true);
    setHost(null);
  });

  test('the settings file has a full path, also when the config folder is relative', () => {
    process.env.FLIPBOOK_CONFIG_DIR = path.relative(process.cwd(), CONFIG_DIR) || '.';
    try {
      startLink('claude-code', place());
    } finally {
      process.env.FLIPBOOK_CONFIG_DIR = CONFIG_DIR;
    }
    const { args } = ran[0];
    assert.ok(path.isAbsolute(args[args.indexOf('--mcp-config') + 1]));
  });

  test('a second start joins the one that runs', () => {
    startLink('claude-code', place());
    startLink('claude-code', place());
    assert.equal(ran.length, 1);
  });

  test('only a connected agent Flipbook can start, and only with an app open', () => {
    assert.throws(() => startLink('codex', place()), { status: 409 });
    assert.throws(() => startLink('antigravity', place({ disk: { isFile: (f) => f === '/bin/agy', folders: () => [] } })), { status: 400 });
    assert.throws(() => startLink('nope', place()), { status: 400 });
    connect('');
    assert.throws(() => startLink('claude-code', place()), { status: 409 });
    assert.equal('links' in listAgents(place()).agents.find((a) => a.id === 'claude-code'), false);
    connect(HERE);
    assert.equal(listAgents(place()).agents.find((a) => a.id === 'claude-code').links, true);
    openWorkspace(null);
    assert.throws(() => startLink('claude-code', place()), { status: 400 });
    assert.equal(ran.length, 0);
  });

  test('inside another Claude Code, that session’s own settings are left out', () => {
    const own = { PATH: '/bin', ANTHROPIC_API_KEY: 'k', CLAUDE_CODE_USE_BEDROCK: '1' };
    assert.deepEqual(linkEnv(own), own);
    assert.deepEqual(linkEnv({ ...own, CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'x', CLAUDE_CONFIG_DIR: '/c' }), { PATH: '/bin', CLAUDE_CONFIG_DIR: '/c' });
  });
});

describe('with Codex', () => {
  const withCodex = () => {
    const file = configFile('codex', { home, env: {} });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `[mcp_servers.flipbook]\nurl = "${HERE}"\n`);
  };
  const limits = () => ran[0].args.find((a) => a.startsWith('permissions.flipbook.filesystem='));
  const paths = (as) => [...limits().matchAll(new RegExp(`'([^']+)'='${as}'`, 'g'))].map((m) => m[1]);
  beforeEach(withCodex);
  after(() => fs.rmSync(configFile('codex', { home, env: {} }), { force: true }));

  test('it writes only in the workspace folder, off the web, with Flipbook’s tools for this job', () => {
    startLink('codex', place());
    const { args, options } = ran[0];
    assert.ok(canPass(args));
    assert.deepEqual(paths('write'), ['.flipbook']);
    assert.ok(paths('deny').includes('**/.env'));
    assert.ok(args.includes('permissions.flipbook.network.enabled=false'));
    assert.equal(args.includes('-m'), false);
    const tools = args.find((a) => a.startsWith('mcp_servers.flipbook='));
    assert.match(tools, /'flipbook_set_tokens'/);
    assert.doesNotMatch(tools, /flipbook_approve|flipbook_start_round/);
    assert.ok(options.env.FLIPBOOK_JOB);
    assert.ok(!args.join(' ').includes(options.env.FLIPBOOK_JOB));
    assert.match(options.input, /command line only to read and write/);
  });

  test('in a workspace in use, what is the person’s is read only, and rounds made meanwhile too', () => {
    fs.mkdirSync(path.join(S.getRoot(), 'components', 'Mine'), { recursive: true });
    fs.writeFileSync(path.join(S.getRoot(), 'components', 'Mine', 'Mine.tsx'), 'export default () => null;');
    fs.writeFileSync(path.join(S.getRoot(), 'components', 'Mine', 'spec.json'), '{"name":"Mine","status":"approved"}');
    S.changed(S.getRoot(), null);
    startLink('codex', place());
    for (const p of ['components/Mine', 'runs', 'pages']) assert.ok(paths('read').includes(`.flipbook/${p}`), p);
    fs.rmSync(path.join(S.getRoot(), 'components', 'Mine'), { recursive: true, force: true });
  });

  test('its calls move the steps, and its last words are the answer', async () => {
    startLink('codex', place());
    say({ type: 'item.started', item: { type: 'mcp_tool_call', server: 'flipbook', tool: 'flipbook_set_tokens', arguments: {} } });
    assert.equal(linkJob().step, 'tokens');
    say({ type: 'item.completed', item: { type: 'file_change', changes: [{ path: path.join(S.repoRoot(), '.flipbook', 'components', 'A', 'A.demo.tsx') }] } });
    assert.deepEqual([linkJob().step, linkJob().file], ['draw', '.flipbook/components/A/A.demo.tsx']);
    say({ type: 'turn.failed', error: { message: 'That model is not available.' } });
    await finish({ ok: false, timedOut: false });
    assert.deepEqual([linkJob().state, linkJob().said], ['failed', 'That model is not available.']);
  });

  test('the model chosen for a sync is used, apart from the one for comments', async () => {
    const start = () => ({ done: Promise.resolve({ ok: true, timedOut: false }), stop: () => {} });
    await chooseAgent({ job: 'sync', agent: 'codex', model: 'gpt-6.2-sol' }, place({ start }));
    const jobs = await chooseAgent({ job: 'comments', agent: 'claude-code', model: 'opus' }, place({ start }));
    assert.deepEqual([jobs.sync.now, jobs.comments.now], ['codex', 'claude-code']);
    startLink('codex', place());
    assert.equal(ran[0].args[ran[0].args.indexOf('-m') + 1], 'gpt-6.2-sol');
    await chooseAgent({ job: 'sync', agent: 'codex', model: '' }, place({ start }));
    assert.equal(S.readConfig().sync.models.codex, '');
  });

  test('on Windows only with the sandbox that can keep single files, and it says so', () => {
    const at = { platform: 'win32', home, env: { PATH: 'C:\\bin' } };
    assert.equal(codexIsFine(at), false);
    const win = place({ ...at, disk: { isFile: (f) => f === 'C:\\bin\\codex.exe', folders: () => [] } });
    assert.equal('links' in listAgents(win).agents.find((a) => a.id === 'codex'), false);
    assert.throws(() => startLink('codex', win), /elevated sandbox/);
    fs.appendFileSync(configFile('codex', at), '\n[windows]\nsandbox = "elevated"\n');
    assert.equal(codexIsFine(at), true);
    assert.equal(listAgents(win).agents.find((a) => a.id === 'codex').links, true);
    assert.equal(codexIsFine({ ...at, platform: 'darwin' }), true);
  });
});

describe('following a link', () => {
  test('each call says which step it is', () => {
    const at = (file) => ({ file_path: file });
    assert.equal(stepOfCall('Read', at('C:\\app\\src\\App.tsx')), null);
    assert.equal(stepOfCall('Write', at('C:\\app\\.flipbook\\app\\preview.tsx')), 'setup');
    assert.equal(stepOfCall('Edit', at('/app/.flipbook/components/Tabs/Tabs.demo.tsx')), 'draw');
    assert.equal(stepOfCall('mcp__flipbook__flipbook_set_tokens'), 'tokens');
    assert.equal(stepOfCall('mcp__flipbook__flipbook_library', { action: 'add' }), 'setup');
    assert.equal(stepOfCall('mcp__flipbook__flipbook_library', { action: 'status' }), 'draw');
    assert.equal(stepOfCall('mcp__flipbook__flipbook_screenshot'), 'draw');
  });

  test('the file it is on is named from the app’s folder, and never one outside it', () => {
    const at = (name, file) => fileOfCall(name, { file_path: file }, app);
    assert.equal(at('Read', path.join(app, 'src', 'ui', 'Button.tsx')), 'src/ui/Button.tsx');
    assert.equal(at('Read', path.join(TMP, 'other.txt')), '');
    assert.equal(at('Grep', path.join(app, 'a.ts')), '');
    startLink('claude-code', place());
    calls('Read', { file_path: path.join(S.repoRoot(), 'a.tsx') });
    assert.deepEqual([linkJob().file, linkJob().step], ['a.tsx', 'read']);
  });

  test('steps only go forward, over lines that arrive in pieces or are not JSON', () => {
    startLink('claude-code', place());
    assert.equal(linkJob().step, 'read');
    const text = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__flipbook__flipbook_set_tokens', input: {} }] } });
    ran[0].options.onText(`not json\nnull\n${text.slice(0, 30)}`);
    assert.equal(linkJob().step, 'read');
    ran[0].options.onText(`${text.slice(30)}\n`);
    assert.equal(linkJob().step, 'tokens');
    calls('Write', { file_path: '/app/.flipbook/app/answers.json' });
    assert.equal(linkJob().step, 'tokens');
  });

  test('an end with nothing linked is a failure that says what the agent said', async () => {
    startLink('claude-code', place());
    say({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in.\nPlease run /login' });
    await finish({ ok: false, timedOut: false });
    assert.deepEqual([linkJob().state, linkJob().said], ['failed', 'Not logged in. Please run /login']);
    startLink('claude-code', place());
    say({ type: 'result', subtype: 'success', is_error: false, result: '' }, 1);
    await finish(undefined, 1);
    assert.match(linkJob().said, /linked nothing/);
    assert.deepEqual(configs(), []);
  });

  test('no answer and too long each say so', async () => {
    startLink('claude-code', place());
    await finish({ ok: false, timedOut: false });
    assert.match(linkJob().said, /did not start/);
    startLink('claude-code', place());
    await finish({ ok: false, timedOut: true }, 1);
    assert.match(linkJob().said, /40 minutes/);
  });

  test('stopping ends it at once, and its late end changes nothing', async () => {
    startLink('claude-code', place());
    assert.equal(stopLink().state, 'stopped');
    assert.equal(ran[0].stopped, true);
    startLink('claude-code', place());
    await finish({ ok: false, timedOut: false });
    assert.equal(linkJob().state, 'working');
    assert.equal(ran[1].stopped, false);
  });

  test('opening another workspace stops it and hides it', () => {
    startLink('claude-code', place());
    openWorkspace(null);
    assert.equal(ran[0].stopped, true);
    assert.equal(linkJob(), null);
  });
});

test('a real program hears the request, talks back and gets its arguments', async () => {
  const dir = path.join(TMP, 'b & c %PATH%');
  fs.mkdirSync(dir, { recursive: true });
  const script = path.join(dir, 'fake.mjs');
  fs.writeFileSync(script, "let t = '';\nfor await (const c of process.stdin) t += c;\nconsole.log(JSON.stringify({ t, args: process.argv.slice(2) }));\n");
  const args = linkArgs('/a b/link.json');
  const win = process.platform === 'win32';
  const shim = path.join(dir, win ? 'fake.cmd' : 'fake');
  fs.writeFileSync(shim, win ? `@echo off\r\n"${process.execPath}" "%~dp0fake.mjs" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/fake.mjs" "$@"\n`, { mode: 0o755 });
  let heard = '';
  const { done } = startAgent(shim, args, { input: 'line "one"\n& two', onText: (t) => (heard += t) });
  assert.deepEqual(await done, { ok: true, timedOut: false });
  assert.deepEqual(JSON.parse(heard), { t: 'line "one"\n& two', args });
});

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test('the agent ends when Flipbook does', async () => {
  const dir = path.join(TMP, 'ends');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'agent.mjs'), 'console.log(process.pid);\nsetInterval(() => {}, 1000);\n');
  const win = process.platform === 'win32';
  const shim = path.join(dir, 'agent.cmd');
  if (win) fs.writeFileSync(shim, `@echo off\r\n"${process.execPath}" "%~dp0agent.mjs"\r\n`);
  const url = pathToFileURL(path.join(FLIPBOOK_DIR, 'server', 'agents', 'run.js')).href;
  const [file, args] = win ? [shim, []] : [process.execPath, [path.join(dir, 'agent.mjs')]];
  fs.writeFileSync(path.join(dir, 'flipbook.mjs'), `import { startAgent } from ${JSON.stringify(url)};\nstartAgent(${JSON.stringify(file)}, ${JSON.stringify(args)}, { onText: (t) => { process.stdout.write(t, () => process.exit(0)); } });\n`);
  const flipbook = spawn(process.execPath, [path.join(dir, 'flipbook.mjs')], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  flipbook.stdout.on('data', (t) => (out += t));
  await once(flipbook, 'close');
  const pid = Number(out);
  assert.ok(pid > 0);
  for (let i = 0; i < 20 && alive(pid); i++) await wait(50);
  assert.equal(alive(pid), false);
});

test('stopping a real program ends it', async () => {
  const { done, stop } = startAgent(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { onText: () => {} });
  await wait(100);
  stop();
  assert.deepEqual(await done, { ok: false, timedOut: false });
  stop();
});

test('what a design may not import, a started agent may not read', () => {
  for (const name of ['.env', '.env.local', '.envrc', '.npmrc', '.netrc', '.pypirc', '.git-credentials', '.htpasswd', '.dockercfg', 'prod.tfstate', 'prod.tfvars', 'id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519.pub', 'a.pem', 'a.key', 'a.p12', 'a.pfx', 'a.crt', 'a.cer', 'a.keystore', 'a.jks']) {
    assert.ok(isSecret(path.join(app, name), app), name);
    assert.ok(SECRETS.some((p) => path.matchesGlob(name, p.slice(3))), name);
  }
  for (const name of ['env.ts', 'keys.ts', 'id_rsa.ts', 'tfstate.json']) assert.ok(!isSecret(path.join(app, name), app), name);
  for (const folder of ['.git', '.svn', '.hg', '.ssh', '.aws', '.azure', '.gnupg', '.kube', '.docker']) {
    assert.ok(isSecret(path.join(app, folder, 'config'), app), folder);
    assert.ok(claudeKeepsFrom.split(',').includes(`Read(**/${folder}/**)`), folder);
  }
});
