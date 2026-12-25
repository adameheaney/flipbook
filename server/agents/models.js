import * as S from '../store.js';
import { commentable, listAgents } from './index.js';
import { startAgent } from './run.js';

const KEEP_MS = 10 * 60 * 1000;
const LOOK_MS = 15000;
const NAME = /^[\w.:/[\]-]{1,80}$/;

const CLAUDE_MODELS = [{ id: 'sonnet', name: 'Sonnet' }, { id: 'opus', name: 'Opus' }, { id: 'fable', name: 'Fable' }];
const FIRST = { 'claude-code': 'sonnet', codex: 'gpt-6.2-sol' };
const JOBS = { comments: 'comments', sync: 'links' };
const OWN = { id: '', name: 'Its own default' };
const known = new Map();

export function codexModels(catalog) {
  const list = Array.isArray(catalog?.models) ? catalog.models : [];
  return list.filter((m) => m?.visibility === 'list' && NAME.test(m.slug ?? '')).map((m) => ({ id: m.slug, name: String(m.display_name || m.slug).slice(0, 60) }));
}

async function askCodex(file, place) {
  let said = '';
  const { done } = (place.start ?? startAgent)(file, ['debug', 'models'], { platform: place.platform, env: place.env, cwd: place.home, limit: LOOK_MS, onText: (chunk) => (said += chunk) });
  await done;
  try {
    return codexModels(JSON.parse(said));
  } catch {
    return [];
  }
}

async function modelsOf(id, given) {
  if (id === 'claude-code') return CLAUDE_MODELS;
  const { file, place } = commentable(id, given);
  const had = known.get(file);
  if (had && Date.now() - had.at < KEEP_MS) return had.models;
  const models = await askCodex(file, place);
  if (models.length) known.set(file, { at: Date.now(), models });
  return models.length ? models : (had?.models ?? []);
}

const chosen = (job) => S.readConfig()[job] ?? {};
const able = (job, given) => listAgents(given).agents.filter((a) => a[JOBS[job]]);
export const modelFor = (job, id) => chosen(job).models?.[id] ?? (job === 'comments' ? FIRST[id] : '');

export function agentFor(job, given) {
  const agents = able(job, given);
  return agents.find((a) => a.id === chosen(job).agent) ?? agents.sort((a, b) => b.heard - a.heard)[0] ?? null;
}

async function jobAgents(job, given) {
  const agents = await Promise.all(able(job, given).map(async ({ id, name }) => {
    const model = modelFor(job, id);
    const models = [...(job === 'sync' ? [OWN] : []), ...(await modelsOf(id, given).catch(() => []))];
    return { id, name, model, models: models.some((m) => m.id === model) ? models : [{ id: model, name: model }, ...models] };
  }));
  return { now: agentFor(job, given)?.id ?? '', agents };
}

export async function agentJobs(given) {
  const comments = await jobAgents('comments', given);
  return { comments, sync: await jobAgents('sync', given) };
}

export async function chooseAgent({ job, agent, model } = {}, given) {
  if (!Object.hasOwn(JOBS, job)) throw new S.HttpError(400, 'Flipbook starts an agent for comments, asks, picks and a sync only.');
  if (!Object.hasOwn(FIRST, agent)) throw new S.HttpError(400, 'Flipbook cannot start that agent.');
  const own = job === 'sync' && model === '';
  if (model !== undefined && !own && !NAME.test(String(model))) throw new S.HttpError(400, 'That is not the name of a model.');
  const config = S.readConfig();
  S.saveConfig({ ...config, [job]: { agent, models: { ...config[job]?.models, ...(model === undefined ? {} : { [agent]: String(model) }) } } });
  return agentJobs(given);
}

export const forgetModels = () => known.clear();
