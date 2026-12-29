import { missedChecks } from '../liveTopics.ts';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useRuns } from './runs';
import { checksBody, onlyWith, pendingChecks, type CheckJob, type Checked } from './renderMath';
import type { Kind, Project, ShowcaseEntry } from '../types';
import { callDesigns, designsAnswer, heardDesignsAt } from '../designs/client';
import type { ProbeTarget } from './probeFrame';
import { KINDS } from '../kinds.ts';
import { BUSY_WAIT_MS, CHECK_POOL, CHECK_TRIES, checkWasBroken, couldNotCheck, idleFirst, limitFor, makeChecks, neverDrew, retryDelay, triesFor, waitWhile, withinLimit } from './checkHealth';
import { approvedJobs, askIn, checksQuickly, isOpen, mayRecheck, nextUp, recheckKeys, takeJob, type ApprovedJob, type DueItem } from './recheck';
import { makeClock, TICK_MS, type TabState } from './tabClock';
import { makeGate } from './tabGate';
import { checkBody, looksFor, pendingTokenChecks, resultsOf, themesFor, type DrawKeys, type Look, type Reading, type Theme, type TokenJob } from '../tokenShowcase';

const probes = {
  all: (target: ProbeTarget, signal?: AbortSignal) => callDesigns<Checked>('probeAll', [target], signal),
  sample: (signal?: AbortSignal) => callDesigns<boolean>('probeSample', [], signal),
  showcase: (entry: ShowcaseEntry, version: string, looks: Look[], signal?: AbortSignal) => callDesigns<Reading[] | null>('probeShowcase', [entry, version, looks], signal),
};

export const CHECKS_CHANGED = 'studio:checks';

export const idle = (quick = false) =>
  new Promise<void>((resolve) => {
    const w = window as unknown as { requestIdleCallback?: (fn: () => void, opts: { timeout: number }) => void };
    if (w.requestIdleCallback) w.requestIdleCallback(() => resolve(), { timeout: quick ? 1000 : 2500 });
    else setTimeout(resolve, quick ? 100 : 300);
  });

const taken = new Set<string>();
const tries = new Map<string, number>();
let stillWanted = new Set<string>();

function tryAgain(job: CheckJob): boolean {
  const n = (tries.get(job.key) || 0) + 1;
  tries.set(job.key, n);
  if (n >= triesFor(job.imported)) return false;
  if (!job.imported) taken.delete(job.key);
  setTimeout(() => {
    if (job.imported) taken.delete(job.key);
    if (stillWanted.has(job.key)) pool.add(job);
  }, retryDelay(n));
  return true;
}
let showing = false;
let rechecking = false;
let rechecksOn = 0;
export const pause = () => new Promise((r) => setTimeout(r, 500));
const quickPause = () => new Promise((r) => setTimeout(r, 100));
const working = () => pool.designBusy();

let waitingOnMeasure = 0;
async function afterMeasuring(busy: () => boolean) {
  waitingOnMeasure++;
  try {
    while (busy()) await pause();
  } finally {
    waitingOnMeasure--;
  }
}
let ctx = { tokens: '' };

const TELL_URL = 'agent/checker';
const CHECKER_TELLS_MS = 4_000;
const TELL_LIMIT_MS = 5_000;
const SAMPLE_LIMIT_MS = 6_000;
const clock = makeClock({ now: () => Date.now(), hidden: () => document.hidden });
const doing = new Set<string>();
let skipped = new Set<string>();
let elsewhere = new Set<string>();
const setAside = new Map<string, { at: string; kind: 'variant' | 'showcase' | 'approved'; again: () => void; drop?: () => void }>();
let askedAgainAt = 0;
let showAfter = 0;
const ASK_AGAIN_MS = 2_000;
let told: { state: TabState | ''; at: number; busy?: boolean } = { state: '', at: 0 };
let checkerId = 'none';
let yielding = false;
let openNow = '';
let dueAskedAt = 0;
let nothingNew = false;

export function runAsChecker(id: string) {
  checkerId = id;
}

const occupied = () => pool.running() > 0 || showWorking || rechecking;
const busyChecking = () => occupied() || (!yielding && (pool.busy() || showQueue.length > 0 || recheckQueue.length > 0 || gate.waiting() > 0));

const DESIGNS_SILENT_MS = 15_000;
const designsHang = () => heardDesignsAt() > 0 && Date.now() - heardDesignsAt() > DESIGNS_SILENT_MS;

async function tellServer(): Promise<boolean> {
  if (designsHang()) return false;
  const state = gate.state();
  const busy = busyChecking();
  told = { state, at: Date.now(), busy };
  try {
    const answer = await withinLimit(() => api<{ othersInView?: boolean; due?: boolean; skip?: string[]; elsewhere?: string[]; open?: string }>('POST', TELL_URL, { id: checkerId, busy, doing: [...doing] }), TELL_LIMIT_MS);
    skipped = new Set(answer.skip ?? []);
    elsewhere = new Set(answer.elsewhere ?? []);
    openNow = answer.open ?? '';
    bringBack();
    const yielded = yielding;
    yielding = answer.othersInView === true;
    if (yielded && !yielding) setTimeout(() => resume(false), 0);
    if (missedChecks({ due: answer.due === true, queued: recheckQueue.length, working: recheckWorking, askedAt: dueAskedAt, nothingNew, now: Date.now() })) window.dispatchEvent(new Event(CHECKS_CHANGED));
    return answer.othersInView === true;
  } catch {
    return false;
  }
}

const gate = makeGate<CheckJob>({
  state: clock.state,
  hidden: () => document.hidden,
  othersInView: tellServer,
  drawSample: () => withinLimit((signal) => probes.sample(signal), SAMPLE_LIMIT_MS),
  later: (fn, ms) => void setTimeout(fn, ms),
  onFree: () => resume(false),
});

async function mayRun(key: string) {
  if (await tellServer()) return false;
  return gate.mayRun(key);
}

function resume(others: boolean) {
  for (const job of gate.take(others)) pool.add(job);
  showWork();
  recheckWork();
}

function hold(job: CheckJob) {
  tries.delete(job.key);
  taken.delete(job.key);
  gate.hold(job);
}

function bringBack() {
  const now = Date.now();
  if (now - askedAgainAt < ASK_AGAIN_MS) return;
  askedAgainAt = now;
  for (const [key, { at, again }] of [...setAside]) {
    if (skipped.has(at) || doing.has(at)) continue;
    setAside.delete(key);
    again();
  }
}

function leaveFor(job: CheckJob, at: string) {
  taken.delete(job.key);
  setAside.set(job.key, { at, kind: 'variant', again: () => pool.add(job) });
}

async function beat() {
  const before = told.state;
  const state = gate.state();
  if (state === 'view' && !yielding && (gate.waiting() || (showQueue.length && !showWorking) || (recheckQueue.length && !recheckWorking))) resume(false);
  if (state === before && Date.now() - told.at < CHECKER_TELLS_MS && told.busy === busyChecking()) return;
  if (state === 'view' && before && before !== 'view') gate.free();
  const others = await tellServer();
  if (state === 'slow') resume(others);
}

async function check(job: CheckJob) {
  if (taken.has(job.key)) return;
  taken.add(job.key);
  if (!job.imported) {
    await idle();
    await waitWhile(() => showing || rechecking, quickPause);
  } else {
    if (idleFirst(pool.waiting(), pool.running())) await idle(true);
    await waitWhile(() => showing || rechecking, quickPause, BUSY_WAIT_MS);
  }
  const at = `${job.runId}/${job.variant}`;
  doing.add(at);
  try {
    if (!(await mayRun(job.key))) return hold(job);
    if (elsewhere.has(at) || skipped.has(at)) return leaveFor(job, at);
    await draw(job);
  } finally {
    doing.delete(at);
  }
}

async function draw(job: CheckJob) {
  gate.started(job.key);
  let found: Checked | null = null;
  const watch = clock.watch();
  try {
    found = await withinLimit((signal) => probes.all({ dir: `runs/${job.runId}/${job.variant}`, name: job.name, version: `${ctx.tokens}-check-${job.key}`, ...(job.imported ? { quick: true } : {}) }, signal), limitFor(job.kind, job.imported, gate.state() !== 'view'));
  } catch {
    await designsAnswer();
  } finally {
    watch.end();
  }
  if (found && watch.hidden() && (checkWasBroken(found.findings) || found.findings.some((f) => f.rule === 'blank'))) {
    gate.leave(job.key);
    return hold(job);
  }
  if (!found || neverDrew(found.findings)) {
    if ((await gate.fault(job.key, job.name, watch)) === 'tab') return hold(job);
    if (!found) {
      if (tryAgain(job)) return;
      found = { findings: [couldNotCheck(triesFor(job.imported))], shape: [] };
    }
  } else if (checkWasBroken(found.findings)) {
    if (tryAgain(job)) return;
    if (job.imported) found = { ...found, findings: [couldNotCheck(triesFor(job.imported))] };
  } else gate.drew();
  try {
    await withinLimit(() => api('POST', 'checks', checksBody(job, found)));
  } catch {
    if (!tryAgain(job)) taken.delete(job.key);
  }
}

const pool = makeChecks<CheckJob>(CHECK_POOL, check);

const shown = new Set<string>();
const showTries = new Map<string, number>();
let showQueue: TokenJob[] = [];
let showWanted = new Set<string>();
const tokenKeysOf = (jobs: TokenJob[]) => new Set(jobs.flatMap((j) => j.variants.map((v) => v.key)));
const wantedStill = (job: TokenJob) => job.variants.some((v) => showWanted.has(v.key));
let showCtx = { tokens: '', dark: false };
let showWorking = false;

function showAgain(job: TokenJob): boolean {
  const n = (showTries.get(job.key) || 0) + 1;
  showTries.set(job.key, n);
  if (n >= CHECK_TRIES) return false;
  setTimeout(() => {
    job.variants.forEach((v) => shown.delete(v.key));
    if (!wantedStill(job)) return;
    showQueue.push(job);
    showWork();
  }, retryDelay(n));
  return true;
}

async function drawShowcase(job: TokenJob, themes: Theme[]): Promise<{ readings: (Reading[] | null)[]; broken: boolean }> {
  const looks = looksFor(job, themes);
  const readings: (Reading[] | null)[] = [];
  for (const [i, entry] of job.showcase.entries()) {
    await idle();
    await afterMeasuring(() => working() || rechecking);
    showing = true;
    try {
      readings.push(await withinLimit((signal) => probes.showcase(entry, job.versions[i], looks, signal)));
    } finally {
      showing = false;
    }
  }
  const broke = (list: Reading[] | null) => !list || checkWasBroken((list || []).flatMap((r) => r.findings).filter((f) => f.rule === 'render-error').map((f) => ({ rule: 'render-error' as const, text: f.text })));
  const broken = readings.some(broke);
  return { readings: broken ? readings.map((r) => (broke(r) ? null : r)) : readings, broken };
}

async function showWork() {
  if (showWorking || Date.now() < showAfter) return;
  showWorking = true;
  const aside: TokenJob[] = [];
  try {
    while (showQueue.length) {
      const job = showQueue.shift()!;
      const variants = job.variants.filter((v) => !shown.has(v.key));
      if (!variants.length) continue;
      variants.forEach((v) => shown.add(v.key));
      const todo = { ...job, variants };
      const putBack = () => {
        variants.forEach((v) => shown.delete(v.key));
        aside.push(job);
      };
      const ats = variants.map((v) => `${job.runId}/${v.id}`);
      const done = () => ats.forEach((at) => doing.delete(at));
      ats.forEach((at) => doing.add(at));
      const may = await mayRun(job.key);
      const beside = ats.some((at) => elsewhere.has(at));
      if (!may || beside || ats.some((at) => skipped.has(at))) {
        done();
        if (!may || beside) putBack();
        else {
          const drop = () => variants.forEach((v) => shown.delete(v.key));
          setAside.set(job.key, {
            at: ats.find((at) => skipped.has(at))!,
            kind: 'showcase',
            drop,
            again: () => {
              drop();
              if (!showQueue.some((j) => j.key === job.key)) showQueue.push(job);
              void showWork();
            },
          });
        }
        if (beside) showAfter = Date.now() + ASK_AGAIN_MS;
        continue;
      }
      try {
        const watch = clock.watch();
        const themes = themesFor(showCtx.dark, variants);
        let drawn: { readings: (Reading[] | null)[]; broken: boolean } | null = null;
        try {
          drawn = await drawShowcase(todo, themes);
        } catch {
          await designsAnswer();
        } finally {
          watch.end();
        }
        if (!drawn || drawn.broken) {
          if ((await gate.fault(job.key, job.key, watch)) === 'tab') {
            putBack();
            continue;
          }
        } else gate.drew();
        if (!drawn) {
          if (showAgain(todo)) continue;
          drawn = { readings: todo.showcase.map(() => null), broken: true };
        }
        if (drawn.broken && showAgain(todo)) continue;
        for (const result of resultsOf(todo, themes, drawn.readings)) {
          try {
            await withinLimit(() => api('POST', `token-rounds/${todo.runId}/checks`, checkBody(todo, result)));
          } catch {
          }
        }
      } finally {
        done();
      }
    }
  } finally {
    showQueue.push(...aside.filter((job) => wantedStill(job) && !showQueue.some((j) => j.key === job.key)));
    showWorking = false;
  }
}

export function queueTokenChecks(runs: Parameters<typeof pendingTokenChecks>[0], keys: DrawKeys, dark: boolean) {
  showCtx = { tokens: keys.tokens, dark };
  for (const [key, { drop }] of [...setAside]) {
    if (!drop) continue;
    setAside.delete(key);
    drop();
  }
  showWanted = tokenKeysOf(pendingTokenChecks(runs, new Set(), keys));
  showQueue = pendingTokenChecks(runs, shown, keys);
  if (!showQueue.length) return;
  showWork();
}

const visible = () => document.visibilityState === 'visible' && gate.state() === 'view' && !yielding;
const quiet = (first = false) => mayRecheck({ visible: visible(), idle: true, waiting: pool.waiting(), running: pool.running(), designBusy: pool.designBusy(), showing, showcase: showWorking, first });

const rechecked = recheckKeys();
const recheckTries = new Map<string, number>();
let recheckQueue: ApprovedJob[] = [];
let recheckWorking = false;

function recheckAgain(job: ApprovedJob): boolean {
  const n = (recheckTries.get(job.key) || 0) + 1;
  recheckTries.set(job.key, n);
  if (n >= CHECK_TRIES) return false;
  rechecked.release(job.key);
  setTimeout(() => {
    if (!recheckQueue.some((j) => j.key === job.key)) recheckQueue.push(job);
    recheckWork();
  }, retryDelay(n));
  return true;
}

async function recheck(job: ApprovedJob) {
  if (rechecked.has(job.key)) return;
  rechecked.start(job.key);
  const at = `${job.kind}/${job.name}`;
  doing.add(at);
  try {
    await tellServer();
    if (elsewhere.has(at)) return rechecked.release(job.key);
    if (skipped.has(at)) {
      rechecked.giveUp(job.key);
      setAside.set(job.key, {
        at,
        kind: 'approved',
        again: () => {
          rechecked.again(job.key);
          window.dispatchEvent(new Event(CHECKS_CHANGED));
        },
      });
      return;
    }
    await redraw(job);
  } finally {
    doing.delete(at);
  }
}

async function redraw(job: ApprovedJob) {
  let found: Checked | null = null;
  const watch = clock.watch();
  rechecksOn++;
  rechecking = true;
  try {
    found = await withinLimit((signal) => probes.all({ dir: `${KINDS[job.kind as Kind].dir}/${job.name}`, name: job.name, version: `${ctx.tokens}-recheck-${job.key}`, ...(checksQuickly(job, recheckTries.get(job.key) || 0) ? { quick: true } : {}), ...(job.kind === 'page' ? { look: true } : {}) }, signal));
  } catch {
    await designsAnswer();
  } finally {
    rechecking = --rechecksOn > 0;
    watch.end();
  }
  if (!found || neverDrew(found.findings)) {
    if ((await gate.fault(job.key, job.name, watch)) === 'tab') {
      rechecked.release(job.key);
      if (!recheckQueue.some((j) => j.key === job.key)) recheckQueue.push(job);
      return;
    }
    if (checksQuickly(job, recheckTries.get(job.key) || 0) && recheckAgain(job)) return;
    if (!found) {
      if (recheckAgain(job)) return;
      found = { findings: [couldNotCheck()], shape: [] };
    }
  }
  if (checkWasBroken(found.findings) && recheckAgain(job)) return;
  try {
    await withinLimit(() => api('POST', 'checks', { kind: job.kind, name: job.name, findings: found.findings, contentWidths: found.contentWidths, look: found.look, against: job.against }));
    rechecked.finish(job.key, Date.now());
    recheckTries.delete(job.key);
    window.dispatchEvent(new Event(CHECKS_CHANGED));
  } catch {
    if (!recheckAgain(job)) rechecked.giveUp(job.key);
  }
}

const triedBefore = (job: ApprovedJob) => (recheckTries.get(job.key) || 0) > 0;
let moreDue = () => {};
const oneDone = (going: Set<Promise<void>>) => Promise.race([...going, new Promise<void>((r) => (moreDue = r))]);

async function recheckWork() {
  if (recheckWorking) return;
  recheckWorking = true;
  const going = new Set<Promise<void>>();
  try {
    while ((recheckQueue.length || going.size) && visible()) {
      if (!recheckQueue.length) {
        await oneDone(going);
        continue;
      }
      recheckQueue = nextUp(recheckQueue, openNow, showWorking);
      if (going.size && isOpen(recheckQueue[0], openNow) && !recheckQueue[0].linked) {
        await oneDone(going);
        continue;
      }
      if (!going.size) await idle(recheckQueue[0]?.linked);
      if (!quiet(recheckQueue[0]?.first)) {
        await pause();
        continue;
      }
      const job = takeJob(recheckQueue, going.size, triedBefore);
      if (!job) {
        await oneDone(going);
        continue;
      }
      if (!KINDS[job.kind as Kind]) continue;
      const run = recheck(job).finally(() => going.delete(run));
      going.add(run);
      if (job.linked && !triedBefore(job)) continue;
      await run;
    }
    await Promise.all(going);
  } finally {
    recheckWorking = false;
  }
}

function queueRechecks(items: DueItem[], asked: number) {
  recheckQueue = approvedJobs(items, { has: (key) => rechecked.has(key) || rechecked.finishedSince(key, asked) });
  nothingNew = !recheckQueue.length;
  if (!nothingNew) moreDue();
  recheckWork();
}

export function RenderChecks({ project }: { project: Project | null }) {
  const { runs, loaded } = useRuns();
  const tokens = project?.tokens.checkBasis || project?.tokens.hash || '';
  const artifacts = project?.artifacts;
  const standards = project?.standards;
  const [checksSeen, setChecksSeen] = useState(0);
  useEffect(() => {
    const on = () => setChecksSeen((n) => n + 1);
    window.addEventListener(CHECKS_CHANGED, on);
    return () => window.removeEventListener(CHECKS_CHANGED, on);
  }, []);
  useEffect(() => {
    if (!tokens) return;
    ctx = { tokens };
    onlyWith(tokens, taken, tries);
    stillWanted = new Set(pendingChecks(runs, new Set(), tokens).map((j) => j.key));
    const jobs = pendingChecks(runs, taken, tokens);
    gate.keepOnly(new Set(jobs.map((j) => j.key)));
    for (const [key, { kind }] of [...setAside]) if (kind === 'variant') setAside.delete(key);
    pool.set(jobs);
  }, [runs, tokens]);
  const askSince = useRef(0);
  const askedOnce = useRef(false);
  useEffect(() => {
    if (!tokens) return;
    askSince.current ||= Date.now();
    const timer = setTimeout(() => {
      askSince.current = 0;
      askedOnce.current = true;
      const asked = Date.now();
      dueAskedAt = asked;
      api<{ items: DueItem[] }>('GET', 'checks/due')
        .then((due) => queueRechecks(due?.items || [], asked))
        .catch(() => {});
    }, askIn(Date.now(), askSince.current, loaded && !askedOnce.current));
    return () => clearTimeout(timer);
  }, [tokens, artifacts, standards, checksSeen, loaded]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    const tick = () => {
      clock.tick();
      void beat();
      if (!over) timer = setTimeout(tick, TICK_MS);
    };
    const turned = () => {
      clock.turned();
      if (!document.hidden) {
        gate.free();
      }
      void beat();
    };
    timer = setTimeout(tick, TICK_MS);
    void beat();
    document.addEventListener('visibilitychange', turned);
    return () => {
      over = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', turned);
    };
  }, []);
  return null;
}
