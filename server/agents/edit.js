import fs from 'node:fs';
import path from 'node:path';
import * as S from '../store.js';
import { configDir } from '../brand.js';
import { compileWritten, finishAgentVariant } from '../rounds/generate.js';
import { BREAKS, currentFindings } from '../checks/lint.js';
import { EDITORS, agentEnv, eachMessage } from './headless.js';
import { codexIsFine } from './config.js';
import { commentable } from './index.js';
import { startAgent } from './run.js';

let configs = 0;

export const slashed = (file) => file.replaceAll('\\', '/');

export const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

export async function editOnce(job, { id, model, session, input, limit }) {
  const { given } = job;
  const { place, name, file } = commentable(id, given);
  const editor = EDITORS[id];
  const base = S.repoRoot() ?? job.root;
  const config = path.resolve(configDir(), `comment-${process.pid}-${++configs}.json`);
  const seen = { session: '', said: '', over: false, bad: false, trouble: '' };
  fs.mkdirSync(path.dirname(config), { recursive: true });
  fs.writeFileSync(config, '{"mcpServers":{}}\n');
  try {
    const at = { base, folder: slashed(path.relative(base, job.dir)), config, model, session, fine: id !== 'codex' || codexIsFine(place) };
    const { done, stop } = (given.start ?? startAgent)(file, editor.args(at), { platform: place.platform, env: agentEnv(place.env), cwd: editor.cwd(at), limit, input, onText: eachMessage((message) => editor.hear(message, seen)) });
    job.stop = stop;
    if (job.stopped) stop();
    const how = await done;
    if (how.timedOut) return { ...seen, failed: `${name} was still going after ${limit / 60000} minutes, so Flipbook stopped it.` };
    if (!seen.over) return { ...seen, early: true, failed: seen.trouble || `${name} did not start or stopped early. Check that it opens in a terminal, then try again.` };
    if (!how.ok || seen.bad) return { ...seen, early: true, failed: seen.said || seen.trouble || `${name} stopped before it was done.` };
    return seen;
  } finally {
    fs.rmSync(config, { force: true });
  }
}

export const breaksOf = (runId, variant) => currentFindings(S.getRun(runId).variants.find((v) => v.id === variant)?.warnings).filter((w) => BREAKS.has(w.rule)).map((w) => `${w.file}: ${w.text}`);

export async function broken(job, had, given) {
  try {
    finishAgentVariant(job.runId, job.variant, given);
    await compileWritten(job.runId, job.variant);
  } catch (e) {
    return e.message;
  }
  return breaksOf(job.runId, job.variant).filter((text) => !had.includes(text)).join('\n');
}
