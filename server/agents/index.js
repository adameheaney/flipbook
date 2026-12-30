import os from 'node:os';
import * as S from '../store.js';
import { viewOrigin } from '../viewAddress.js';
import { agentCalls, dropAgent } from '../mcp/agentState.js';
import { AGENT_IDS, serverName } from './clients.js';
import { accountOf } from './account.js';
import { diskFor, findAgent, programOf } from './find.js';
import { codexIsFine, isFlipbookEntry, readEntry, safeAddress, sameAddress, sameConnector } from './config.js';
import { hostConnector } from '../host.js';
import { canPass, runAgent } from './run.js';

const NAMES = { 'claude-code': 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' };

const ADD = {
  'claude-code': (name, address) => ['mcp', 'add', '--transport', 'http', '--scope', 'user', name, address],
  codex: (name, address) => ['mcp', 'add', name, '--url', address],
  antigravity: (name, address) => ['mcp', 'add', '--type', 'http', name, address],
};

const pairs = (connector, flag) => Object.entries(connector.env ?? {}).flatMap(([k, v]) => [flag, `${k}=${v}`]);
const program = (connector) => ['--', connector.command, ...connector.args];

const ADD_CONNECTOR = {
  'claude-code': (name, c) => ['mcp', 'add', '--scope', 'user', name, ...pairs(c, '-e'), ...program(c)],
  codex: (name, c) => ['mcp', 'add', name, ...pairs(c, '--env'), ...program(c)],
  antigravity: (name, c) => ['mcp', 'add', ...pairs(c, '-e'), name, ...program(c)],
};

const addTo = (id, place) => (place.connector ? ADD_CONNECTOR[id](place.name, place.connector) : ADD[id](place.name, place.address));

const LINKS = new Set(['claude-code', 'codex']);
const COMMENTS = new Set(['claude-code', 'codex']);

const REMOVE = {
  'claude-code': (name) => ['mcp', 'remove', '--scope', 'user', name],
  codex: (name) => ['mcp', 'remove', name],
  antigravity: (name) => ['mcp', 'remove', name],
};

function placeFrom(given = {}) {
  const platform = given.platform ?? process.platform;
  const place = { platform, env: process.env, home: os.homedir(), disk: diskFor(platform), run: runAgent, ...given };
  const name = serverName(place.env);
  if (!name) throw new S.HttpError(500, 'FLIPBOOK_AGENT_NAME can hold only small letters, digits and hyphens, up to 40, and cannot start with a hyphen. Correct it and restart Flipbook.');
  const connector = given.connector ?? hostConnector();
  if (connector) return { ...place, name, connector };
  const origin = place.origin ?? viewOrigin();
  if (!origin) throw new S.HttpError(503, 'Flipbook is still starting and does not know its address yet. Try again in a moment.');
  return { ...place, name, address: `${origin}/mcp` };
}

function quoted(word, platform) {
  if (/^[\w:\\/.=~-]+$/.test(word) && word !== '--') return word;
  if (platform === 'win32') return /[$`]/.test(word) ? `'${word.replaceAll("'", "''")}'` : `"${word}"`;
  return word === '--' ? word : `'${word.replaceAll("'", "'\\''")}'`;
}

function programText(id, found, platform) {
  if (!found || found.onPath) return programOf(id);
  if (/^[\w:\\/.~-]+$/.test(found.file)) return found.file;
  return platform === 'win32' ? `& '${found.file.replaceAll("'", "''")}'` : `'${found.file.replaceAll("'", "'\\''")}'`;
}

function look(id, place) {
  const found = findAgent(id, place);
  const entry = readEntry(id, place.name, place);
  const here = place.connector ? sameConnector(entry, place.connector, place.platform) : Boolean(entry?.url) && sameAddress(entry.url, place.address);
  const connected = here && !entry.off;
  const known = connected || Boolean(entry && !entry.off && isFlipbookEntry(entry));
  const theirs = Boolean(entry) && !here && !isFlipbookEntry(entry);
  const other = entry?.url && !here ? safeAddress(entry.url) : null;
  const own = programText(id, found, place.platform);
  const { heard, active } = agentCalls()[id];
  const account = found ? accountOf(id, place) : null;
  return {
    found,
    entry,
    here,
    agent: {
      id,
      name: NAMES[id],
      installed: Boolean(found),
      connected,
      ...(account ? { account } : {}),
      ...(connected && found && LINKS.has(id) && (id !== 'codex' || codexIsFine(place)) ? { links: true } : {}),
      ...(known && found && COMMENTS.has(id) ? { comments: true } : {}),
      ...(here && entry.off ? { turnedOff: true } : {}),
      ...(other ? { otherAddress: other } : {}),
      ...(theirs ? { replaces: entry.url ? 'address' : 'program' } : {}),
      heard,
      active,
      command: [own, ...addTo(id, place).map((w) => quoted(w, place.platform))].join(' '),
      removeCommand: [own, ...REMOVE[id](place.name)].join(' '),
    },
  };
}

export function listAgents(given) {
  const place = placeFrom(given);
  const agents = AGENT_IDS.map((id) => look(id, place).agent);
  return { agents: agents.sort((a, b) => Number(b.installed) - Number(a.installed)), ...(place.connector ? { connector: place.connector } : {}) };
}

let last = Promise.resolve();

function inTurn(work) {
  const next = last.then(work);
  last = next.catch(() => {});
  return next;
}

function installed(id, given) {
  if (!AGENT_IDS.includes(id)) throw new S.HttpError(400, 'Flipbook does not know that agent.');
  const place = placeFrom(given);
  const now = look(id, place);
  if (!now.found) throw new S.HttpError(409, `${NAMES[id]} was not found on this computer. Install it, then try again.`);
  return { place, now };
}

function startable(id, given, can) {
  const { place, now } = installed(id, given);
  if (!can.has(id)) throw new S.HttpError(400, `Flipbook cannot start ${NAMES[id]} by itself yet. Copy the request into its chat instead.`);
  if (can === COMMENTS ? !now.agent.comments : !now.agent.connected) throw new S.HttpError(409, `${NAMES[id]} is not connected to this Flipbook. Connect it first.`);
  return { place, name: NAMES[id], file: now.found.file };
}

export const linkable = (id, given) => startable(id, given, LINKS);
export const commentable = (id, given) => startable(id, given, COMMENTS);

async function run(id, place, found, args, command, before = '') {
  const { ok, timedOut } = await place.run(found.file, args, { platform: place.platform, env: place.env, cwd: place.home, quoted: true });
  if (ok) return;
  const what = timedOut ? `${NAMES[id]} did not finish in time.` : `${NAMES[id]} could not make the change.`;
  throw new S.HttpError(502, `${what}${before} Run this in a terminal instead: ${command}`);
}

export const connectAgent = (id, given, { replace = false } = {}) =>
  inTurn(async () => {
    const { place, now } = installed(id, given);
    const { agent, entry, found } = now;
    if (agent.connected) return agent;
    if (agent.replaces && !replace) throw new S.HttpError(409, `${NAMES[id]} already has an entry named "${place.name}" that is not Flipbook's. Connecting would replace it.`);
    if (!canPass(addTo(id, place))) throw new S.HttpError(400, `Flipbook is in a folder whose name has a character it cannot pass to ${NAMES[id]}. Move Flipbook to another folder, then connect again.`);
    if (entry) await run(id, place, found, REMOVE[id](place.name), agent.removeCommand);
    const before = entry ? ` Its earlier "${place.name}" entry was already removed.` : '';
    await run(id, place, found, addTo(id, place), agent.command, before);
    return look(id, place).agent;
  });

export const disconnectAgent = (id, given) =>
  inTurn(async () => {
    const { place, now } = installed(id, given);
    const { agent, entry, here, found } = now;
    if (!entry) return agent;
    if (!here) throw new S.HttpError(409, `The "${place.name}" entry in ${NAMES[id]} is not for this Flipbook, so it was left alone. To remove it anyway, run this in a terminal: ${agent.removeCommand}`);
    await run(id, place, found, REMOVE[id](place.name), agent.removeCommand);
    dropAgent(id);
    return look(id, place).agent;
  });

export async function disconnectAll(connector, given) {
  const failed = [];
  for (const id of AGENT_IDS) {
    const place = placeFrom({ ...given, connector });
    const entry = readEntry(id, place.name, place);
    const own = { ...connector, env: entry?.env };
    if (!sameConnector(entry, own, place.platform)) continue;
    await disconnectAgent(id, { ...given, connector: own }).catch((err) => failed.push(err.message));
  }
  return failed;
}
