import fs from 'node:fs';
import path from 'node:path';
import { configDir } from '../brand.js';
import { AGENT_IDS, agentOfClient, agentOfMark, serverName } from '../agents/clients.js';
import { ITEM_KINDS } from '../kinds.js';
import { FLOW_ID } from '../store/names.js';
import { cleanKnobValues } from '../rounds/knobCarry.js';

let events = null;
let selection = { open: null, picks: [], tuned: [], at: 0 };
let reports = 0;

const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const RUN_ID = /^[a-z0-9-]{1,40}$/;

export function setAgentEvents(e) {
  events = e;
}

export const appTabs = () => events?.count() ?? 0;

let checker = null;

export function setChecker(c) {
  checker = c;
}

export const checkerReady = () => checker?.ready() ?? false;

export const canDraw = checkerReady;

export const checkSoon = () => checker?.soon?.();

export const hungDesigns = () => checker?.hung?.() ?? [];


export const heardChecker = ({ id, busy, doing } = {}) => checker?.heard({ id: String(id || ''), busy, doing }) ?? { othersInView: true };

let checkedAt = Date.now();

export function noteChecked(at = Date.now()) {
  checkedAt = at;
}

export const lastCheckAt = () => checkedAt;

function openInApp(open) {
  events?.broadcast({ agent: { open } });
  return appTabs();
}

export function announceInApp(started) {
  events?.broadcast({ agent: { started } });
  return appTabs();
}

export async function openInAppConfirmed(open, isThere, { ms = 3000, step = 100 } = {}) {
  const asked = reports;
  const tabs = openInApp(open);
  if (!tabs) return { tabs, shown: false };
  for (let waited = 0; waited <= ms; waited += step) {
    if (reports > asked && isThere(selection.open)) return { tabs, shown: true };
    await new Promise((resolve) => setTimeout(resolve, step));
  }
  return { tabs, shown: false };
}

function cleanOpen(open) {
  if (!open || typeof open !== 'object') return null;
  if (ITEM_KINDS.includes(open.kind) && typeof open.name === 'string' && open.name) {
    return {
      kind: open.kind,
      name: text(open.name, 80),
      ...(/^[0-9]{14}-[a-z0-9]{4}$/.test(String(open.round || '')) ? { round: open.round } : {}),
      ...(/^[1-6]?[a-h]$/.test(String(open.variant || '')) ? { variant: open.variant } : {}),
    };
  }
  if (FLOW_ID.test(String(open.flow || ''))) return { flow: open.flow };
  return open.screen ? { screen: text(open.screen, 40), ...(/^[0-9]{14}-[a-z0-9]{4}$/.test(String(open.round || '')) ? { round: open.round } : {}) } : null;
}

const PICK_VARIANT = /^(?:[1-6]?[a-h]|v\d+)$/;
const validPick = (p) => p && RUN_ID.test(String(p.runId || '')) && PICK_VARIANT.test(String(p.variant || ''));

export function setSelection(body = {}) {
  const picks = (Array.isArray(body.picks) ? body.picks : [])
    .filter(validPick)
    .slice(0, 12)
    .map((p) => {
      const knobs = cleanKnobValues(p.knobs);
      return { runId: p.runId, variant: p.variant, note: text(p.note, 2000), ...(knobs ? { knobs } : {}) };
    });
  const tuned = (Array.isArray(body.tuned) ? body.tuned : [])
    .filter(validPick)
    .map((t) => ({ runId: t.runId, variant: t.variant, knobs: cleanKnobValues(t.knobs) }))
    .filter((t) => t.knobs)
    .slice(0, 12);
  reports++;
  selection = { open: cleanOpen(body.open), picks, tuned, at: Date.now() };
}

export const getSelection = () => selection;

const OTHER = 'other';
const spoke = new Map();
const dropped = new Set();
let told = 0;

export const CONNECTED_MS = 5 * 60 * 1000;
const RETELL_MS = 60000;
const MOST_SESSIONS = 200;
const sessionAgents = new Map();
let calls = null;

const callsFile = () => path.join(configDir(), 'agents.json');

function readCalls() {
  try {
    const all = JSON.parse(fs.readFileSync(callsFile(), 'utf8'));
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
}

function knownCalls() {
  if (calls) return calls;
  const name = serverName();
  const all = name ? readCalls() : {};
  const kept = name && Object.hasOwn(all, name) ? all[name] : null;
  calls = Object.fromEntries(
    AGENT_IDS.map((id) => {
      const heard = Number.isFinite(kept?.[id]) && kept[id] > 0 && kept[id] <= Date.now() ? kept[id] : 0;
      return [id, { heard, told: 0, saved: heard }];
    }),
  );
  return calls;
}

function saveCalls() {
  const name = serverName();
  if (!name) return;
  const file = callsFile();
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const mine = Object.fromEntries(Object.entries(knownCalls()).filter(([, c]) => c.heard).map(([id, c]) => [id, c.heard]));
    fs.writeFileSync(tmp, `${JSON.stringify({ ...readCalls(), [name]: mine }, null, 2)}\n`);
    fs.renameSync(tmp, file);
  } catch {
    fs.rmSync(tmp, { force: true });
  }
}

function noteCallOf(id, now) {
  if (!id) return false;
  const call = knownCalls()[id];
  call.heard = now;
  if (!call.saved || now - call.saved >= RETELL_MS) {
    call.saved = now;
    saveCalls();
  }
  return !call.told || now - call.told > RETELL_MS;
}

const agentOfSession = (session) => sessionAgents.get(session) ?? agentOfMark(session);

function keepSession(session, id) {
  sessionAgents.delete(session);
  if (!id) return;
  sessionAgents.set(session, id);
  if (sessionAgents.size > MOST_SESSIONS) sessionAgents.delete(sessionAgents.keys().next().value);
}

export const agentCalls = (now = Date.now()) =>
  Object.fromEntries(Object.entries(knownCalls()).map(([id, { heard }]) => [id, { heard, active: Boolean(heard) && now - heard <= CONNECTED_MS }]));

function tellStatus(now) {
  told = now;
  for (const call of Object.values(knownCalls())) if (call.heard) call.told = now;
  events?.broadcast({ agent: { status: { ...getAgentStatus(), agents: agentCalls() } } });
}

export function noteAgentHello(clientInfo, session = null, now = Date.now()) {
  const name = text(clientInfo?.title, 60) || text(clientInfo?.name, 60);
  const id = agentOfClient(clientInfo) ?? (name ? null : agentOfSession(session));
  const by = id ?? OTHER;
  dropped.delete(by);
  spoke.set(by, { client: name ? { name, version: text(clientInfo?.version, 30) } : (spoke.get(by)?.client ?? null), heard: now });
  if (session) keepSession(session, id);
  noteCallOf(id, now);
  tellStatus(now);
}

export function noteAgentCall(now = Date.now(), session = null) {
  const id = session ? agentOfSession(session) : null;
  const by = id ?? OTHER;
  const tell = !spoke.size || now - told > RETELL_MS;
  if (!dropped.has(by)) spoke.set(by, { client: spoke.get(by)?.client ?? null, heard: now });
  if (noteCallOf(id, now) || tell) tellStatus(now);
}

export function dropAgent(id) {
  dropped.add(id);
  spoke.delete(id);
}

export const agentEvents = () => events;

export function getAgentStatus(now = Date.now()) {
  const latest = [...spoke.values()].sort((a, b) => b.heard - a.heard);
  const heard = latest[0]?.heard ?? 0;
  return { client: latest.find((s) => s.client)?.client ?? null, heard, connected: Boolean(heard) && now - heard <= CONNECTED_MS, reached: [...spoke.keys()] };
}

export function resetAgentStatus() {
  spoke.clear();
  dropped.clear();
  told = 0;
  calls = null;
  sessionAgents.clear();
}
