import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import * as S from '../store.js';
import { configDir } from '../brand.js';
import { onWorkspaceChange } from '../workspace.js';
import { agentEvents } from '../mcp/agentState.js';
import { canShoot } from '../host.js';
import { librarySummary } from '../mcp/library.js';
import { JOB_ENV, JOB_HEADER, closeJob, openJob } from '../mcp/jobs.js';
import { appReady } from '../app/guide.js';
import { stylesNotLoaded } from '../app/globalStyles.js';
import { libraryNow } from '../app/library.js';
import { isMerge, lockedPaths, lockedPlaces, stillDiffers, whatIsHere } from '../app/merge.js';
import { codexIsFine } from './config.js';
import { linkable } from './index.js';
import { modelFor } from './models.js';
import { EDITORS, agentEnv, claudeKeepsFrom, eachMessage, oneLine } from './headless.js';
import { startAgent } from './run.js';

export const linkEnv = agentEnv;

export const LINK_LIMIT_MS = 40 * 60 * 1000;
const TELL_MS = 800;
const CMD_MOST = 7000;
const ARGS_MOST = 28000;

export const STEPS = ['read', 'setup', 'tokens', 'draw'];
const TOOLS = ['overview', 'guide', 'library', 'find_component', 'read', 'set_tokens'];
const toolsNow = () => (canShoot() ? [...TOOLS, 'screenshot'] : TOOLS);

const CANNOT = 'You have no command line and no browser.';
const CODEX_CAN = 'Use the command line only to read and write files: it has no network, and what it may not write is refused. You have no browser.';
const wordsFor = (id, request) => (id === 'codex' ? request.replace(CANNOT, CODEX_CAN) : request);

export const LINK_REQUEST = `Use Flipbook: link this app. Flipbook started you for this one job. The person watches your progress in Flipbook, not in a chat, and nobody can answer a question, so decide yourself.
Read flipbook_guide topic "app", then work in this order:
1. Write app/preview.tsx in the workspace folder, and what it needs.
2. Call flipbook_library with action "add" and no ids. It lists the app's components. Pick the building blocks, usually 10 to 40: generic parts you would design a new screen with, never a page, a part of one, a dialog for one job or a one-off variant. Read a file when you are unsure. Call it again with your picks in ids, before you do anything else, so that they show early.
3. Give the app's colors, type and spacing to the workspace's tokens with flipbook_set_tokens (topic "roles").
4. Add the app shell with flipbook_library: the app's frame when it takes its screen as children. When it does not, write the shell in shells/<Name>/ from the app's real parts, then have it accepted.
5. For each component you picked, write in its spec.json and demo a real description, examples with values taken from how the app uses it, and the surroundings its styles need.
6. Call flipbook_library with action "status" and fix what does not draw, what several share first, until all draw and madeUp is gone. What cannot run in Flipbook may stay.
7. If you have flipbook_screenshot, look at each component and the app shell with it, and fix what looks unstyled, cut off, empty or invisible.
Write only in the workspace folder. ${CANNOT} Start no round, approve nothing and add no rules.
End with one plain sentence for the person, under 30 words: anything that is not linked or does not look right yet, or that everything draws.`;

const some = (list, most = 60) => (list.length > most ? [...list.slice(0, most), `and ${list.length - most} more`] : list).join(', ');

const missingStyles = () => stylesNotLoaded({ app: S.repoRoot(), root: S.getRoot(), scan: libraryNow()?.scan });

export function syncRequest(here, ready = appReady(), sheets = missingStyles()) {
  const shells = [...here.items].filter((i) => i.startsWith('shell/')).map((i) => i.slice(6));
  return `${LINK_REQUEST}

This workspace is already in use, so this is a sync: add what the app has and Flipbook lacks, and leave what is there. Where this differs from the steps above, it wins.
- ${ready ? 'app/ is set up. Read it and change only what no longer fits the app.' : 'app/ is not set up yet, so step 1 is still to do.'}${ready && sheets.length ? ` app/preview.tsx loads none of the global stylesheets that the app's entry file imports (${some(sheets, 10)}). Import them there first, unless the components need none of them.` : ''}
- Step 2: link the building blocks that are missing. One marked "left out" was turned down: leave it out. One whose name a design here already has stays out too, under any name.
- Step 3: send the app's value for every role the app has, also for tokens that are here, with the app's variable in "from" and the dark values in the same patch. Flipbook adds the missing ones, keeps the values that are here, and lists where the two differ for the person to decide. Never send the whole file.
- Step 4: ${shells.length ? `skip it. The app shell is here: ${some(shells)}.` : 'add it, there is none yet.'}
- Steps 5 to 7: only for the components you link now, and the older ones that status names and you may edit.
${here.locked.length ? `- These designs belong to the person and cannot be edited: ${some(here.locked.map((l) => l.name))}. If one no longer draws, name it at the end.
` : ''}- Delete nothing. One that is gone from the app stays, and Flipbook tells the person.`;
}

export const linkArgs = (config, settings = '', model = '') => [
  '-p',
  '--output-format', 'stream-json',
  '--verbose',
  '--restricted',
  '--strict-mcp-config',
  '--mcp-config', config,
  ...(settings ? ['--settings', settings] : []),
  '--tools', 'Read,Glob,Grep,Edit,Write',
  '--permission-mode', 'dontAsk',
  '--allowedTools', ['Read', 'Glob', 'Grep', 'Edit(.flipbook/**)', 'Write(.flipbook/**)', ...toolsNow().map((t) => `mcp__flipbook__flipbook_${t}`)].join(','),
  '--disallowedTools', claudeKeepsFrom,
  ...(model ? ['--model', model] : []),
];

export function codexLinkArgs({ repo, place, keeps, model }) {
  const at = place.connector ? { command: place.connector.command, args: place.connector.args, env: place.connector.env } : { url: place.address };
  const tools = { ...at, header: JOB_HEADER, variable: JOB_ENV, tools: toolsNow().map((t) => `flipbook_${t}`) };
  return EDITORS.codex.args({ base: repo, folder: '.flipbook', keeps, fine: true, tools, model });
}

const inside = (file) => String(file || '').replaceAll('\\', '/').split('/.flipbook/')[1] ?? '';

export function stepOfCall(name, input = {}) {
  if (name === 'Edit' || name === 'Write') return /^(?:components|shells|pages)\//.test(inside(input.file_path)) ? 'draw' : 'setup';
  if (name === 'mcp__flipbook__flipbook_set_tokens') return 'tokens';
  if (name === 'mcp__flipbook__flipbook_screenshot') return 'draw';
  if (name === 'mcp__flipbook__flipbook_library') return input.action === 'status' ? 'draw' : 'setup';
  return null;
}

export function fileOfCall(name, input = {}, repo) {
  if (!['Read', 'Edit', 'Write'].includes(name) || typeof input.file_path !== 'string') return '';
  const rel = path.relative(repo, path.resolve(repo, input.file_path));
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.replaceAll('\\', '/') : '';
}

let job = null;

const tell = () => agentEvents()?.broadcast({ agent: { link: true } });

export function linkJob() {
  if (!job || job.root !== S.getRoot()) return null;
  const { agent, name, state, step, file, said, startedAt, here } = job;
  return { agent, name, state, step, file, said, startedAt, sync: { ...broughtBy(here), sameName: [...here.sameName.values()], differs: stillDiffers(here) } };
}

export const linkedOver = () => (job?.merge && job.root === S.getRoot() ? job.here : null);

const broughtBy = (here) => {
  const fresh = S.listArtifacts().filter((a) => a.spec.status === 'approved' && !here.items.has(`${a.kind}/${a.name}`));
  const named = (kind) => fresh.filter((a) => a.kind === kind && (kind === 'shell' || a.spec.link)).map((a) => a.name);
  return { components: named('component'), shells: named('shell'), tokens: S.getTokens().flat.filter((t) => !here.tokens.has(t.path)).length };
};

function end(mine, state, said = '') {
  if (mine.state !== 'working') return;
  Object.assign(mine, { state, said: oneLine(said) });
  closeJob(mine.key);
  for (const file of [mine.config, mine.settings]) if (file) fs.rmSync(file, { force: true });
  tell();
}

function hear(mine, message) {
  if (mine.state !== 'working') return;
  const editor = EDITORS[mine.agent];
  editor.hear(message, mine.seen);
  for (const part of editor.calls(message)) {
    const step = stepOfCall(part.name, part.input);
    const file = fileOfCall(part.name, part.input, mine.repo);
    const on = Boolean(step) && STEPS.indexOf(step) > STEPS.indexOf(mine.step);
    if (on) mine.step = step;
    if (file) mine.file = file;
    if (on || (file && Date.now() - mine.toldAt >= TELL_MS)) {
      mine.toldAt = Date.now();
      tell();
    }
  }
}

function finish(mine, { ok, timedOut }) {
  if (timedOut) return end(mine, 'failed', `${mine.name} was still going after ${LINK_LIMIT_MS / 60000} minutes, so Flipbook stopped it.`);
  if (!mine.seen.over) return end(mine, 'failed', mine.seen.trouble || `${mine.name} did not start or stopped early. Bring it up to date, check that it opens in a terminal, then try again.`);
  if (!ok || mine.seen.bad) return end(mine, 'failed', mine.seen.said || `${mine.name} stopped before it was done.`);
  if (!librarySummary()?.shown) return end(mine, 'failed', mine.seen.said || `${mine.name} finished, but linked nothing.`);
  end(mine, 'done', mine.seen.said);
}

export function startLink(id, given = {}) {
  const repo = S.repoRoot();
  if (!repo) throw new S.HttpError(400, 'Open your app’s folder first.');
  if (job?.state === 'working') return linkJob();
  const { place, name, file } = linkable(id, given);
  if (/\.(?:cmd|bat)$/i.test(file) && /^[\\/]{2}/.test(repo)) throw new S.HttpError(400, `Flipbook cannot start ${name} in a folder on the network. Copy the request into its chat instead.`);
  if (id === 'codex' && !codexIsFine(place)) throw new S.HttpError(409, 'On Windows, Codex can leave your designs alone only in its elevated sandbox. Turn that on in Codex, or copy the request into its chat instead.');
  const here = whatIsHere();
  const merge = isMerge(here);
  const key = randomUUID();
  const model = modelFor('sync', id);
  const codex = id === 'codex';
  const config = codex ? '' : path.resolve(configDir(), `link-${process.pid}.json`);
  const settings = merge && !codex ? path.resolve(configDir(), `link-${process.pid}-keep.json`) : '';
  const args = codex ? codexLinkArgs({ repo, place, keeps: merge ? lockedPlaces(here).map((p) => `.flipbook/${p}`) : [], model }) : linkArgs(config, settings, model);
  if (args.join(' ').length > (/\.(?:cmd|bat)$/i.test(file) ? CMD_MOST : ARGS_MOST)) throw new S.HttpError(400, `This workspace has more designs of your own than Flipbook can tell ${name} to leave alone. Choose Claude Code for syncing in Settings, or copy the request.`);
  if (config) {
    fs.mkdirSync(path.dirname(config), { recursive: true });
    const flipbook = place.connector ? { type: 'stdio', ...place.connector, env: { ...place.connector.env, [JOB_ENV]: key } } : { type: 'http', url: place.address, headers: { [JOB_HEADER]: key } };
    fs.writeFileSync(config, `${JSON.stringify({ mcpServers: { flipbook } })}\n`);
  }
  if (settings) fs.writeFileSync(settings, `${JSON.stringify({ permissions: { deny: lockedPaths(here).map((p) => `Edit(.flipbook/${p})`) } })}\n`);
  const mine = { agent: id, name, repo, root: S.getRoot(), key, here, merge, config, settings, state: 'working', step: 'read', file: '', toldAt: 0, said: '', startedAt: Date.now(), seen: { said: '', over: false, bad: false, trouble: '' }, stop: () => {} };
  job = mine;
  openJob(key, merge ? here : {});
  const begin = given.start ?? startAgent;
  const { done, stop } = begin(file, args, { platform: place.platform, env: { ...linkEnv(place.env), ...(codex ? { [JOB_ENV]: key } : {}) }, cwd: repo, limit: LINK_LIMIT_MS, input: wordsFor(id, merge ? syncRequest(here) : LINK_REQUEST), onText: eachMessage((message) => hear(mine, message)) });
  mine.stop = stop;
  done.then((how) => finish(mine, how));
  tell();
  return linkJob();
}

export function stopLink() {
  const mine = job;
  if (mine?.state === 'working') {
    end(mine, 'stopped');
    mine.stop();
  }
  return linkJob();
}

export function forgetLink() {
  stopLink();
  job = null;
}

onWorkspaceChange(() => stopLink());
