import { randomBytes } from 'node:crypto';
import * as S from '../store.js';
import { withDerived } from '../rounds/tokenRound.js';
import { getSelection, lastCheckAt, setChecker } from '../mcp/agentState.js';
import { HELPERS, makeRoom } from './room.js';
import { browserTurnedOff, findBrowser, openBrowser, sweepProfiles } from './browser.js';

export const CHECKS_PAGE = '/preview/checks.html';
export const TICK_MS = 2_000;
export const IDLE_MS = 30_000;
export const LEFT_MS = 60_000;
export const SILENT_MS = 60_000;
export const FIRST_WORD_MS = 120_000;
export const RETRY_MS = 10 * 60_000;
export const STUCK_MS = 15 * 60_000;
export const HELP_FROM = 8;
export const UNUSED_MS = 15_000;
export const HELP_AGAIN_MS = 30_000;
export const JUST_DRAWN_MS = 5_000;
const SLEPT_MS = 20_000;
const TRIES = 3;
const designOf = (key) => key.split('/').slice(0, 2).join('/');

export function checkKeys() {
  const hash = S.getTokens().hash;
  const runs = S.listAllRuns();
  const basis = S.checkBasis();
  const next = S.checkWindow(runs, basis);
  const keys = [];
  for (const run of runs) {
    if (!Array.isArray(run?.variants)) continue;
    if (run.kind === 'tokens') {
      if (run.approved || run.specimen || !run.showcase?.length) continue;
      for (const v of withDerived(run).variants) {
        const at = v.writtenAt || v.finishedAt || 0;
        if (v.status === 'ready' && v.vars && (!v.tokenChecks || v.tokenChecks.at < at || v.tokenChecks.tokens !== hash)) keys.push(`${run.id}/${v.id}/${at}@${hash}`);
      }
      continue;
    }
    for (const v of run.variants) {
      if (S.variantWantsCheck(run, v, basis) && (run.import || next.has(`${run.id}/${v.id}`))) keys.push(`${run.id}/${v.id}/${v.agentWrites || 0}${run.approved ? '/landed' : ''}@${basis}`);
    }
  }
  for (const d of S.checksDue()) keys.push(`${d.kind}/${d.name}/${JSON.stringify(d.against)}`);
  return keys;
}

export const checksOn = () => S.readConfig().backgroundChecks !== false;

export function makeChecker({ own = false, keys = checkKeys, on = checksOn, find = findBrowser, open = openBrowser, lastCheck = lastCheckAt, selection = getSelection, now = () => Date.now(), room = own ? null : makeRoom() } = {}) {
  let origin = '';
  let closed = false;
  let dirty = true;
  let wanted = [];
  let left = new Map();
  const hung = new Set();
  let tickedAt = 0;
  let problem = '';
  let retryAt = 0;
  let session = null;
  let helpers = [];
  let drawn = new Map();
  let usedAt = 0;
  let helpAt = 0;
  let bin;

  const browser = () => (bin === undefined ? (bin = find()) : bin);
  const failedNow = () => Boolean(problem) && now() < retryAt;
  const usable = () => Boolean(origin) && !closed && on() && Boolean(browser()) && !failedNow();
  const held = (key) => (left.get(key)?.until ?? 0) > now();
  const startable = () => wanted.some((k) => !held(k));
  const stuck = () => {
    if (session || !left.size) return false;
    dirty = true;
    refresh();
    return wanted.length > 0 && !startable();
  };
  const ready = () => usable() && !stuck();

  function refresh() {
    if (!dirty) return;
    dirty = false;
    try {
      wanted = keys();
    } catch {
      dirty = true;
      return;
    }
    const still = new Set(wanted);
    left = new Map([...left].filter(([k]) => still.has(k)));
    for (const key of hung) if (!still.has(key)) hung.delete(key);
  }

  const opened = () => ({ id: randomBytes(6).toString('hex'), startedAt: now(), heardAt: 0, busy: true, quietSince: 0, movedAt: now(), progress: '', doing: [], claimed: new Map(), browser: null, stopping: false });
  const drawnBeside = (mine) => new Set([session, ...helpers].filter((s) => s && s !== mine && !s.stopping).flatMap((s) => s.doing));

  const keysOf = (design) => wanted.filter((key) => designOf(key) === design);
  const justDrawn = (mine, design) => {
    const last = drawn.get(design);
    return Boolean(last) && last.by !== mine.id && keysOf(design).every((key) => last.keys.includes(key));
  };

  async function help() {
    const mine = opened();
    helpers.push(mine);
    try {
      mine.browser = await open(browser(), `${origin}${CHECKS_PAGE}?id=${mine.id}`);
      if (closed || mine.stopping) mine.browser.kill();
    } catch {
      helpers = helpers.filter((s) => s !== mine);
      helpAt = now() + RETRY_MS;
    }
  }

  async function dismiss(mine) {
    if (mine.stopping) return;
    mine.stopping = true;
    helpAt = Math.max(helpAt, now() + HELP_AGAIN_MS);
    try {
      await mine.browser?.close();
    } catch {
      mine.browser?.kill();
    } finally {
      helpers = helpers.filter((s) => s !== mine);
    }
  }

  function tend(at) {
    if (!room) return;
    room.look(at);
    const waiting = new Set(wanted.filter((key) => !held(key)).map(designOf)).size;
    const inUse = at - usedAt < UNUSED_MS;
    const enough = inUse || !room.toStay() || waiting <= helpers.length;
    for (const mine of helpers) {
      if (!mine.browser || mine.stopping) continue;
      const silent = mine.heardAt ? at - mine.heardAt > SILENT_MS : at - mine.startedAt > FIRST_WORD_MS;
      if (silent || !mine.browser.alive()) {
        helpAt = at + RETRY_MS;
        if (mine.doing.length) {
          const his = wanted.filter((key) => mine.doing.includes(designOf(key)));
          for (const key of his) hung.add(key);
          leave(his);
        }
        void dismiss(mine);
        continue;
      }
      mine.leaving ||= enough;
      if (mine.leaving && !mine.doing.length) void dismiss(mine);
    }
    if (!enough && waiting >= HELP_FROM && helpers.length < HELPERS && at >= helpAt && room.toStart()) void help();
  }

  async function start() {
    const mine = opened();
    session = mine;
    try {
      mine.browser = await open(browser(), `${origin}${CHECKS_PAGE}?id=${mine.id}`);
      if (closed) mine.browser.kill();
    } catch (e) {
      if (session === mine) session = null;
      if (closed) return;
      problem = `The browser at ${browser()} did not start: ${e.message}`;
      retryAt = now() + RETRY_MS;
    }
  }

  async function stop() {
    const mine = session;
    helpers.forEach((s) => void dismiss(s));
    if (!mine?.browser || mine.stopping) return;
    mine.stopping = true;
    try {
      await mine.browser.close();
    } catch {
      mine.browser.kill();
    } finally {
      if (session === mine) session = null;
    }
  }

  function failed(why) {
    problem = why;
    retryAt = now() + RETRY_MS;
    return stop();
  }

  function leave(keys) {
    for (const key of keys) {
      if (held(key)) continue;
      const tries = (left.get(key)?.tries || 0) + 1;
      left.set(key, { tries, until: tries < TRIES ? now() + RETRY_MS * 6 ** (tries - 1) : Infinity });
    }
  }

  function giveUp(on = []) {
    const his = wanted.filter((key) => on.includes(designOf(key)));
    for (const key of his) hung.add(key);
    leave(his.length ? his : wanted);
    return stop();
  }

  async function tick() {
    if (closed || !origin) return;
    const at = now();
    const slept = tickedAt && at - tickedAt > SLEPT_MS;
    tickedAt = at;
    if (slept) {
      for (const s of [session, ...helpers]) {
        if (!s) continue;
        if (s.heardAt) s.heardAt = at;
        else s.startedAt = at;
        s.movedAt = at;
      }
    }
    if (session) {
      if (!session.browser || session.stopping) return;
      if (!usable()) return stop();
      if (!session.browser.alive()) return session.heardAt ? giveUp(session.doing) : failed('The browser closed by itself.');
      if (!session.heardAt) return at - session.startedAt > FIRST_WORD_MS ? failed('The browser started, but the page that runs the checks did not load.') : undefined;
      if (at - session.heardAt > SILENT_MS) return giveUp(session.doing);
      problem = '';
      refresh();
      tend(at);
      const progress = `${lastCheck()} ${wanted.join()}`;
      if (progress !== session.progress) Object.assign(session, { progress, movedAt: at });
      if (session.busy) return at - session.movedAt > STUCK_MS ? giveUp() : undefined;
      if (helpers.some((s) => s.doing.length)) session.quietSince = at;
      const quiet = at - session.quietSince;
      if (startable()) return quiet > LEFT_MS ? giveUp() : undefined;
      return quiet > IDLE_MS ? stop() : undefined;
    }
    if (!usable()) return;
    refresh();
    if (startable()) return start();
  }

  return {
    tick,
    ready,
    hung: () => {
      if (!hung.size) return [];
      dirty = true;
      refresh();
      return [...new Set([...hung].map(designOf))];
    },
    redraws: (design) => usable() && ![...left.keys()].some((key) => held(key) && designOf(key) === design),
    running: () => Boolean(session?.heardAt) && !session.stopping,
    changed: () => {
      dirty = true;
    },
    heard({ id, busy, doing }) {
      const mine = [session, ...helpers].find((s) => s?.id === id);
      if (!mine || mine.stopping) return { othersInView: true };
      mine.heardAt = now();
      if (busy) mine.quietSince = 0;
      else mine.quietSince ||= now();
      mine.busy = Boolean(busy);
      const beside = drawnBeside(mine);
      drawn = new Map([...drawn].filter(([, last]) => now() - last.at < JUST_DRAWN_MS));
      const asked = Array.isArray(doing) ? doing.map(String).slice(0, 20) : [];
      const elsewhere = asked.filter((at) => beside.has(at) || justDrawn(mine, at) || (mine.leaving && !mine.doing.includes(at)));
      const doingNow = asked.filter((at) => !elsewhere.includes(at));
      for (const at of mine.doing) if (!doingNow.includes(at)) drawn.set(at, { by: mine.id, at: now(), keys: mine.claimed.get(at) });
      mine.claimed = new Map(doingNow.map((at) => [at, mine.claimed.get(at) ?? keysOf(at)]));
      mine.doing = doingNow;
      const open = selection().open;
      return { othersInView: Boolean(mine.leaving), elsewhere, ...(open?.kind ? { open: `${open.kind}/${open.name}` } : {}), skip: [...new Set([...left.keys()].filter(held).map(designOf))] };
    },
    used() {
      usedAt = now();
    },
    listen(at) {
      origin = at || '';
    },
    again() {
      bin = undefined;
      problem = '';
      retryAt = 0;
      left = new Map();
      hung.clear();
    },
    status: () => ({ on: on(), ready: ready(), running: Boolean(session?.heardAt), browser: browser(), ...(own ? { own } : browserTurnedOff() ? { env: true } : {}), ...(failedNow() ? { problem } : {}) }),
    close() {
      closed = true;
      for (const s of [session, ...helpers]) s?.browser?.kill();
      session = null;
      helpers = [];
    },
  };
}

export function runChecker(browser = {}) {
  const checker = makeChecker(browser);
  let timer = null;
  let early = false;
  const look = () => early || void checker.tick().catch(() => {});
  const soon = () => {
    checker.changed();
    if (timer) setTimeout(look, 0).unref();
  };
  setChecker({ ...checker, soon });
  S.setRedraws(checker.redraws);
  const kill = () => checker.close();
  return {
    ...checker,
    listen(origin, after = null) {
      if (timer || !origin || (!browser.own && browserTurnedOff())) return;
      checker.listen(origin);
      void sweepProfiles().catch(() => {});
      early = Boolean(after);
      void after?.finally(() => (early = false));
      timer = setInterval(look, TICK_MS);
      timer.unref();
      process.once('exit', kill);
    },
    close() {
      clearInterval(timer);
      process.off('exit', kill);
      checker.close();
      setChecker(null);
      S.setRedraws(null);
    },
  };
}

export function setChecksOn(on, checker) {
  const { backgroundChecks: _was, ...rest } = S.readConfig();
  S.saveConfig(on ? rest : { ...rest, backgroundChecks: false });
  checker.again();
  return checker.status();
}
