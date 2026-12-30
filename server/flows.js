import fs from 'node:fs';
import path from 'node:path';
import * as S from './store.js';
import { flowPath } from './flowPath.js';
import { folderSlug } from './folderSlug.js';
import { SCREEN_SIZES } from './screens.js';

export const FLOW_SIZES = SCREEN_SIZES;
export const MOST_PAGES = 24;
export const MOST_NEXT = 12;
const MOST_KEPT = 40;
const NAME_MAX = 60;
const WHEN_MAX = 40;
const TEXT_MAX = 500;
const PATH_MAX = 200;
const KEY = /^[A-Za-z][\w.-]{0,39}$/;
const STATE = /^[\w-]{1,60}$/;

const oneLine = (text, max) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const isObject = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const flowFile = (id) => path.join(S.getRoot(), S.FLOW_DIR, `${id}.json`);
const asPath = (to) => (typeof to === 'string' && to.startsWith('/') && to.length <= PATH_MAX ? flowPath(to) : null);
export const isKept = (v) => typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= TEXT_MAX);

export const keptOf = (raw) => Object.fromEntries(Object.entries(isObject(raw) ? raw : {}).filter(([key, value]) => KEY.test(key) && isKept(value)).slice(0, MOST_KEPT));

export function sharedPages(raw) {
  if (!Array.isArray(raw) || !raw.length || raw.length > MOST_PAGES) throw new S.HttpError(400, `A shared flow has 1 to ${MOST_PAGES} pages.`);
  return raw.map((one) => {
    const at = asPath(one?.path);
    if (!at) throw new S.HttpError(400, 'Each page needs its address.');
    return { path: at, label: oneLine(one.label, NAME_MAX) || at, state: STATE.test(one.state || '') ? one.state : '', design: Number.isInteger(one.design) ? one.design : -1 };
  });
}

export function checkFlowId(id) {
  if (!S.FLOW_ID.test(id || '')) throw new S.HttpError(400, 'That is not the name of a flow file.');
  return id;
}

function readNext(raw, at, problems) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    problems.push(`${at}: next is a list of { "to", "when" }.`);
    return [];
  }
  const out = [];
  for (const one of raw) {
    const to = asPath(one?.to);
    if (!to) problems.push(`${at}: each next needs "to", an address that starts with "/".`);
    else if (out.length === MOST_NEXT) problems.push(`${at}: at most ${MOST_NEXT} next pages are kept.`);
    else if (!out.some((n) => n.to === to)) out.push({ to, ...(oneLine(one.when, WHEN_MAX) ? { when: oneLine(one.when, WHEN_MAX) } : {}) });
  }
  return out;
}

function readPages(raw, problems) {
  if (!Array.isArray(raw) || !raw.length) {
    problems.push('It needs pages: a list of { "scene", "path" }.');
    return [];
  }
  if (raw.length > MOST_PAGES) problems.push(`A flow holds at most ${MOST_PAGES} pages.`);
  const pages = [];
  raw.slice(0, MOST_PAGES).forEach((one, i) => {
    const at = `Page ${i + 1}`;
    const to = asPath(one?.path);
    if (!S.NAME_RE.test(one?.scene || '')) problems.push(`${at}: scene is the name of a scene, such as "SignIn".`);
    else if (!to) problems.push(`${at}: path is its address and starts with "/", such as "/sign-in".`);
    else if (pages.some((p) => p.path === to)) problems.push(`${at}: another page has the address ${to}.`);
    else {
      const state = STATE.test(one.state || '') ? one.state : '';
      if (one.state && !state) problems.push(`${at}: state is the id of one of the scene's examples or states.`);
      pages.push({ scene: one.scene, path: to, ...(oneLine(one.label, NAME_MAX) ? { label: oneLine(one.label, NAME_MAX) } : {}), ...(state ? { state } : {}), next: readNext(one.next, at, problems) });
    }
  });
  return pages;
}

function readSample(raw, problems) {
  if (raw === undefined) return {};
  if (!isObject(raw)) {
    problems.push('sample is what the pages start out remembering: { "name": "Maya" }.');
    return {};
  }
  const good = Object.entries(raw).filter(([key, value]) => KEY.test(key) && isKept(value));
  if (good.length < Object.keys(raw).length) problems.push(`sample keeps text of at most ${TEXT_MAX} characters, numbers, true and false, under names of letters and digits.`);
  if (good.length > MOST_KEPT) problems.push(`sample keeps at most ${MOST_KEPT} values.`);
  return Object.fromEntries(good.slice(0, MOST_KEPT));
}

export function readFlow(id, raw) {
  const problems = [];
  const name = oneLine(raw?.name, NAME_MAX);
  if (!name) problems.push('It needs a name.');
  const size = FLOW_SIZES.includes(raw?.size) ? raw.size : 'laptop';
  if (raw?.size !== undefined && raw.size !== size) problems.push(`size is ${FLOW_SIZES.map((s) => `"${s}"`).join(', ')}.`);
  return { flow: { id, name: name || id, size, pages: readPages(raw?.pages, problems), sample: readSample(raw?.sample, problems) }, problems };
}

export function listFlows() {
  const out = [];
  for (const id of S.flowIds()) {
    const raw = S.readJson(flowFile(id), null);
    if (!isObject(raw)) continue;
    const { flow, problems } = readFlow(id, raw);
    out.push({ ...flow, ...(problems.length ? { problems } : {}) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function getFlow(id) {
  const flow = listFlows().find((f) => f.id === checkFlowId(id));
  if (!flow) throw new S.HttpError(404, 'That flow is not here any more.');
  return flow;
}

const written = ({ name, size, pages, sample }) => ({ name, size, pages: pages.map(({ next, ...page }) => ({ ...page, ...(next.length ? { next } : {}) })), ...(Object.keys(sample).length ? { sample } : {}) });

function freeId() {
  const taken = S.flowIds();
  for (let n = 1; ; n++) {
    const id = n === 1 ? 'flow' : `flow-${n}`;
    if (!taken.includes(id)) return id;
  }
}

export function saveFlow(raw, id = '') {
  if (id) {
    checkFlowId(id);
    if (!S.flowIds().includes(id)) throw new S.HttpError(404, `There is no flow ${id}. Leave id out to make a new one.`);
    S.refuseUnreadable(`${S.FLOW_DIR}/${id}.json`);
  }
  const before = id ? S.readJson(flowFile(id), {}) : {};
  const { flow, problems } = readFlow(id, { ...before, ...raw });
  if (problems.length) throw new S.HttpError(400, `Nothing was saved. ${problems.join(' ')}`);
  const named = folderSlug(flow.name).normalize('NFKD').replace(/[^a-z0-9-]+/g, '').replace(/^-+/, '').slice(0, 40).replace(/-+$/, '');
  const own = id || named || freeId();
  if (!id && S.flowIds().includes(own)) throw new S.HttpError(409, `There is a flow ${own} already. Give its id to change it, or choose another name.`);
  S.writeJson(flowFile(own), { ...before, sample: undefined, ...written(flow) });
  S.logDecision({ action: id ? 'flow-changed' : 'flow-added', flow: own });
  return { ...flow, id: own };
}

export function deleteFlow(id) {
  const { name } = S.flowIds().includes(checkFlowId(id)) ? readFlow(id, S.readJson(flowFile(id), {})).flow : getFlow(id);
  S.refuseOutside(flowFile(id));
  fs.rmSync(flowFile(id), { force: true });
  S.forget(flowFile(id));
  S.logDecision({ action: 'flow-removed', flow: id });
  return { ok: true, name };
}

export function renameInFlows(name, to) {
  for (const id of S.flowIds()) {
    const raw = S.readJson(flowFile(id), null);
    if (!Array.isArray(raw?.pages) || !raw.pages.some((p) => p?.scene === name)) continue;
    S.writeJson(flowFile(id), { ...raw, pages: raw.pages.map((p) => (p?.scene === name ? { ...p, scene: to } : p)) });
  }
}

export function approvePages(id, picks) {
  const { name, pages } = getFlow(id);
  if (!Array.isArray(picks) || !picks.length) throw new S.HttpError(400, 'Say which options to approve.');
  if (new Set(picks.map((p) => p?.runId)).size !== picks.length) throw new S.HttpError(400, 'Approve one option of each round.');
  for (const pick of picks) {
    const run = S.getRun(S.checkRunId(pick?.runId));
    if (run.kind !== 'page' || !pages.some((p) => p.scene === run.name)) throw new S.HttpError(400, `${run.name} is not a page of ${name}.`);
    if (run.approved) throw new S.HttpError(409, `${run.name} was decided since you opened this, so nothing was approved.`);
    const option = run.variants.find((v) => v.id === pick.variant);
    if (option?.status !== 'ready') throw new S.HttpError(409, `${run.name} is still being drawn, so nothing was approved.`);
    S.approveVariant(run.id, String(pick.variant || ''), isObject(pick.knobs) ? pick.knobs : {});
  }
  return { ok: true, count: picks.length };
}
